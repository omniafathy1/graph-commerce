import { describe, expect, it } from "vitest";
import {
  ORDER_STATUSES,
  STATUS_LABELS,
  canActorTransition,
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

describe("who may change a status", () => {
  it("lets an admin make any valid transition", () => {
    expect(canActorTransition("admin", "pending", "paid")).toBe(true);
    expect(canActorTransition("admin", "paid", "cancelled")).toBe(true);
  });

  it("lets a customer cancel a pending order", () => {
    expect(canActorTransition("customer", "pending", "cancelled")).toBe(true);
  });

  it("does not let a customer cancel once payment is confirmed", () => {
    expect(canActorTransition("customer", "paid", "cancelled")).toBe(false);
  });

  it("does not let a customer move an order forward", () => {
    expect(canActorTransition("customer", "pending", "paid")).toBe(false);
    expect(canActorTransition("customer", "paid", "shipped")).toBe(false);
  });

  it("rejects invalid transitions for everyone", () => {
    expect(canActorTransition("admin", "pending", "shipped")).toBe(false);
    expect(canActorTransition("customer", "cancelled", "cancelled")).toBe(false);
  });
});