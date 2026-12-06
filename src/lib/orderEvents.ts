import { runQuery } from "./db";
import { toNum } from "./toNum";

export type OrderEvent = {
  id: string;
  fromStatus: string;
  toStatus: string;
  actor: string;
  actorEmail: string | null;
  at: number;
};

export type OrderHistory = { createdAt: number; events: OrderEvent[] };

export async function getOrderHistory(orderId: string): Promise<OrderHistory | null> {
  const records = await runQuery(
    `MATCH (o:Order) WHERE elementId(o) = $orderId
     OPTIONAL MATCH (o)-[:HAS_EVENT]->(e:OrderEvent)
     OPTIONAL MATCH (a:Customer) WHERE elementId(a) = e.actorId
     RETURN o.createdAt AS createdAt, e.id AS id, e.fromStatus AS fromStatus,
            e.toStatus AS toStatus, e.actor AS actor, a.email AS actorEmail, e.at AS at
     ORDER BY e.at ASC`,
    { orderId }
  );

  if (records.length === 0) return null; // مفيش أوردر

  const events = records
    .filter((r) => r.get("id") !== null)
    .map((r) => ({
      id: r.get("id") as string,
      fromStatus: r.get("fromStatus") as string,
      toStatus: r.get("toStatus") as string,
      actor: r.get("actor") as string,
      actorEmail: (r.get("actorEmail") ?? null) as string | null,
      at: toNum(r.get("at")),
    }));

  return { createdAt: toNum(records[0].get("createdAt")), events };
}