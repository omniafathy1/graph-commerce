import { describe, expect, it, vi } from "vitest";
import { MAX_ATTEMPTS } from "./outboxDelivery";
import {
  deliver,
  PermanentDeliveryError,
  type ClaimedMessage,
} from "./outboxWorker";

const message = (overrides: Partial<ClaimedMessage> = {}): ClaimedMessage => ({
  id: "m1",
  type: "order_status_changed",
  payload: "{}",
  attempts: 1,
  ...overrides,
});

function makeDeps(send: (m: ClaimedMessage) => Promise<void> = async () => {}) {
  return {
    send: vi.fn(send),
    markSent: vi.fn<(id: string) => Promise<void>>(async () => {}),
    markRetry: vi.fn<(id: string, delayMs: number, error: string) => Promise<void>>(
      async () => {}
    ),
    markFailed: vi.fn<(id: string, error: string) => Promise<void>>(async () => {}),
    random: () => 0,
  };
}

describe("deliver", () => {
  it("marks a delivered message as sent", async () => {
    const deps = makeDeps();
    const summary = await deliver([message()], deps);

    expect(summary).toEqual({ sent: 1, retried: 0, failed: 0 });
    expect(deps.markSent).toHaveBeenCalledWith("m1");
    expect(deps.markRetry).not.toHaveBeenCalled();
    expect(deps.markFailed).not.toHaveBeenCalled();
  });

  it("schedules a retry with backoff when sending fails, and does not mark it sent", async () => {
    const deps = makeDeps(async () => {
      throw new Error("smtp down");
    });
    const summary = await deliver([message({ attempts: 1 })], deps);

    expect(summary).toEqual({ sent: 0, retried: 1, failed: 0 });
    expect(deps.markRetry).toHaveBeenCalledWith("m1", 15_000, "smtp down");
    expect(deps.markSent).not.toHaveBeenCalled();
  });

  it("gives up on the last allowed attempt", async () => {
    const deps = makeDeps(async () => {
      throw new Error("still down");
    });
    const summary = await deliver([message({ attempts: MAX_ATTEMPTS })], deps);

    expect(summary).toEqual({ sent: 0, retried: 0, failed: 1 });
    expect(deps.markFailed).toHaveBeenCalledWith("m1", "still down");
    expect(deps.markRetry).not.toHaveBeenCalled();
  });

  it("fails a permanent error at once, even on the first attempt", async () => {
    const deps = makeDeps(async () => {
      throw new PermanentDeliveryError("unknown message type");
    });
    const summary = await deliver([message({ attempts: 1 })], deps);

    expect(summary).toEqual({ sent: 0, retried: 0, failed: 1 });
    expect(deps.markRetry).not.toHaveBeenCalled();
  });

  it("keeps going after a failing message", async () => {
    const deps = makeDeps(async (m) => {
      if (m.id === "bad") throw new Error("boom");
    });
    const summary = await deliver(
      [message({ id: "ok-1" }), message({ id: "bad" }), message({ id: "ok-2" })],
      deps
    );

    expect(summary).toEqual({ sent: 2, retried: 1, failed: 0 });
    expect(deps.markSent).toHaveBeenCalledWith("ok-1");
    expect(deps.markSent).toHaveBeenCalledWith("ok-2");
  });

  it("truncates a long error text", async () => {
    const deps = makeDeps(async () => {
      throw new Error("x".repeat(1000));
    });
    await deliver([message()], deps);

    const stored = deps.markRetry.mock.calls[0][2];
    expect(stored).toHaveLength(300);
  });

  it("handles a thrown value that is not an Error", async () => {
    const deps = makeDeps(async () => {
      throw "plain string";
    });
    await deliver([message()], deps);

    expect(deps.markRetry).toHaveBeenCalledWith("m1", 15_000, "plain string");
  });
});