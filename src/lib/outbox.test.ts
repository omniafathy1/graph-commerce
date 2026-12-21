import { describe, expect, it } from "vitest";
import { isOutboxEnabled, ORDER_STATUS_MESSAGE, orderStatusMessage, parseOrderStatusPayload } from "./outbox";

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

describe("parseOrderStatusPayload", () => {
  const valid = { orderId: "o1", fromStatus: "pending", toStatus: "paid", actor: "admin" };

  it("parses a valid payload", () => {
    expect(parseOrderStatusPayload(JSON.stringify(valid))).toEqual(valid);
  });

  it("rejects malformed JSON", () => {
    expect(parseOrderStatusPayload("{not json")).toBeNull();
  });

  it.each(["orderId", "fromStatus", "toStatus", "actor"])("rejects a payload without %s", (key) => {
    const withoutKey = Object.fromEntries(
      Object.entries(valid).filter(([name]) => name !== key)
    );
    expect(parseOrderStatusPayload(JSON.stringify(withoutKey))).toBeNull();
  });

  it.each(["null", "[]", '"text"', "5"])("rejects the JSON value %s", (raw) => {
    expect(parseOrderStatusPayload(raw)).toBeNull();
  });

  it("drops unknown fields", () => {
    const parsed = parseOrderStatusPayload(JSON.stringify({ ...valid, extra: 1 }));
    expect(parsed).toEqual(valid);
  });
});

describe("isOutboxEnabled", () => {
  it("is on only for the exact value on", () => {
    expect(isOutboxEnabled("on")).toBe(true);
  });

  it.each(["off", "true", "1", "", undefined])("is off for %j", (value) => {
    expect(isOutboxEnabled(value)).toBe(false);
  });
});