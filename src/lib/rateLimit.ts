import { runQuery } from "./db";
import { toNum } from "./toNum";

export const WINDOW_MS = 15 * 60 * 1000;

/** Return the remaining wait time in seconds */
export function retryAfterSeconds(
  windowStart: number,
  now: number,
  windowMs: number = WINDOW_MS
): number {
  return Math.max(0, Math.ceil((windowStart + windowMs - now) / 1000));
}

export type LimitResult = { allowed: boolean; retryAfterSec: number };

/** `count` already includes the attempt being made now. */
export function evaluateAttempt(input: {
  count: number;
  windowStart: number;
  max: number;
  now: number;
  windowMs?: number;
}): LimitResult {
  const { count, windowStart, max, now, windowMs = WINDOW_MS } = input;
  if (count <= max) return { allowed: true, retryAfterSec: 0 };
  return {
    allowed: false,
    retryAfterSec: retryAfterSeconds(windowStart, now, windowMs),
  };
}

/**
 * Reserves an attempt and reports whether it is within the limit. Counting first and judging
 * afterwards means parallel requests cannot all pass a check before any of them is recorded.
 * The write lock is taken before the counter is read, so concurrent increments are not lost.
 */
export async function consumeAttempt(
  key: string,
  max: number,
  windowMs: number = WINDOW_MS
): Promise<LimitResult> {
  const now = Date.now();
  const records = await runQuery(
    `MERGE (a:LoginAttempt {key: $key})
     ON CREATE SET a.count = 0, a.windowStart = $now
     WITH a
     SET a._lock = true
     REMOVE a._lock
     WITH a
     SET a.count = CASE WHEN a.windowStart > $cutoff THEN a.count + 1 ELSE 1 END,
         a.windowStart = CASE WHEN a.windowStart > $cutoff THEN a.windowStart ELSE $now END
     RETURN a.count AS count, a.windowStart AS windowStart`,
    { key, now, cutoff: now - windowMs }
  );

  return evaluateAttempt({
    count: toNum(records[0].get("count")),
    windowStart: toNum(records[0].get("windowStart")),
    max,
    now,
    windowMs,
  });
}

/** Clear the failed-attempt counter after a successful login */
export async function clearFailures(key: string): Promise<void> {
  await runQuery(`MATCH (a:LoginAttempt {key: $key}) DETACH DELETE a`, { key });
}