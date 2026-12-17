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