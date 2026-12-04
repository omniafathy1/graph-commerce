"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "../../lib/auth";
import { runInTransaction } from "../../lib/db";
import { logger } from "../../lib/logger";
import { changeOrderStatus } from "../../lib/orders";

export async function cancelMyOrderAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const orderId = String(formData.get("orderId") ?? "");
  if (!orderId) return;

  let result;
  try {
    result = await runInTransaction((tx) =>
      changeOrderStatus(tx, {
        orderId,
        to: "cancelled",
        actor: "customer",
        customerId: user.customerId,
      })
    );
  } catch (error) {
    logger.error({ err: error, orderId }, "customer cancel failed");
    throw error;
  }

  if (result === "changed") updateTag("stats");
  else logger.warn({ orderId, result }, "customer cancel rejected");

  revalidatePath("/orders");
}