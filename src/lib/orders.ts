import type { ManagedTransaction } from "neo4j-driver";
import {
  canActorTransition,
  isOrderStatus,
  type Actor,
  type OrderStatus,
} from "./orderStatus";

export type ChangeResult = "changed" | "not_found" | "not_allowed" | "conflict";

type Change = {
  orderId: string;
  to: OrderStatus;
  actor: Actor;
  /** مين نفّذ التغيير. للعميل ده كمان هو اللي بيتفحص إنه صاحب الطلب */
  actorId: string;
};

const FIND_ANY = `MATCH (o:Order) WHERE elementId(o) = $orderId
  RETURN coalesce(o.status, 'pending') AS status`;

// العميل بيشوف أوردراته بس: الملكية جوه الكويري نفسها
const FIND_OWN = `MATCH (c:Customer)-[:PLACED]->(o:Order)
  WHERE elementId(o) = $orderId AND elementId(c) = $actorId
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
  // طلب حد تاني بيبان للعميل زي طلب مش موجود: منكشفش وجوده
  if (found.records.length === 0) return "not_found";

  const current = found.records[0].get("status") as string;
  if (!isOrderStatus(current) || !canActorTransition(actor, current, to)) {
    return "not_allowed";
  }

  // compare-and-set: لو حد غيّر الحالة بعد ما قرينا، مفيش صفوف
  const updated = await tx.run(
    `MATCH (o:Order) WHERE elementId(o) = $orderId
       AND coalesce(o.status, 'pending') = $current
     SET o.status = $to, o.updatedAt = timestamp()
     RETURN elementId(o) AS id`,
    { orderId, current, to }
  );
  if (updated.records.length === 0) return "conflict";

  // سجل التغيير: بيتكتب بس بعد نجاح الـ compare-and-set، وفي نفس الـ transaction
  await tx.run(
    `MATCH (o:Order) WHERE elementId(o) = $orderId
     CREATE (e:OrderEvent {id: $eventId, fromStatus: $current, toStatus: $to,
                           actor: $actor, actorId: $actorId, at: timestamp()})
     CREATE (o)-[:HAS_EVENT]->(e)`,
    { orderId, eventId: crypto.randomUUID(), current, to, actor, actorId }
  );

  // الإلغاء بيرجّع المخزون (null = غير محدود، منلمسوش)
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