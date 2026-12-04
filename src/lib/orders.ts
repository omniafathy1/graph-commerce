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
  customerId?: string;
};

const FIND_ANY = `MATCH (o:Order) WHERE elementId(o) = $orderId
  RETURN coalesce(o.status, 'pending') AS status`;

// العميل بيشوف أوردراته بس: الملكية جوه الكويري نفسها
const FIND_OWN = `MATCH (c:Customer)-[:PLACED]->(o:Order)
  WHERE elementId(o) = $orderId AND elementId(c) = $customerId
  RETURN coalesce(o.status, 'pending') AS status`;

export async function changeOrderStatus(
  tx: ManagedTransaction,
  { orderId, to, actor, customerId }: Change
): Promise<ChangeResult> {
  if (actor === "customer" && !customerId) return "not_found";

  const found = await tx.run(actor === "customer" ? FIND_OWN : FIND_ANY, {
    orderId,
    customerId: customerId ?? null,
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