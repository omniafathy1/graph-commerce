import { describe, expect, it } from "vitest";
import { evaluateAttempt, retryAfterSeconds } from "./rateLimit";

const WINDOW = 15 * 60 * 1000;

describe("retryAfterSeconds", () => {
  it("returns the full window right after it starts", () => {
    expect(retryAfterSeconds(1000, 1000, WINDOW)).toBe(900);
  });

  it("returns the remaining time mid-window", () => {
    expect(retryAfterSeconds(0, 5 * 60 * 1000, WINDOW)).toBe(600);
  });

  it("rounds up partial seconds", () => {
    expect(retryAfterSeconds(0, WINDOW - 500, WINDOW)).toBe(1);
  });

  it("never returns a negative number once the window has passed", () => {
    expect(retryAfterSeconds(0, WINDOW + 5000, WINDOW)).toBe(0);
  });

  it("returns 0 exactly at the end of the window", () => {
    expect(retryAfterSeconds(0, WINDOW, WINDOW)).toBe(0);
  });
});
describe("evaluateAttempt", () => {
  const base = { windowStart: 0, now: 60_000, max: 5, windowMs: WINDOW };

  it("allows every attempt up to the limit", () => {
    for (let count = 1; count <= 5; count++) {
      expect(evaluateAttempt({ ...base, count }).allowed).toBe(true);
    }
  });

  it("blocks the first attempt over the limit", () => {
    expect(evaluateAttempt({ ...base, count: 6 }).allowed).toBe(false);
  });

  it("reports the time left in the window when blocked", () => {
    expect(evaluateAttempt({ ...base, count: 6 }).retryAfterSec).toBe(840);
  });

  it("reports no wait when allowed", () => {
    expect(evaluateAttempt({ ...base, count: 1 }).retryAfterSec).toBe(0);
  });
});