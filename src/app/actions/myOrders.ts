"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "../../lib/auth";
import { runInTransaction } from "../../lib/db";
import { logger } from "../../lib/logger";
import { changeOrderStatus } from "../../lib/orders";
import { processOutbox } from "@/src/lib/outboxProcessor";
import { after } from "next/server";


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
        actorId: user.customerId,
      })
    );
  } catch (error) {
    logger.error({ err: error, orderId }, "customer cancel failed");
    throw error;
  }

    if (result === "changed") {
    updateTag("stats");
    // After the response: deliver without making the admin or customer wait
    after(() => processOutbox());
  } else {
    logger.warn({ orderId, result }, "order status change rejected");
  }

  revalidatePath("/orders");
}