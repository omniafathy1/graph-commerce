import { logger } from "./logger";

export type Mail = {
  to: string;
  subject: string;
  text: string;
  /** Stable per message: a provider can use it to drop a duplicate when a send is retried */
  idempotencyKey: string;
};

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** Used in development, CI and the demo: records the send without logging the address. */
export const consoleMailer: Mailer = {
  async send(mail) {
    logger.info(
      { idempotencyKey: mail.idempotencyKey, subject: mail.subject },
      "mail sent (console mailer)"
    );
  },
};

/** A real provider would be chosen here from the environment. */
export function getMailer(): Mailer {
  return consoleMailer;
}