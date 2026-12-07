import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  deleteAdminBillingPlanPrice,
  upsertAdminBillingPlan,
  upsertAdminBillingPlanPrice,
} from './adminApi';
import {
  BILLING_ME_HIDDEN,
  addBillingAddon,
  createCheckoutAttemptKey,
  fetchBillingCatalog,
  fetchBillingMe,
  removeBillingAddon,
  startCheckout,
  startCreditPackCheckout,
  startOfferCheckout,
} from './api';

afterEach(() => vi.unstubAllGlobals());

describe('billing checkout idempotency', () => {
  it('sends a fresh idempotency key for each plan checkout intent', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ url: 'https://checkout.test/session' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await startCheckout('pro');
    await startCheckout('pro');

    const first = new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Idempotency-Key');
    const second = new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get('Idempotency-Key');
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
  });

  it('also protects one-time offer checkout creation', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ url: 'https://checkout.test/offer' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await startOfferCheckout('offer-1');

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get('Idempotency-Key')).toBeTruthy();
  });

  it('reuses an explicit attempt key across a plan retry and rotates for a new intent', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ error: 'network outcome unknown' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const retryKey = createCheckoutAttemptKey();

    await startCheckout('pro', 'month', undefined, 'hosted', retryKey);
    await startCheckout('pro', 'month', undefined, 'hosted', retryKey);
    await startCheckout('pro', 'year', undefined, 'hosted', createCheckoutAttemptKey());

    const keys = fetchMock.mock.calls.map((call) =>
      new Headers(call[1]?.headers).get('Idempotency-Key'),
    );
    expect(keys[0]).toBe(retryKey);
    expect(keys[1]).toBe(retryKey);
    expect(keys[2]).not.toBe(retryKey);
  });

  it('sends the catalog price book as a checkout consistency guard', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ session_id: 'cs_1', url: '/checkout' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await startCheckout('pro', 'month', undefined, 'hosted', 'attempt-access', 'access');

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      plan_id: 'pro',
      interval: 'month',
      expected_price_book: 'access',
    });
  });

  it('carries an upper-cased promo code only when one is given', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ session_id: 'cs_1', url: '/checkout' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await startCheckout('pro', 'month', undefined, 'hosted', 'k1', 'standard', ' freemonth ');
    await startCheckout('pro', 'month', undefined, 'hosted', 'k2', 'standard');

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      promo_code: 'FREEMONTH',
    });
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).not.toHaveProperty('promo_code');
  });

  it('protects credit-pack and addon writes with the caller attempt key', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ session_id: 'cs_1', url: '/checkout' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const creditKey = createCheckoutAttemptKey();
    const addonKey = createCheckoutAttemptKey();

    await startCreditPackCheckout('credits-50', undefined, creditKey);
    await addBillingAddon('interview-pack', 1, addonKey);

    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Idempotency-Key')).toBe(
      creditKey,
    );
    expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get('Idempotency-Key')).toBe(
      addonKey,
    );
  });

  it('normalizes explicit keys and replaces a blank key', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ session_id: 'cs_1', url: '/checkout' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await startOfferCheckout('course-graphs', 1, undefined, `  ${'x'.repeat(250)}  `);
    await startCreditPackCheckout('credits-50', undefined, '   ');

    const keys = fetchMock.mock.calls.map((call) =>
      new Headers(call[1]?.headers).get('Idempotency-Key'),
    );
    expect(keys[0]).toBe('x'.repeat(200));
    expect(keys[1]).toBeTruthy();
  });
});

describe('billing me visibility', () => {
  const reply = (status: number, body: object) =>
    vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

  it('tells a plan withheld while impersonating apart from an outage', async () => {
    vi.stubGlobal('fetch', reply(403, { error: 'hidden while impersonating' }));
    await expect(fetchBillingMe()).resolves.toBe(BILLING_ME_HIDDEN);
  });

  it('still resolves null for any other failure', async () => {
    vi.stubGlobal('fetch', reply(403, { error: 'forbidden' }));
    await expect(fetchBillingMe()).resolves.toBeNull();
    vi.stubGlobal('fetch', reply(503, { error: 'database unavailable' }));
    await expect(fetchBillingMe()).resolves.toBeNull();
  });
});

describe('billing catalog authority', () => {
  it('fails closed instead of retrying through the compatibility plans endpoint', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ error: 'catalog unavailable' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchBillingCatalog()).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/billing/catalog');
    expect(fetchMock.mock.calls[0]?.[1]?.cache).toBe('no-store');
  });

  it('cancels the catalog request through the caller signal and resolves null', async () => {
    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const abort = () => reject(new DOMException('Aborted', 'AbortError'));
          if (init?.signal?.aborted) abort();
          else init?.signal?.addEventListener('abort', abort);
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    const pending = fetchBillingCatalog(controller.signal);
    controller.abort();

    await expect(pending).resolves.toBeNull();
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });

  it('never submits compatibility price fields through the plan metadata editor', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await upsertAdminBillingPlan('pro', {
      id: 'pro',
      name: 'Pro',
      price_cents: 1111,
      price_cents_annual: 2222,
      stripe_price_id: 'price_old_month',
      stripe_price_id_annual: 'price_old_year',
      trial_days: 14,
    });

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body).toEqual({ id: 'pro', name: 'Pro' });
  });

  it('uses the price-book route and defaults legacy admin callers to Standard', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await upsertAdminBillingPlanPrice('pro', 'month', { price_cents: 1700 });
    await deleteAdminBillingPlanPrice('pro', 'year');
    await upsertAdminBillingPlanPrice(
      'pro',
      'week',
      { price_book: 'access', price_cents: 200 },
      'access',
    );

    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/prices/standard/month');
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)).price_book).toBe('standard');
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('/prices/standard/year');
    expect(String(fetchMock.mock.calls[2]?.[0])).toContain('/prices/access/week');
  });
});

describe('removeBillingAddon', () => {
  it('rejects blank or whitespace offer ID without issuing DELETE', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const resEmpty = await removeBillingAddon('');
    expect(resEmpty.ok).toBe(false);
    expect(resEmpty.status).toBe(400);

    const resBlank = await removeBillingAddon('   ');
    expect(resBlank.ok).toBe(false);
    expect(resBlank.status).toBe(400);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('encodes valid offer ID and sends DELETE', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await removeBillingAddon(' addon-1 ');
    expect(res.ok).toBe(true);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/billing/addons/addon-1');
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('DELETE');
  });
});
