export const MAX_ATTEMPTS = 5;
const BASE_DELAY_MS = 30_000;
export const MAX_DELAY_MS = 6 * 60 * 60 * 1000;

/**
 * Delay before the next attempt: exponential and capped. Half of it is fixed and half is
 * random, so messages that failed together do not all retry at the same moment.
 */
export function retryDelayMs(
  attempts: number,
  random: () => number = Math.random
): number {
  const exponential = Math.min(
    MAX_DELAY_MS,
    BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1)
  );
  return Math.round(exponential / 2 + (exponential / 2) * random());
}

export type Outcome = "sent" | "retry" | "failed";

/** `attempts` counts the attempt that just finished. */
export function outcomeAfterAttempt(attempts: number, succeeded: boolean): Outcome {
  if (succeeded) return "sent";
  return attempts >= MAX_ATTEMPTS ? "failed" : "retry";
}