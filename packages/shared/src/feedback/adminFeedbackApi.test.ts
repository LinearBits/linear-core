/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_RESPONSE_ERROR_MESSAGE } from '../api/request';
import { adminFeedbackExportUrl, adminFeedbackQuery, listAdminFeedback } from './adminFeedbackApi';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('adminFeedbackQuery', () => {
  function stubZone(timeZone: string) {
    const real = Intl.DateTimeFormat.prototype.resolvedOptions;
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
      this: Intl.DateTimeFormat,
    ) {
      return { ...real.call(this), timeZone };
    });
  }

  it("sends the operator's zone with a date range, so days are local, not UTC", () => {
    stubZone('America/Los_Angeles');
    const qs = new URLSearchParams(adminFeedbackQuery({ since: '2026-07-01' }));
    expect(qs.get('since')).toBe('2026-07-01');
    expect(qs.get('tz')).toBe('America/Los_Angeles');
    expect(new URLSearchParams(adminFeedbackQuery({ until: '2026-07-31' })).get('tz')).toBe(
      'America/Los_Angeles',
    );
  });

  it('carries the zone into the CSV export', () => {
    stubZone('Asia/Tokyo');
    const url = new URL(
      adminFeedbackExportUrl({ since: '2026-07-01', until: '2026-07-31' }),
      'http://localhost',
    );
    expect(url.searchParams.get('tz')).toBe('Asia/Tokyo');
  });

  it('leaves the zone off without a date filter', () => {
    stubZone('Asia/Tokyo');
    expect(new URLSearchParams(adminFeedbackQuery({ status: 'new' })).has('tz')).toBe(false);
  });
});

describe('listAdminFeedback', () => {
  it('reports a non-JSON error page as the failed status, not an empty response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>Bad Gateway</html>', { status: 502 })),
    );
    await expect(listAdminFeedback()).rejects.toThrow('Request failed (502)');
  });

  it('still treats a garbled success body as an empty response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('not json', { status: 200 })));
    await expect(listAdminFeedback()).rejects.toThrow(EMPTY_RESPONSE_ERROR_MESSAGE);
  });
});
