"use server";

import { revalidatePath, updateTag } from "next/cache";
import { getAdminUser } from "../../lib/auth";
import { runInTransaction } from "../../lib/db";
import { logger } from "../../lib/logger";
import { canTransition, isOrderStatus } from "../../lib/orderStatus";

class OrderNotFoundError extends Error {}
class InvalidTransitionError extends Error {}
class StatusConflictError extends Error {}

export async function updateOrderStatusAction(formData: FormData): Promise<void> {
  if (!(await getAdminUser())) throw new Error("غير مسموح");

  const orderId = String(formData.get("orderId") ?? "");
  const to = String(formData.get("to") ?? "");
  if (!orderId || !isOrderStatus(to)) return;

  try {
    await runInTransaction(async (tx) => {
      const found = await tx.run(
        `MATCH (o:Order) WHERE elementId(o) = $orderId
         RETURN coalesce(o.status, 'pending') AS status`,
        { orderId }
      );
      if (found.records.length === 0) throw new OrderNotFoundError();

      const current = found.records[0].get("status") as string;
      if (!isOrderStatus(current) || !canTransition(current, to)) {
        throw new InvalidTransitionError();
      }

      // compare-and-set: لو حد غيّر الحالة بعد ما قرينا، مفيش صفوف
      const updated = await tx.run(
        `MATCH (o:Order) WHERE elementId(o) = $orderId
           AND coalesce(o.status, 'pending') = $current
         SET o.status = $to, o.updatedAt = timestamp()
         RETURN elementId(o) AS id`,
        { orderId, current, to }
      );
      if (updated.records.length === 0) throw new StatusConflictError();

      // الإلغاء بيرجّع المخزون (null = غير محدود، منلمسوش)
      if (to === "cancelled") {
        await tx.run(
          `MATCH (o:Order)-[line:CONTAINS]->(p:Product)
           WHERE elementId(o) = $orderId AND p.stock IS NOT NULL
           SET p.stock = p.stock + line.quantity`,
          { orderId }
        );
      }
    });
  } catch (error) {
    const reason =
      error instanceof OrderNotFoundError
        ? "not_found"
        : error instanceof InvalidTransitionError
        ? "invalid_transition"
        : error instanceof StatusConflictError
        ? "conflict"
        : null;

    if (reason) {
      // الصفحة كانت قديمة: بنحدّثها وهتشوف الحالة الحقيقية
      logger.warn({ orderId, to, reason }, "order status change rejected");
      revalidatePath("/admin/orders");
      return;
    }
    logger.error({ err: error, orderId, to }, "order status change failed");
    throw error;
  }

  updateTag("stats");
  revalidatePath("/admin/orders");
}