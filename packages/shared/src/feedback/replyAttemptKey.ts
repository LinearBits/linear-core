import { randomId } from '../randomId';

/**
 * One idempotency key per support reply someone is trying to send.
 *
 * A double click, or a retry after a response that never arrived, used to store
 * the reply twice and email it twice. Every send of the same message to the
 * same ticket now carries the same `Idempotency-Key`, and the server answers a
 * repeat with the reply it already stored (migration 347). The key is dropped
 * once the reply is confirmed, so sending the same words again later is a new
 * message, and a different message never reuses a key.
 */
const pending = new Map<string, string>();
/** Failed sends keep their key for a retry; this bounds how many are kept. */
const MAX_PENDING = 50;

function intentOf(scope: 'operator' | 'reporter', ticketId: string, body: string): string {
  return `${scope}\n${ticketId}\n${body.trim()}`;
}

export function replyAttemptKey(
  scope: 'operator' | 'reporter',
  ticketId: string,
  body: string,
): string {
  const intent = intentOf(scope, ticketId, body);
  const held = pending.get(intent);
  if (held) return held;
  if (pending.size >= MAX_PENDING) {
    const oldest = pending.keys().next().value;
    if (oldest !== undefined) pending.delete(oldest);
  }
  const key = randomId('reply-');
  pending.set(intent, key);
  return key;
}

/** Call once the server confirmed the reply: the next send is a new message. */
export function settleReplyAttempt(
  scope: 'operator' | 'reporter',
  ticketId: string,
  body: string,
): void {
  pending.delete(intentOf(scope, ticketId, body));
}

/** Test helper. */
export function resetReplyAttemptKeysForTests(): void {
  pending.clear();
}
