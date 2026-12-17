import { describe, expect, it } from "vitest";
import { ORDER_STATUS_MESSAGE, orderStatusMessage } from "./outbox";

const change = { orderId: "o1", fromStatus: "pending", toStatus: "paid", actor: "admin" };

describe("orderStatusMessage", () => {
  it("uses the order status message type", () => {
    expect(orderStatusMessage(change).type).toBe(ORDER_STATUS_MESSAGE);
  });

  it("serializes the change as JSON", () => {
    expect(JSON.parse(orderStatusMessage(change).payload)).toEqual(change);
  });

  it("carries ids and statuses only, never an email address", () => {
    expect(orderStatusMessage(change).payload).not.toContain("@");
  });
});