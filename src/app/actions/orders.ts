"use server";

import { revalidatePath, updateTag } from "next/cache";
import { getAdminUser } from "../../lib/auth";
import { runInTransaction } from "../../lib/db";
import { logger } from "../../lib/logger";
import { changeOrderStatus } from "../../lib/orders";
import { isOrderStatus } from "../../lib/orderStatus";

export async function updateOrderStatusAction(formData: FormData): Promise<void> {
    const admin = await getAdminUser();
  if (!admin) throw new Error("غير مسموح");

  const orderId = String(formData.get("orderId") ?? "");
  const to = String(formData.get("to") ?? "");
  if (!orderId || !isOrderStatus(to)) return;

  let result;
  try {
    result = await runInTransaction((tx) =>
      changeOrderStatus(tx, { orderId, to, actor: "admin" ,actorId: admin.customerId })
    );
  } catch (error) {
    logger.error({ err: error, orderId, to }, "order status change failed");
    throw error;
  }

  if (result === "changed") updateTag("stats");
  else logger.warn({ orderId, to, result }, "order status change rejected");

  // الصفحة القديمة بتتحدّث وبتوري الحالة الحقيقية
  revalidatePath("/admin/orders");
}