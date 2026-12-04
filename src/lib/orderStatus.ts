export const ORDER_STATUSES = [
  "pending",
  "paid",
  "shipped",
  "delivered",
  "cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["paid", "cancelled"],
  paid: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

export function isOrderStatus(value: unknown): value is OrderStatus {
  return (
    typeof value === "string" &&
    (ORDER_STATUSES as readonly string[]).includes(value)
  );
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function nextStatuses(from: OrderStatus): readonly OrderStatus[] {
  return TRANSITIONS[from];
}

export const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "قيد الانتظار",
  paid: "تم الدفع",
  shipped: "تم الشحن",
  delivered: "تم التسليم",
  cancelled: "ملغي",
};

// نص الزرار اللي بيودّي للحالة دي
export const ACTION_LABELS: Record<OrderStatus, string> = {
  pending: "قيد الانتظار",
  paid: "تأكيد الدفع",
  shipped: "تم الشحن",
  delivered: "تم التسليم",
  cancelled: "إلغاء الطلب",
};

export function statusLabel(status: string): string {
  return isOrderStatus(status) ? STATUS_LABELS[status] : status;
}

export type Actor = "admin" | "customer";

export function canActorTransition(
  actor: Actor,
  from: OrderStatus,
  to: OrderStatus
): boolean {
  if (!canTransition(from, to)) return false;
  if (actor === "admin") return true;
  // العميل يلغي قبل ما الدفع يتأكد بس
  return from === "pending" && to === "cancelled";
}