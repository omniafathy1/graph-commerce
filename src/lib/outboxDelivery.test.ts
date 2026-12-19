import { describe, expect, it } from "vitest";
import {
  MAX_ATTEMPTS,
  MAX_DELAY_MS,
  outcomeAfterAttempt,
  retryDelayMs,
} from "./outboxDelivery";

describe("retryDelayMs", () => {
  it("starts between 15 and 30 seconds", () => {
    expect(retryDelayMs(1, () => 0)).toBe(15_000);
    expect(retryDelayMs(1, () => 1)).toBe(30_000);
  });

  it("doubles with each attempt", () => {
    expect(retryDelayMs(2, () => 1)).toBe(60_000);
    expect(retryDelayMs(3, () => 1)).toBe(120_000);
  });

  it("never exceeds the cap", () => {
    expect(retryDelayMs(40, () => 1)).toBe(MAX_DELAY_MS);
  });

  it("never gets shorter as attempts increase", () => {
    let previous = 0;
    for (let attempt = 1; attempt <= 12; attempt++) {
      const delay = retryDelayMs(attempt, () => 0.5);
      expect(delay).toBeGreaterThanOrEqual(previous);
      previous = delay;
    }
  });

  it("treats zero attempts like the first one", () => {
    expect(retryDelayMs(0, () => 1)).toBe(30_000);
  });
});

describe("outcomeAfterAttempt", () => {
  it("is sent when delivery succeeded, even on the last attempt", () => {
    expect(outcomeAfterAttempt(MAX_ATTEMPTS, true)).toBe("sent");
  });

  it("retries a failure while attempts remain", () => {
    expect(outcomeAfterAttempt(1, false)).toBe("retry");
    expect(outcomeAfterAttempt(MAX_ATTEMPTS - 1, false)).toBe("retry");
  });

  it("gives up after the last allowed attempt", () => {
    expect(outcomeAfterAttempt(MAX_ATTEMPTS, false)).toBe("failed");
    expect(outcomeAfterAttempt(MAX_ATTEMPTS + 3, false)).toBe("failed");
  });
});