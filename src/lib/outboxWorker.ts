import { outcomeAfterAttempt, retryDelayMs } from "./outboxDelivery";

export type ClaimedMessage = {
  id: string;
  type: string;
  payload: string;
  /** Includes the attempt being made now */
  attempts: number;
};

/** Retrying cannot help (unknown type, deleted order or customer): fail the message at once. */
export class PermanentDeliveryError extends Error {}

export type Summary = { sent: number; retried: number; failed: number };

type Deps = {
  send: (message: ClaimedMessage) => Promise<void>;
  markSent: (id: string) => Promise<void>;
  markRetry: (id: string, delayMs: number, error: string) => Promise<void>;
  markFailed: (id: string, error: string) => Promise<void>;
  random?: () => number;
};

const MAX_ERROR_LENGTH = 300;

function errorText(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, MAX_ERROR_LENGTH);
}

/**
 * One failing message never blocks the others. If marking a message as sent fails after the
 * send succeeded, the error propagates and the message is delivered again once its lease
 * expires: delivery is at-least-once.
 */
export async function deliver(
  messages: ClaimedMessage[],
  deps: Deps
): Promise<Summary> {
  const summary: Summary = { sent: 0, retried: 0, failed: 0 };

  for (const message of messages) {
    try {
      await deps.send(message);
    } catch (error) {
      const reason = errorText(error);
      const giveUp =
        error instanceof PermanentDeliveryError ||
        outcomeAfterAttempt(message.attempts, false) === "failed";

      if (giveUp) {
        await deps.markFailed(message.id, reason);
        summary.failed++;
      } else {
        await deps.markRetry(
          message.id,
          retryDelayMs(message.attempts, deps.random),
          reason
        );
        summary.retried++;
      }
      continue;
    }

    await deps.markSent(message.id);
    summary.sent++;
  }

  return summary;
}