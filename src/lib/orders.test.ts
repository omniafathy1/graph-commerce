import type { ManagedTransaction } from "neo4j-driver";
import { describe, expect, it, vi } from "vitest";
import { changeOrderStatus } from "./orders";

function fakeTx(responses: { records: unknown[] }[]) {
  const run = vi.fn();
  for (const response of responses) run.mockResolvedValueOnce(response);
  return { tx: { run } as unknown as ManagedTransaction, run };
}

const statusRow = (status: string) => ({ records: [{ get: () => status }] });
const oneRow = { records: [{ get: () => "id" }] };
const noRows = { records: [] };

const ran = (run: { mock: { calls: unknown[][] } }, text: string) =>
  run.mock.calls.some(([query]) => String(query).includes(text));

describe("changeOrderStatus", () => {
  it("reports an unknown order without writing", async () => {
    const { tx, run } = fakeTx([noRows]);
    const result = await changeOrderStatus(tx, {
      orderId: "o1", to: "paid", actor: "admin", actorId: "admin-1",
    });
    expect(result).toBe("not_found");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("treats another customer's order as not found", async () => {
    const { tx, run } = fakeTx([noRows]);
    const result = await changeOrderStatus(tx, {
      orderId: "o1", to: "cancelled", actor: "customer", actorId: "c-other",
    });
    expect(result).toBe("not_found");
    expect(run.mock.calls[0][1]).toMatchObject({ actorId: "c-other" });
  });

  it("refuses a customer cancelling a paid order, without writing", async () => {
    const { tx, run } = fakeTx([statusRow("paid")]);
    const result = await changeOrderStatus(tx, {
      orderId: "o1", to: "cancelled", actor: "customer", actorId: "c1",
    });
    expect(result).toBe("not_allowed");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("refuses a status it does not recognize", async () => {
    const { tx } = fakeTx([statusRow("weird")]);
    const result = await changeOrderStatus(tx, {
      orderId: "o1", to: "paid", actor: "admin", actorId: "admin-1",
    });
    expect(result).toBe("not_allowed");
  });

  it("reports a conflict when the status changed in between, with no event and no stock change", async () => {
    const { tx, run } = fakeTx([statusRow("pending"), noRows]);
    const result = await changeOrderStatus(tx, {
      orderId: "o1", to: "cancelled", actor: "admin", actorId: "admin-1",
    });
    expect(result).toBe("conflict");
    expect(run).toHaveBeenCalledTimes(2);
    expect(ran(run, "OrderEvent")).toBe(false);
    expect(ran(run, "p.stock")).toBe(false);
  });

  it("changes the status without touching stock when not cancelling", async () => {
    const { tx, run } = fakeTx([statusRow("pending"), oneRow, noRows]);
    const result = await changeOrderStatus(tx, {
      orderId: "o1", to: "paid", actor: "admin", actorId: "admin-1",
    });
    expect(result).toBe("changed");
    expect(run).toHaveBeenCalledTimes(3);
    expect(ran(run, "p.stock")).toBe(false);
  });

  it("restores stock when cancelling", async () => {
    const { tx, run } = fakeTx([statusRow("paid"), oneRow, noRows, noRows]);
    const result = await changeOrderStatus(tx, {
      orderId: "o1", to: "cancelled", actor: "admin", actorId: "admin-1",
    });
    expect(result).toBe("changed");
    expect(run).toHaveBeenCalledTimes(4);
    expect(String(run.mock.calls[3][0])).toContain("p.stock");
  });

  it("lets a customer cancel their own pending order", async () => {
    const { tx, run } = fakeTx([statusRow("pending"), oneRow, noRows, noRows]);
    const result = await changeOrderStatus(tx, {
      orderId: "o1", to: "cancelled", actor: "customer", actorId: "c1",
    });
    expect(result).toBe("changed");
    expect(run).toHaveBeenCalledTimes(4);
  });

  it("records who changed the order, from which status to which", async () => {
    const { tx, run } = fakeTx([statusRow("pending"), oneRow, noRows]);
    await changeOrderStatus(tx, {
      orderId: "o1", to: "paid", actor: "admin", actorId: "admin-1",
    });
    expect(String(run.mock.calls[2][0])).toContain("OrderEvent");
    const params = run.mock.calls[2][1] as Record<string, unknown>;
    expect(params).toMatchObject({
      current: "pending", to: "paid", actor: "admin", actorId: "admin-1",
    });
    expect(typeof params.eventId).toBe("string");
  });

  it("records no event for rejected or missing orders", async () => {
    const rejected = fakeTx([statusRow("shipped")]);
    await changeOrderStatus(rejected.tx, {
      orderId: "o1", to: "cancelled", actor: "admin", actorId: "admin-1",
    });
    expect(ran(rejected.run, "OrderEvent")).toBe(false);

    const missing = fakeTx([noRows]);
    await changeOrderStatus(missing.tx, {
      orderId: "o1", to: "paid", actor: "admin", actorId: "admin-1",
    });
    expect(ran(missing.run, "OrderEvent")).toBe(false);
  });

  it("takes the write lock before reading the status", async () => {
    const { tx, run } = fakeTx([statusRow("pending"), oneRow, noRows]);
    await changeOrderStatus(tx, {
      orderId: "o1", to: "paid", actor: "admin", actorId: "admin-1",
    });
    const first = String(run.mock.calls[0][0]);
    expect(first).toContain("SET o._lock");
    expect(first.indexOf("SET o._lock")).toBeLessThan(first.indexOf("RETURN"));
  });

  it("takes the lock for customers too, together with the ownership check", async () => {
    const { tx, run } = fakeTx([noRows]);
    await changeOrderStatus(tx, {
      orderId: "o1", to: "cancelled", actor: "customer", actorId: "c1",
    });
    const first = String(run.mock.calls[0][0]);
    expect(first).toContain("_lock");
    expect(first).toContain("PLACED");
  });

  it("writes the outbox message in the same statement as the event", async () => {
    const { tx, run } = fakeTx([statusRow("pending"), oneRow, noRows]);
    await changeOrderStatus(tx, {
      orderId: "o1", to: "paid", actor: "admin", actorId: "admin-1",
    });

    const query = String(run.mock.calls[2][0]);
    expect(query).toContain("OrderEvent");
    expect(query).toContain("OutboxMessage");

    const params = run.mock.calls[2][1] as Record<string, unknown>;
    expect(JSON.parse(String(params.payload))).toEqual({
      orderId: "o1", fromStatus: "pending", toStatus: "paid", actor: "admin",
    });
    expect(params.messageId).not.toBe(params.eventId);
  });

  it.each([
    ["a missing order", [noRows]],
    ["a forbidden transition", [statusRow("shipped")]],
    ["a conflicting update", [statusRow("pending"), noRows]],
  ])("writes no outbox message for %s", async (_name, responses) => {
    const { tx, run } = fakeTx(responses);
    await changeOrderStatus(tx, {
      orderId: "o1", to: "cancelled", actor: "admin", actorId: "admin-1",
    });
    expect(ran(run, "OutboxMessage")).toBe(false);
  });
});