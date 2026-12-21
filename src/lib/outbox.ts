import { z } from "zod";

export const ORDER_STATUS_MESSAGE = "order_status_changed";

export type OrderStatusPayload = {
  orderId: string;
  fromStatus: string;
  toStatus: string;
  actor: string;
};

/** The payload holds ids and statuses only: the recipient's email is resolved at delivery time. */
export function orderStatusMessage(change: OrderStatusPayload) {
  return { type: ORDER_STATUS_MESSAGE, payload: JSON.stringify(change) };
}

const OrderStatusPayloadSchema = z.object({
  orderId: z.string().min(1),
  fromStatus: z.string().min(1),
  toStatus: z.string().min(1),
  actor: z.string().min(1),
});

/** A stored payload is untrusted input too: null means it can never be delivered. */
export function parseOrderStatusPayload(raw: string): OrderStatusPayload | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  const result = OrderStatusPayloadSchema.safeParse(value);
  return result.success ? result.data : null;
}

/** The worker runs only where it is switched on explicitly. */
export function isOutboxEnabled(value: string | undefined): boolean {
  return value === "on";
}