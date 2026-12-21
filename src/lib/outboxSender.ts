import { runQuery } from "./db";
import { getMailer } from "./mailer";
import { ORDER_STATUS_MESSAGE, parseOrderStatusPayload } from "./outbox";
import { renderOrderStatusEmail } from "./orderEmail";
import { PermanentDeliveryError, type ClaimedMessage } from "./outboxWorker";

/**
 * Delivers one message. Throwing PermanentDeliveryError means retrying cannot help;
 * any other error (database, provider) is treated as transient and retried with backoff.
 */
export async function sendMessage(message: ClaimedMessage): Promise<void> {
  if (message.type !== ORDER_STATUS_MESSAGE) {
    throw new PermanentDeliveryError(`unknown message type: ${message.type}`);
  }

  const payload = parseOrderStatusPayload(message.payload);
  if (!payload) throw new PermanentDeliveryError("malformed payload");

  // The address is resolved now, not copied into the message when it was written
  const records = await runQuery(
    `MATCH (c:Customer)-[:PLACED]->(o:Order) WHERE elementId(o) = $orderId
     RETURN c.name AS name, c.email AS email`,
    { orderId: payload.orderId }
  );
  if (records.length === 0) {
    throw new PermanentDeliveryError("order or customer not found");
  }

  const mail = renderOrderStatusEmail({
    name: String(records[0].get("name") ?? ""),
    toStatus: payload.toStatus,
  });

  await getMailer().send({
    to: String(records[0].get("email")),
    ...mail,
    idempotencyKey: message.id,
  });
}