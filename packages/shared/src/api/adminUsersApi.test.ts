import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchAdminUserLearning } from './adminUsersApi';

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('fetchAdminUserLearning', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_SERVER_URL', 'https://api.example.test');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('reads every block from the learning endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          profileId: 'u 1',
          progress: {
            available: true,
            attempted: 12,
            solved: 7,
            lastActivityAt: '2026-10-20T10:00:00Z',
            xpTotal: 940,
            streakDays: 3,
            activeDays30: 11,
          },
          enrollments: {
            available: true,
            items: [
              {
                courseId: 'arrays',
                status: 'active',
                progress: 0.4,
                enrolledAt: '2026-09-01T00:00:00Z',
                updatedAt: '2026-10-01T00:00:00Z',
              },
            ],
          },
          reviews: { available: true, due: 2, scheduled: 9 },
          counts: {
            notes: 4,
            bookmarks: 1,
            tags: 0,
            prepPlans: null,
            credentials: 1,
            submissions: 30,
            studyCanvases: 5,
          },
          mail: {
            available: true,
            reminders: { enabled: true, hour: 9 },
            drip: null,
            notifications: [
              { event: 'review_due', channel: 'email', cadence: 'daily', enabled: true },
            ],
            recentLifecycle: [{ kind: 'welcome', sentAt: '2026-09-01T00:00:00Z', status: 'sent' }],
          },
          terms: {
            available: true,
            version: '2026-03',
            acceptedAt: '2026-09-01T00:00:00Z',
            surface: 'signup',
            profileVersion: null,
          },
          identities: {
            available: true,
            items: [{ provider: 'google', verified: true, createdAt: '2026-09-01' }],
          },
          referral: { available: true, code: 'ADA42', claims: 2, rewardsGranted: 1 },
          usage: {
            available: true,
            effectivePlan: 'pro',
            meters: [
              {
                meter: 'ai_requests',
                used: 3,
                limit: 20,
                remaining: 17,
                period: 'day',
                resetsAt: '2026-10-21T00:00:00Z',
                unlimited: false,
              },
            ],
          },
        },
        200,
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const learning = await fetchAdminUserLearning('u 1');

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://api.example.test/api/admin/users/u%201/learning',
    );
    expect(learning.progress).toEqual({
      available: true,
      attempted: 12,
      solved: 7,
      lastActivityAt: '2026-10-20T10:00:00Z',
      xpTotal: 940,
      streakDays: 3,
      activeDays30: 11,
    });
    expect(learning.enrollments.items).toEqual([
      {
        courseId: 'arrays',
        status: 'active',
        progress: 0.4,
        enrolledAt: '2026-09-01T00:00:00Z',
        updatedAt: '2026-10-01T00:00:00Z',
      },
    ]);
    expect(learning.counts.prepPlans).toBeNull();
    expect(learning.counts.studyCanvases).toBe(5);
    expect(learning.mail.reminders).toEqual({ enabled: true, hour: 9 });
    expect(learning.mail.drip).toBeNull();
    expect(learning.mail.notifications).toEqual([
      {
        event: 'review_due',
        channel: 'email',
        cadence: 'daily',
        enabled: true,
        timezone: null,
        quietHoursStart: null,
        quietHoursEnd: null,
        updatedAt: null,
      },
    ]);
    expect(learning.terms.surface).toBe('signup');
    expect(learning.identities.items[0]).toEqual({
      provider: 'google',
      verified: true,
      createdAt: '2026-09-01',
      lastUsedAt: null,
    });
    expect(learning.usage.effectivePlan).toBe('pro');
    expect(learning.usage.meters[0]).toMatchObject({
      meter: 'ai_requests',
      remaining: 17,
      unlimited: false,
    });
  });

  it('reads a missing or null block as unavailable instead of crashing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(
          {
            profileId: 'u1',
            progress: null,
            enrollments: { available: false },
            counts: null,
            usage: { available: true, meters: 'nope' },
          },
          200,
        ),
      ),
    );

    const learning = await fetchAdminUserLearning('u1');

    expect(learning.progress.available).toBe(false);
    expect(learning.progress.solved).toBeNull();
    expect(learning.enrollments).toEqual({ available: false, items: [] });
    expect(learning.counts.notes).toBeNull();
    expect(learning.mail.available).toBe(false);
    expect(learning.mail.recentLifecycle).toEqual([]);
    expect(learning.terms.available).toBe(false);
    expect(learning.referral.available).toBe(false);
    expect(learning.usage).toEqual({ available: true, effectivePlan: null, meters: [] });
    expect(learning.mail.notifications).toBeNull();
  });

  it('throws on failures, an empty body, and a mismatched profile id', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse({ error: 'forbidden' }, 403))
        .mockResolvedValueOnce(jsonResponse({}, 200))
        .mockResolvedValueOnce(jsonResponse({ profileId: 'other' }, 200)),
    );

    await expect(fetchAdminUserLearning('u1')).rejects.toThrow('forbidden');
    await expect(fetchAdminUserLearning('u1')).rejects.toThrow();
    await expect(fetchAdminUserLearning('u1')).rejects.toThrow();
  });
});
