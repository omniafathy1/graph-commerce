import { runQuery } from "./db";
import type { ClaimedMessage } from "./outboxWorker";
import { toNum } from "./toNum";

export const BATCH_SIZE = 20;
export const LEASE_MS = 5 * 60 * 1000;

// Due for a first or repeated attempt, or claimed by a worker whose lease has expired
const CLAIMABLE = `(m.status = 'pending' AND m.nextAttemptAt <= $now)
   OR (m.status = 'processing' AND m.leaseUntil <= $now)`;

/**
 * Claims due messages atomically. Taking the write lock first and re-checking the condition
 * means two concurrent workers never claim the same message: the loser sees the winner's lease.
 */
export async function claimMessages(now: number = Date.now()): Promise<ClaimedMessage[]> {
  const records = await runQuery(
    `MATCH (m:OutboxMessage)
     WHERE ${CLAIMABLE}
     WITH m ORDER BY m.createdAt ASC LIMIT toInteger($limit)
     SET m._lock = true
     REMOVE m._lock
     WITH m
     WHERE ${CLAIMABLE}
     SET m.status = 'processing',
         m.leaseUntil = $leaseUntil,
         m.attempts = coalesce(m.attempts, 0) + 1
     RETURN m.id AS id, m.type AS type, m.payload AS payload, m.attempts AS attempts`,
    { now, limit: BATCH_SIZE, leaseUntil: now + LEASE_MS }
  );

  return records.map((r) => ({
    id: r.get("id") as string,
    type: r.get("type") as string,
    payload: r.get("payload") as string,
    attempts: toNum(r.get("attempts")),
  }));
}

// The status guard keeps a late worker from overwriting a message that is already finished

export async function markSent(id: string): Promise<void> {
  await runQuery(
    `MATCH (m:OutboxMessage {id: $id}) WHERE m.status = 'processing'
     SET m.status = 'sent', m.sentAt = timestamp()
     REMOVE m.leaseUntil, m.error`,
    { id }
  );
}

export async function markRetry(id: string, delayMs: number, error: string): Promise<void> {
  await runQuery(
    `MATCH (m:OutboxMessage {id: $id}) WHERE m.status = 'processing'
     SET m.status = 'pending',
         m.nextAttemptAt = timestamp() + toInteger($delayMs),
         m.error = $error
     REMOVE m.leaseUntil`,
    { id, delayMs, error }
  );
}

export async function markFailed(id: string, error: string): Promise<void> {
  await runQuery(
    `MATCH (m:OutboxMessage {id: $id}) WHERE m.status = 'processing'
     SET m.status = 'failed', m.failedAt = timestamp(), m.error = $error
     REMOVE m.leaseUntil`,
    { id, error }
  );
}