import { describe, expect, it } from "vitest";
import {
  ORDER_STATUSES,
  STATUS_LABELS,
  canTransition,
  isOrderStatus,
  nextStatuses,
  statusLabel,
} from "./orderStatus";

describe("order status machine", () => {
  it("allows the normal path", () => {
    expect(canTransition("pending", "paid")).toBe(true);
    expect(canTransition("paid", "shipped")).toBe(true);
    expect(canTransition("shipped", "delivered")).toBe(true);
  });

  it("allows cancelling before shipping", () => {
    expect(canTransition("pending", "cancelled")).toBe(true);
    expect(canTransition("paid", "cancelled")).toBe(true);
  });

  it("does not allow cancelling once shipped", () => {
    expect(canTransition("shipped", "cancelled")).toBe(false);
    expect(canTransition("delivered", "cancelled")).toBe(false);
  });

  it("has no way out of the terminal states", () => {
    expect(nextStatuses("delivered")).toEqual([]);
    expect(nextStatuses("cancelled")).toEqual([]);
  });

  it("does not allow skipping steps or going backwards", () => {
    expect(canTransition("pending", "shipped")).toBe(false);
    expect(canTransition("paid", "pending")).toBe(false);
  });

  it.each(ORDER_STATUSES)("does not allow %s to itself", (status) => {
    expect(canTransition(status, status)).toBe(false);
  });

  it("recognizes only known statuses", () => {
    expect(isOrderStatus("paid")).toBe(true);
    expect(isOrderStatus("refunded")).toBe(false);
    expect(isOrderStatus(null)).toBe(false);
  });

  it("has a label for every status", () => {
    for (const status of ORDER_STATUSES) {
      expect(STATUS_LABELS[status].length).toBeGreaterThan(0);
    }
  });

  it("shows an unknown status as it is", () => {
    expect(statusLabel("weird")).toBe("weird");
  });
});