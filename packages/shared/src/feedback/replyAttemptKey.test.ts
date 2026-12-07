/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { replyToAdminFeedback } from './adminFeedbackApi';
import { replyToMyFeedback } from './feedbackApi';
import { resetReplyAttemptKeysForTests } from './replyAttemptKey';

function keysSent(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls.map(
    ([, init]) => new Headers((init as RequestInit).headers).get('Idempotency-Key') ?? '',
  );
}

const reply = (body: string) =>
  new Response(
    JSON.stringify({ id: 'r1', feedbackId: 't1', authorRole: 'operator', body, createdAt: '' }),
    { status: 201, headers: { 'Content-Type': 'application/json' } },
  );

beforeEach(() => resetReplyAttemptKeysForTests());
afterEach(() => vi.unstubAllGlobals());

describe('support reply idempotency keys', () => {
  it('sends one key for a double submit of the same operator reply', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => reply('try a refresh'));
    vi.stubGlobal('fetch', fetchMock);
    await Promise.all([
      replyToAdminFeedback('t1', 'try a refresh'),
      replyToAdminFeedback('t1', 'try a refresh'),
    ]);
    const [first, second] = keysSent(fetchMock);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
  });

  it('keeps the key for a retry after a failed send, and drops it once confirmed', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockImplementation(async () => reply('still broken'));
    vi.stubGlobal('fetch', fetchMock);
    const failed = await replyToMyFeedback('t1', 'still broken');
    expect(failed.ok).toBe(false);
    await replyToMyFeedback('t1', 'still broken ');
    await replyToMyFeedback('t1', 'still broken');
    const [lost, retry, later] = keysSent(fetchMock);
    expect(retry).toBe(lost);
    expect(later).not.toBe(retry);
  });

  it('never shares a key between different messages or tickets', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);
    await replyToMyFeedback('t1', 'one');
    await replyToMyFeedback('t1', 'two');
    await replyToMyFeedback('t2', 'one');
    await replyToAdminFeedback('t1', 'one');
    expect(new Set(keysSent(fetchMock)).size).toBe(4);
  });
});
