import type { ManagedTransaction } from "neo4j-driver";
import {
  canActorTransition,
  isOrderStatus,
  type Actor,
  type OrderStatus,
} from "./orderStatus";
import { orderStatusMessage } from "./outbox";

export type ChangeResult = "changed" | "not_found" | "not_allowed" | "conflict";

type Change = {
  orderId: string;
  to: OrderStatus;
  actor: Actor;
  actorId: string;
};

const FIND_ANY = `MATCH (o:Order) WHERE elementId(o) = $orderId
  SET o._lock = true
  REMOVE o._lock
  WITH o
  RETURN coalesce(o.status, 'pending') AS status`;

const FIND_OWN = `MATCH (c:Customer)-[:PLACED]->(o:Order)
  WHERE elementId(o) = $orderId AND elementId(c) = $actorId
  SET o._lock = true
  REMOVE o._lock
  WITH o
  RETURN coalesce(o.status, 'pending') AS status`;

export async function changeOrderStatus(
  tx: ManagedTransaction,
  { orderId, to, actor, actorId }: Change
): Promise<ChangeResult> {
  if (!actorId) return "not_found";

  const found = await tx.run(actor === "customer" ? FIND_OWN : FIND_ANY, {
    orderId,
    actorId,
  });
  // Report another customer's order as missing to avoid disclosing its existence
  if (found.records.length === 0) return "not_found";

  const current = found.records[0].get("status") as string;
  if (!isOrderStatus(current) || !canActorTransition(actor, current, to)) {
    return "not_allowed";
  }

  // Compare-and-set detects whether another transaction changed the status after the read
  const updated = await tx.run(
    `MATCH (o:Order) WHERE elementId(o) = $orderId
       AND coalesce(o.status, 'pending') = $current
     SET o.status = $to, o.updatedAt = timestamp()
     RETURN elementId(o) AS id`,
    { orderId, current, to }
  );
  if (updated.records.length === 0) return "conflict";

    // The event and the outbox message are written together with the status change
  const message = orderStatusMessage({
    orderId,
    fromStatus: current,
    toStatus: to,
    actor,
  });

  // Write the event only after the compare-and-set succeeds, in the same transaction
  await tx.run(
    `MATCH (o:Order) WHERE elementId(o) = $orderId
     CREATE (e:OrderEvent {id: $eventId, fromStatus: $current, toStatus: $to,
                           actor: $actor, actorId: $actorId, at: timestamp()})
     CREATE (o)-[:HAS_EVENT]->(e)
     CREATE (m:OutboxMessage {id: $messageId, type: $messageType, payload: $payload,
                              status: 'pending', attempts: 0,
                              nextAttemptAt: timestamp(), createdAt: timestamp()})
     CREATE (o)-[:HAS_OUTBOX]->(m)`,
    {
      orderId,
      eventId: crypto.randomUUID(),
      current,
      to,
      actor,
      actorId,
      messageId: crypto.randomUUID(),
      messageType: message.type,
      payload: message.payload,
    }
  );

  // Cancellation restores stock; null means unlimited stock and is left unchanged
  if (to === "cancelled") {
    await tx.run(
      `MATCH (o:Order)-[line:CONTAINS]->(p:Product)
       WHERE elementId(o) = $orderId AND p.stock IS NOT NULL
       SET p.stock = p.stock + line.quantity`,
      { orderId }
    );
  }

  return "changed";
}