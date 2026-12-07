/**
 * @vitest-environment happy-dom
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUpgrade } from './hooks';

const mocks = vi.hoisted(() => ({
  sequence: 0,
  meError: false,
  meHidden: false,
  exposeMe: false,
  me: null as { plan_id: string } | null,
  effectivePlanId: undefined as string | undefined,
  accountKey: 'user-a:1',
  priceBook: 'standard' as 'standard' | 'access',
  startCheckout: vi.fn(),
  startOfferCheckout: vi.fn(),
  addBillingAddon: vi.fn(),
  openBillingPortal: vi.fn(),
}));

vi.mock('./api', () => ({
  createCheckoutAttemptKey: () => `attempt-${++mocks.sequence}`,
  startCheckout: (...args: unknown[]) => mocks.startCheckout(...args),
  startOfferCheckout: (...args: unknown[]) => mocks.startOfferCheckout(...args),
  addBillingAddon: (...args: unknown[]) => mocks.addBillingAddon(...args),
  openBillingPortal: (...args: unknown[]) => mocks.openBillingPortal(...args),
}));

vi.mock('./EntitlementsProvider', () => ({
  useOptionalEntitlements: () => ({
    accountKey: mocks.accountKey,
    meError: mocks.meError,
    meHidden: mocks.meHidden,
    effectivePlanId: mocks.effectivePlanId,
    ...(mocks.exposeMe ? { me: mocks.me } : {}),
    refresh: vi.fn(),
    fullCatalog: {
      pricing_context: {
        price_book: mocks.priceBook,
        country_code: mocks.priceBook === 'access' ? 'IN' : null,
        base_currency: 'usd',
        adaptive_pricing: mocks.priceBook === 'access',
      },
    },
  }),
  useEntitlementsContext: vi.fn(),
}));

describe('useUpgrade checkout attempts', () => {
  beforeEach(() => {
    mocks.sequence = 0;
    mocks.meError = false;
    mocks.meHidden = false;
    mocks.exposeMe = false;
    mocks.me = null;
    mocks.effectivePlanId = undefined;
    mocks.accountKey = 'user-a:1';
    mocks.priceBook = 'standard';
    mocks.startCheckout.mockReset();
    mocks.startOfferCheckout.mockReset();
    mocks.addBillingAddon.mockReset();
    mocks.openBillingPortal.mockReset();
  });

  it('sends the catalog price book and rotates the retry key when the market changes', async () => {
    mocks.startCheckout.mockResolvedValue({
      ok: false,
      status: 0,
      error: 'network outcome unknown',
    });
    const { result, rerender } = renderHook(() => useUpgrade());

    await act(() => result.current.startPlanCheckout('pro', 'month'));
    const standardKey = mocks.startCheckout.mock.calls[0]?.[4];
    expect(mocks.startCheckout.mock.calls[0]?.[5]).toBe('standard');

    mocks.priceBook = 'access';
    rerender();
    await act(() => result.current.startPlanCheckout('pro', 'month'));

    expect(mocks.startCheckout.mock.calls[1]?.[5]).toBe('access');
    expect(mocks.startCheckout.mock.calls[1]?.[4]).not.toBe(standardKey);
  });

  it('does not leave for Stripe when the plan read fails during checkout', async () => {
    let finish!: (value: unknown) => void;
    mocks.startCheckout.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result, rerender } = renderHook(() => useUpgrade());
    const before = window.location.href;
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.startPlanCheckout('pro', 'month');
    });
    mocks.meError = true;
    rerender();

    await act(async () => {
      finish({ ok: true, status: 200, data: { url: 'https://checkout.stripe.test/pay' } });
      await expect(pending).resolves.toBe(false);
    });

    expect(window.location.href).toBe(before);
    expect(mocks.startCheckout).toHaveBeenCalledOnce();
  });

  it('does not start checkout for a plan the account already holds', async () => {
    mocks.exposeMe = true;
    mocks.me = { plan_id: 'pro' };
    mocks.effectivePlanId = 'pro';
    const { result } = renderHook(() => useUpgrade());

    await act(async () => {
      await expect(result.current.startPlanCheckout('pro', 'month')).resolves.toBe(false);
    });
    expect(mocks.startCheckout).not.toHaveBeenCalled();
  });

  it('does not sell a plan the account already holds once billing answers', async () => {
    mocks.exposeMe = true;
    mocks.me = null;
    const { result, rerender } = renderHook(() => useUpgrade());
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.startPlanCheckout('pro', 'month');
    });
    expect(mocks.startCheckout).not.toHaveBeenCalled();

    mocks.me = { plan_id: 'pro' };
    mocks.effectivePlanId = 'pro';
    rerender();
    await act(async () => {
      await expect(pending).resolves.toBe(false);
    });
    expect(mocks.startCheckout).not.toHaveBeenCalled();
  });

  it('waits to charge an offer until billing has answered', async () => {
    mocks.exposeMe = true;
    mocks.me = null;
    mocks.startOfferCheckout.mockResolvedValue({
      ok: true,
      status: 200,
      data: { url: '#held' },
    });
    const { result, rerender } = renderHook(() => useUpgrade());
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.startOfferCheckout('course-graphs');
    });
    expect(mocks.startOfferCheckout).not.toHaveBeenCalled();

    mocks.me = { plan_id: 'free' };
    rerender();
    await act(async () => {
      await expect(pending).resolves.toBe(true);
    });
    expect(mocks.startOfferCheckout).toHaveBeenCalledOnce();
  });

  it('settles checkout for an anonymous account without waiting for billing me', async () => {
    mocks.accountKey = 'anonymous';
    mocks.exposeMe = true;
    const { result } = renderHook(() => useUpgrade());
    const checkout = result.current.startPlanCheckout('pro');

    await expect(Promise.race([checkout, Promise.resolve('pending')])).resolves.toBe(false);
    expect(mocks.startCheckout).not.toHaveBeenCalled();
  });

  it('blocks billing actions while the account plan is hidden for impersonation', async () => {
    mocks.meHidden = true;
    mocks.exposeMe = true;
    mocks.startCheckout.mockResolvedValue({ ok: false, status: 403, error: 'hidden' });
    mocks.startOfferCheckout.mockResolvedValue({ ok: false, status: 403, error: 'hidden' });
    mocks.addBillingAddon.mockResolvedValue({ ok: false, status: 403, error: 'hidden' });
    mocks.openBillingPortal.mockResolvedValue({ ok: false, status: 403, error: 'hidden' });
    const { result } = renderHook(() => useUpgrade());

    await expect(result.current.startPlanCheckout('pro')).resolves.toBe(false);
    await expect(result.current.startOfferCheckout('course-graphs')).resolves.toBe(false);
    await expect(result.current.addAddon('extra-seats')).resolves.toBe(false);
    await expect(result.current.openPortal()).resolves.toBe(false);
    expect(mocks.startCheckout).not.toHaveBeenCalled();
    expect(mocks.startOfferCheckout).not.toHaveBeenCalled();
    expect(mocks.addBillingAddon).not.toHaveBeenCalled();
    expect(mocks.openBillingPortal).not.toHaveBeenCalled();
  });

  it('does not open the portal when billing becomes hidden before the response', async () => {
    mocks.exposeMe = true;
    mocks.me = { plan_id: 'free' };
    let finish!: (value: unknown) => void;
    mocks.openBillingPortal.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result, rerender } = renderHook(() => useUpgrade());
    const before = window.location.href;
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.openPortal();
    });

    mocks.meHidden = true;
    rerender();
    await act(async () => {
      finish({ ok: true, status: 200, data: { url: 'https://billing.stripe.test/portal' } });
      await expect(pending).resolves.toBe(false);
    });
    expect(window.location.href).toBe(before);
  });

  it('cancels a held checkout when the account changes before billing answers', async () => {
    mocks.exposeMe = true;
    mocks.me = null;
    mocks.startOfferCheckout.mockResolvedValue({ ok: false, status: 500, error: 'failed' });
    const { result, rerender } = renderHook(() => useUpgrade());
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.startOfferCheckout('course-graphs');
    });
    expect(mocks.startOfferCheckout).not.toHaveBeenCalled();

    mocks.accountKey = 'user-b:2';
    mocks.me = { plan_id: 'free' };
    rerender();
    await act(async () => {
      await expect(pending).resolves.toBe(false);
    });
    expect(mocks.startOfferCheckout).not.toHaveBeenCalled();
  });

  it('settles a held checkout as false when the caller unmounts before billing answers', async () => {
    mocks.exposeMe = true;
    mocks.me = null;
    const { result, unmount } = renderHook(() => useUpgrade());
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.startOfferCheckout('course-graphs');
    });
    unmount();
    await expect(pending).resolves.toBe(false);
    expect(mocks.startOfferCheckout).not.toHaveBeenCalled();
  });

  it('does not open an old checkout after the billing audience changes', async () => {
    mocks.exposeMe = true;
    mocks.me = { plan_id: 'free' };
    let finish!: (value: unknown) => void;
    mocks.startCheckout.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result, rerender } = renderHook(() => useUpgrade());
    const before = window.location.href;
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.startPlanCheckout('pro', 'month');
    });
    expect(mocks.startCheckout).toHaveBeenCalledOnce();

    mocks.accountKey = 'user-b:2';
    rerender();
    await act(async () => {
      finish({ ok: true, status: 200, data: { url: 'https://checkout.stripe.test/pay' } });
      await expect(pending).resolves.toBe(false);
    });
    expect(window.location.href).toBe(before);
  });

  it('uses a fresh checkout retry key after an account change', async () => {
    mocks.exposeMe = true;
    mocks.me = { plan_id: 'free' };
    mocks.startCheckout.mockResolvedValue({ ok: false, status: 500, error: 'failed' });
    const { result, rerender } = renderHook(() => useUpgrade());
    await act(() => result.current.startPlanCheckout('pro', 'month'));
    const firstKey = mocks.startCheckout.mock.calls[0]?.[4];

    mocks.accountKey = 'user-b:2';
    rerender();
    await act(() => result.current.startPlanCheckout('pro', 'month'));
    expect(mocks.startCheckout.mock.calls[1]?.[4]).not.toBe(firstKey);
  });

  it('does not start a charge when billing could not be read', async () => {
    mocks.meError = true;
    const { result } = renderHook(() => useUpgrade());

    await act(() => result.current.startPlanCheckout('pro', 'month'));
    await act(() => result.current.startOfferCheckout('course-graphs'));
    await act(() => result.current.addAddon('addon-1'));

    expect(mocks.startCheckout).not.toHaveBeenCalled();
    expect(mocks.startOfferCheckout).not.toHaveBeenCalled();
    expect(mocks.addBillingAddon).not.toHaveBeenCalled();
  });

  it('keeps non-Pro checkout on Standard inside an Access market', async () => {
    mocks.priceBook = 'access';
    mocks.startCheckout.mockResolvedValue({ ok: false, status: 500, error: 'failed' });
    const { result } = renderHook(() => useUpgrade());

    await act(() => result.current.startPlanCheckout('starter', 'month'));

    expect(mocks.startCheckout.mock.calls[0]?.[5]).toBe('standard');
  });

  it('coalesces plan, offer, and addon mutations while preserving the retry key', async () => {
    let finish!: (value: unknown) => void;
    mocks.startCheckout
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      )
      .mockResolvedValueOnce({ ok: false, status: 0, error: 'network outcome unknown' });
    const { result } = renderHook(() => useUpgrade());
    let monthRequest!: Promise<boolean>;
    let ignoredYear!: Promise<boolean>;
    let ignoredOffer!: Promise<boolean>;
    let ignoredAddon!: Promise<boolean>;

    act(() => {
      monthRequest = result.current.startPlanCheckout('pro', 'month');
      ignoredYear = result.current.startPlanCheckout('pro', 'year');
      ignoredOffer = result.current.startOfferCheckout('course-graphs');
      ignoredAddon = result.current.addAddon('extra-seats', 2);
    });

    expect(mocks.startCheckout).toHaveBeenCalledOnce();
    expect(mocks.startOfferCheckout).not.toHaveBeenCalled();
    expect(mocks.addBillingAddon).not.toHaveBeenCalled();
    const monthKey = mocks.startCheckout.mock.calls[0]?.[4];

    await act(async () => {
      finish({ ok: false, status: 0, error: 'network outcome unknown' });
      await expect(monthRequest).resolves.toBe(false);
      await expect(ignoredYear).resolves.toBe(false);
      await expect(ignoredOffer).resolves.toBe(false);
      await expect(ignoredAddon).resolves.toBe(false);
    });

    await act(async () => {
      await expect(result.current.startPlanCheckout('pro', 'month')).resolves.toBe(false);
    });
    expect(mocks.startCheckout).toHaveBeenCalledTimes(2);
    expect(mocks.startCheckout.mock.calls[1]?.[4]).toBe(monthKey);
  });

  it('retains an offer key through failures and malformed success, then rotates after a URL', async () => {
    mocks.startOfferCheckout
      .mockResolvedValueOnce({ ok: false, status: 0, error: 'network outcome unknown' })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { session_id: 'cs_1' } })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { session_id: 'cs_1', url: '#checkout' },
      })
      .mockResolvedValueOnce({ ok: false, status: 500, error: 'failed' });
    const { result } = renderHook(() => useUpgrade());

    await act(() => result.current.startOfferCheckout('course-graphs'));
    await act(() => result.current.startOfferCheckout('course-graphs'));
    await act(() => result.current.startOfferCheckout('course-graphs'));
    await act(() => result.current.startOfferCheckout('course-graphs'));

    const keys = mocks.startOfferCheckout.mock.calls.map((call) => call[3]);
    expect(keys.slice(0, 3)).toEqual(['attempt-1', 'attempt-1', 'attempt-1']);
    expect(keys[3]).toBe('attempt-2');
  });

  it('retains an addon key on failure and rotates it only after success', async () => {
    mocks.addBillingAddon
      .mockResolvedValueOnce({ ok: false, status: 0, error: 'network outcome unknown' })
      .mockResolvedValueOnce({ ok: false, status: 500, error: 'failed' })
      .mockResolvedValueOnce({ ok: true, status: 200, data: {} })
      .mockResolvedValueOnce({ ok: false, status: 500, error: 'failed again' });
    const { result } = renderHook(() => useUpgrade());

    await act(() => result.current.addAddon('extra-seats', 2));
    await act(() => result.current.addAddon('extra-seats', 2));
    await act(() => result.current.addAddon('extra-seats', 2));
    await act(() => result.current.addAddon('extra-seats', 2));

    const keys = mocks.addBillingAddon.mock.calls.map((call) => call[2]);
    expect(keys.slice(0, 3)).toEqual(['attempt-1', 'attempt-1', 'attempt-1']);
    expect(keys[3]).toBe('attempt-2');
  });
});
