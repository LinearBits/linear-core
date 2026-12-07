import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createAdminPage,
  deleteAdminPage,
  getAdminPage,
  getAdminUser,
  listAdminUsers,
  publishAdminPage,
  patchAdminUser,
  patchAdminUserBilling,
  unpublishAdminPage,
  updateAdminPage,
} from './adminUsersApi';
import { getPublicPage, type PageRecord, type PageUpdateInput } from './usersApi';

const page: PageRecord & { updated_at: string } = {
  id: 'page-1',
  slug: 'student-handbook',
  title: 'Student handbook',
  summary: 'Reference material',
  content: { version: 1, root: [] },
  published: true,
  updated_at: '2026-08-07T05:00:00Z',
};

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('pages API', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_SERVER_URL', 'https://api.example.test');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('returns null only when a public page is not found', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'not found' }, 404)));

    await expect(getPublicPage('missing page')).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledWith(
      'https://api.example.test/api/pages/missing%20page',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('surfaces public page server and network failures without operator text', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'query failed' }, 500))
      .mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getPublicPage(page.slug)).rejects.toThrow('Something went wrong on our side');
    await expect(getPublicPage(page.slug)).rejects.toThrow('Network error');
  });

  it('keeps admin not-found distinct from authorization failures', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'not found' }, 404))
      .mockResolvedValueOnce(jsonResponse({ error: 'forbidden' }, 403));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getAdminPage('missing')).resolves.toBeNull();
    await expect(getAdminPage('denied')).rejects.toThrow('forbidden');
  });

  it('sends the loaded revision with explicit page actions', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ...page, published: false }, 200));
    vi.stubGlobal('fetch', fetchMock);

    await expect(unpublishAdminPage(page.id, page.updated_at!)).resolves.toMatchObject({
      ok: true,
      data: { published: false },
    });
    await publishAdminPage(page.id, page.updated_at!);
    await deleteAdminPage(page.id, page.updated_at!);
    expect(fetchMock).toHaveBeenCalledWith(
      `https://api.example.test/api/admin/pages/${page.id}/unpublish`,
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({ expected_updated_at: page.updated_at }),
      }),
    );
    expect(JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit).body))).toEqual({
      expected_updated_at: page.updated_at,
    });
    expect(JSON.parse(String((fetchMock.mock.calls[2]?.[1] as RequestInit).body))).toEqual({
      expected_updated_at: page.updated_at,
    });
  });

  it('keeps publication state in explicit actions', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(page, 200));
    vi.stubGlobal('fetch', fetchMock);

    await createAdminPage(page);
    await updateAdminPage(page.id, page);

    const createInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(createInit.body))).toEqual({
      slug: page.slug,
      title: page.title,
      summary: page.summary,
      content: page.content,
    });
    const updateInit = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect(JSON.parse(String(updateInit.body))).toEqual({
      slug: page.slug,
      title: page.title,
      summary: page.summary,
      content: page.content,
      expected_updated_at: page.updated_at,
    });
  });

  it('requires the loaded revision before updating', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      updateAdminPage(page.id, {
        ...page,
        updated_at: undefined,
      } as unknown as PageUpdateInput),
    ).rejects.toThrow('updated_at is required to update a page');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('admin billing API', () => {
  beforeEach(() => vi.stubEnv('VITE_API_SERVER_URL', 'https://api.example.test'));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('requires a complete billing echo for the account that was changed', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse({ current_period_end: null }, 200))
        .mockResolvedValueOnce(
          jsonResponse(
            {
              profile_id: 'other',
              plan_id: 'pro',
              subscription_status: 'comp',
              current_period_end: null,
            },
            200,
          ),
        )
        .mockResolvedValueOnce(
          jsonResponse(
            {
              profile_id: 'u1',
              plan_id: 'pro',
              subscription_status: 'comp',
              current_period_end: null,
            },
            200,
          ),
        ),
    );
    const change = { plan_id: 'pro', subscription_status: 'comp' };

    expect((await patchAdminUserBilling('u1', change)).ok).toBe(false);
    expect((await patchAdminUserBilling('u1', change)).ok).toBe(false);
    await expect(patchAdminUserBilling('u1', change)).resolves.toMatchObject({
      ok: true,
      data: { profile_id: 'u1', plan_id: 'pro', subscription_status: 'comp' },
    });
  });
});

describe('admin account API', () => {
  beforeEach(() => vi.stubEnv('VITE_API_SERVER_URL', 'https://api.example.test'));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('distinguishes a missing user from failed and mismatched lookups', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse({ error: 'not found' }, 404))
        .mockResolvedValueOnce(jsonResponse({ error: 'forbidden' }, 403))
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce(
          jsonResponse({ id: 'other', admin_role: '', admin_modules: {} }, 200),
        )
        .mockResolvedValueOnce(jsonResponse({ id: 'u1', admin_role: '' }, 200))
        .mockResolvedValueOnce(jsonResponse({ id: 'u1', admin_role: '', admin_modules: {} }, 200)),
    );

    await expect(getAdminUser('u1')).resolves.toBeNull();
    await expect(getAdminUser('u1')).rejects.toThrow('forbidden');
    await expect(getAdminUser('u1')).rejects.toThrow(/network/i);
    await expect(getAdminUser('u1')).rejects.toThrow();
    await expect(getAdminUser('u1')).rejects.toThrow();
    await expect(getAdminUser('u1')).resolves.toMatchObject({ id: 'u1' });
  });

  it('sends both staff and nonstaff filters to the server', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(jsonResponse({ rows: [], total: 0 }, 200)));
    vi.stubGlobal('fetch', fetchMock);

    await listAdminUsers({ email: 'ada', end: 8, is_admin: false });
    await listAdminUsers({ is_admin: true });

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://api.example.test/api/admin/users?_end=8&email=ada&is_admin=false',
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'https://api.example.test/api/admin/users?is_admin=true',
    );
  });

  it('uses the verified body total and rejects a missing total', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ rows: [], total: 2 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json', 'X-Total-Count': '99' },
          }),
        )
        .mockResolvedValueOnce(jsonResponse({ rows: [] }, 200)),
    );

    await expect(listAdminUsers()).resolves.toEqual({ rows: [], total: 2 });
    await expect(listAdminUsers()).rejects.toThrow();
  });

  it('requires role and grants in the saved account response', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse({ id: 'u1', display_name: 'Ada' }, 200))
        .mockResolvedValueOnce(
          jsonResponse({ id: 'u2', display_name: 'Ada', admin_role: '', admin_modules: {} }, 200),
        )
        .mockResolvedValueOnce(
          jsonResponse({ id: 'u1', display_name: 'Ada', admin_role: '', admin_modules: {} }, 200),
        ),
    );

    expect((await patchAdminUser('u1', { display_name: 'Ada' })).ok).toBe(false);
    expect((await patchAdminUser('u1', { display_name: 'Ada' })).ok).toBe(false);
    expect((await patchAdminUser('u1', { display_name: 'Ada' })).ok).toBe(true);
  });
});
