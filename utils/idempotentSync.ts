// Helpers that make offline-queue replays safe to repeat (INV-10).
//
// A queued write is replayed until it succeeds. If a replay inserts a row with no client id, every
// failed retry adds another copy. Rows therefore carry a real UUID made on the client, the insert
// is an "insert, ignore if it already exists", and a stuck item gives up after a few tries.

/** After this many failed tries an item stops retrying by itself; staff can still retry it by hand. */
export const MAX_AUTO_RETRIES = 5;

/** Postgres foreign-key violation: the product, branch or supplier a line points at is gone. */
export function isForeignKeyViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  return String((err as { code?: unknown }).code ?? '') === '23503';
}

/** Whether the automatic sync may try this queue item again. */
export function isAutoRetryable(item: { status: string; retryCount: number }): boolean {
  if (item.status === 'SYNCING') return false;
  if (item.status === 'PENDING') return true;
  return item.status === 'FAILED' && item.retryCount < MAX_AUTO_RETRIES;
}
