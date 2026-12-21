import { logger } from "./logger";
import { isOutboxEnabled } from "./outbox";
import { sendMessage } from "./outboxSender";
import { claimMessages, markFailed, markRetry, markSent } from "./outboxStore";
import { deliver, type Summary } from "./outboxWorker";

const NONE: Summary = { sent: 0, retried: 0, failed: 0 };

export type ProcessResult = Summary & { enabled: boolean; claimed: number };

/** Never throws: it runs both right after a commit and from the scheduled sweep. */
export async function processOutbox(): Promise<ProcessResult> {
  if (!isOutboxEnabled(process.env.OUTBOX_DELIVERY)) {
    return { enabled: false, claimed: 0, ...NONE };
  }

  try {
    const messages = await claimMessages();
    if (messages.length === 0) return { enabled: true, claimed: 0, ...NONE };

    const summary = await deliver(messages, {
      send: sendMessage,
      markSent,
      markRetry,
      markFailed,
    });
    logger.info({ claimed: messages.length, ...summary }, "outbox processed");
    return { enabled: true, claimed: messages.length, ...summary };
  } catch (error) {
    // A message whose result could not be recorded is delivered again after its lease expires
    logger.error({ err: error }, "outbox processing failed");
    return { enabled: true, claimed: 0, ...NONE };
  }
}