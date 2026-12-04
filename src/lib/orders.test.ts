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

describe("changeOrderStatus", () => {
  it("reports an unknown order without writing", async () => {
    const { tx, run } = fakeTx([noRows]);
    const result = await changeOrderStatus(tx, { orderId: "o1", to: "paid", actor: "admin" });
    expect(result).toBe("not_found");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("treats another customer's order as not found", async () => {
    const { tx, run } = fakeTx([noRows]);
    const result = await changeOrderStatus(tx, {
      orderId: "o1",
      to: "cancelled",
      actor: "customer",
      customerId: "c-other",
    });
    expect(result).toBe("not_found");
    expect(run.mock.calls[0][1]).toMatchObject({ customerId: "c-other" });
  });

  it("refuses a customer cancelling a paid order, without writing", async () => {
    const { tx, run } = fakeTx([statusRow("paid")]);
    const result = await changeOrderStatus(tx, {
      orderId: "o1",
      to: "cancelled",
      actor: "customer",
      customerId: "c1",
    });
    expect(result).toBe("not_allowed");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("refuses a status it does not recognize", async () => {
    const { tx } = fakeTx([statusRow("weird")]);
    const result = await changeOrderStatus(tx, { orderId: "o1", to: "paid", actor: "admin" });
    expect(result).toBe("not_allowed");
  });

  it("reports a conflict when the status changed in between, without restoring stock", async () => {
    const { tx, run } = fakeTx([statusRow("pending"), noRows]);
    const result = await changeOrderStatus(tx, { orderId: "o1", to: "cancelled", actor: "admin" });
    expect(result).toBe("conflict");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("changes the status without touching stock when not cancelling", async () => {
    const { tx, run } = fakeTx([statusRow("pending"), oneRow]);
    const result = await changeOrderStatus(tx, { orderId: "o1", to: "paid", actor: "admin" });
    expect(result).toBe("changed");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("restores stock when cancelling", async () => {
    const { tx, run } = fakeTx([statusRow("paid"), oneRow, noRows]);
    const result = await changeOrderStatus(tx, { orderId: "o1", to: "cancelled", actor: "admin" });
    expect(result).toBe("changed");
    expect(run).toHaveBeenCalledTimes(3);
    expect(String(run.mock.calls[2][0])).toContain("p.stock");
  });

  it("lets a customer cancel their own pending order", async () => {
    const { tx, run } = fakeTx([statusRow("pending"), oneRow, noRows]);
    const result = await changeOrderStatus(tx, {
      orderId: "o1",
      to: "cancelled",
      actor: "customer",
      customerId: "c1",
    });
    expect(result).toBe("changed");
    expect(run).toHaveBeenCalledTimes(3);
  });
});