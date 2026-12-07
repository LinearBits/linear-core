/**
 * @vitest-environment happy-dom
 */
import { useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EntitlementsProvider,
  resetEntitlementsCachesForTests,
  useEntitlementsContext,
} from './EntitlementsProvider';
import type { BillingCatalog, BillingMe } from './types';
import { BILLING_ME_HIDDEN } from './billingMeHidden';

const pending = vi.hoisted(() => {
  const me: Array<(value: BillingMe | { hidden: true } | null) => void> = [];
  const catalog: Array<(value: BillingCatalog | null) => void> = [];
  return {
    me,
    catalog,
    fetchBillingMe: vi.fn(
      () => new Promise<BillingMe | { hidden: true } | null>((r) => me.push(r)),
    ),
    fetchBillingCatalog: vi.fn(() => new Promise<BillingCatalog | null>((r) => catalog.push(r))),
  };
});

vi.mock('./api', () => ({
  fetchBillingCatalog: pending.fetchBillingCatalog,
  fetchBillingMe: pending.fetchBillingMe,
}));

const CATALOG: BillingCatalog = {
  enabled: true,
  plans: [],
  services: [],
  entitlements: [],
  offers: [],
};

function billingMe(planId: 'free' | 'pro', profileId = USER_A.id): BillingMe {
  return {
    profile_id: profileId,
    plan_id: planId,
    effective_plan_id: planId,
    subscription_status: planId === 'pro' ? 'active' : 'none',
    flags: { [`flag_${planId}`]: true },
    limits: {},
    balances: {},
    content: {},
    addons: [],
  };
}

// A billing answer from an API that sends no effective_plan_id, so the client has
// to derive the plan from the status pair (the dunning grace lives there).
function pastDueMe(periodEnd: string, profileId = USER_A.id): BillingMe {
  const { effective_plan_id: _derived, ...rest } = billingMe('pro', profileId);
  return { ...rest, subscription_status: 'past_due', current_period_end: periodEnd } as BillingMe;
}

function EffectiveProbe() {
  const { effectivePlanId } = useEntitlementsContext();
  return <span data-testid="effective">{effectivePlanId}</span>;
}

function Probe({ wantCatalog = false }: { wantCatalog?: boolean }) {
  const {
    planId,
    entitlements,
    ensureCatalog,
    fullCatalog,
    catalogAttempted,
    loading,
    refresh,
    refreshCatalog,
    isAdmin,
    meter,
    meError,
    meHidden,
    accountMismatch,
  } = useEntitlementsContext();
  useEffect(() => {
    if (wantCatalog) ensureCatalog();
  }, [wantCatalog, ensureCatalog]);
  return (
    <div>
      <span data-testid="plan">{planId}</span>
      <span data-testid="admin">{isAdmin ? 'yes' : 'no'}</span>
      <span data-testid="me-state">{meHidden ? 'hidden' : meError ? 'error' : 'ok'}</span>
      <span data-testid="account-mismatch">{accountMismatch ? 'yes' : 'no'}</span>
      <span data-testid="meter">{meter('learn_tokens').unlimited ? 'unlimited' : 'metered'}</span>
      <span data-testid="flags">{Object.keys(entitlements).sort().join(',')}</span>
      <span data-testid="price-book">{fullCatalog?.pricing_context?.price_book ?? ''}</span>
      <span data-testid="catalog-state">
        {fullCatalog ? 'ready' : !catalogAttempted ? 'idle' : loading ? 'loading' : 'failed'}
      </span>
      <button type="button" onClick={() => void refresh()}>
        Refresh entitlements
      </button>
      <button type="button" onClick={() => void refreshCatalog()}>
        Refresh catalog
      </button>
    </div>
  );
}

const USER_A = { id: 'user-a', plan_id: null, subscription_status: null };
const USER_B = { id: 'user-b', plan_id: null, subscription_status: null };

describe('EntitlementsProvider account switch', () => {
  beforeEach(() => {
    resetEntitlementsCachesForTests();
    pending.me.length = 0;
    pending.catalog.length = 0;
    pending.fetchBillingCatalog.mockClear();
    pending.fetchBillingMe.mockClear();
  });

  it('marks the first catalog request as pending until its result settles', async () => {
    render(
      <EntitlementsProvider profile={null} isAnonymous={true}>
        <Probe wantCatalog />
      </EntitlementsProvider>,
    );
    expect(pending.catalog).toHaveLength(1);
    expect(screen.getByTestId('catalog-state').textContent).toBe('loading');

    await act(async () => pending.catalog[0]!(null));
    expect(screen.getByTestId('catalog-state').textContent).toBe('failed');
  });

  afterEach(() => cleanup());

  it('invalidates the location catalog cache before a forced price-book refresh', async () => {
    render(
      <EntitlementsProvider isAnonymous>
        <Probe wantCatalog />
      </EntitlementsProvider>,
    );
    await waitFor(() => expect(pending.catalog).toHaveLength(1));
    await act(async () => {
      pending.catalog[0]!({
        ...CATALOG,
        pricing_context: {
          price_book: 'access',
          country_code: 'IN',
          base_currency: 'usd',
          adaptive_pricing: true,
        },
      });
    });
    expect(screen.getByTestId('price-book').textContent).toBe('access');

    fireEvent.click(screen.getByRole('button', { name: 'Refresh catalog' }));
    await waitFor(() => expect(pending.catalog).toHaveLength(2));
    expect(screen.getByTestId('price-book').textContent).toBe('');
    await act(async () => {
      pending.catalog[1]!({
        ...CATALOG,
        pricing_context: {
          price_book: 'standard',
          country_code: 'US',
          base_currency: 'usd',
          adaptive_pricing: false,
        },
      });
    });
    expect(screen.getByTestId('price-book').textContent).toBe('standard');
    expect(pending.fetchBillingCatalog).toHaveBeenCalledTimes(2);
  });

  it('supersedes an in-flight catalog when pricing recovery forces a fresh request', async () => {
    render(
      <EntitlementsProvider isAnonymous>
        <Probe wantCatalog />
      </EntitlementsProvider>,
    );
    await waitFor(() => expect(pending.catalog).toHaveLength(1));

    fireEvent.click(screen.getByRole('button', { name: 'Refresh catalog' }));
    await waitFor(() => expect(pending.catalog).toHaveLength(2));

    await act(async () => {
      pending.catalog[1]!({
        ...CATALOG,
        pricing_context: {
          price_book: 'standard',
          country_code: 'US',
          base_currency: 'usd',
          adaptive_pricing: false,
        },
      });
    });
    expect(screen.getByTestId('price-book').textContent).toBe('standard');

    await act(async () => {
      pending.catalog[0]!({
        ...CATALOG,
        pricing_context: {
          price_book: 'access',
          country_code: 'IN',
          base_currency: 'usd',
          adaptive_pricing: true,
        },
      });
    });
    expect(screen.getByTestId('price-book').textContent).toBe('standard');
    expect(pending.fetchBillingCatalog).toHaveBeenCalledTimes(2);
  });

  it('ignores a late /api/billing/me success from the previous account', async () => {
    const view = render(
      <EntitlementsProvider profile={USER_A} isAnonymous={false}>
        <Probe />
      </EntitlementsProvider>,
    );
    expect(pending.me).toHaveLength(1);

    view.rerender(
      <EntitlementsProvider profile={USER_B} isAnonymous={false}>
        <Probe />
      </EntitlementsProvider>,
    );
    expect(pending.me).toHaveLength(2);

    await act(async () => {
      pending.catalog[0]!(CATALOG);
      pending.me[1]!(billingMe('pro', USER_B.id));
    });
    expect(screen.getByTestId('plan').textContent).toBe('pro');

    // Account A's request finally lands. It describes a different user, so it
    // must not overwrite the entitlements the new account already resolved.
    await act(async () => {
      pending.me[0]!(billingMe('free'));
    });
    expect(screen.getByTestId('plan').textContent).toBe('pro');
    expect(screen.getByTestId('flags').textContent).toBe('flag_pro');
  });

  it('rejects a billing payload for another account while the auth profile is stale', async () => {
    const onAccountMismatch = vi.fn();
    render(
      <EntitlementsProvider
        profile={{ ...USER_A, is_admin: true }}
        isAnonymous={false}
        onAccountMismatch={onAccountMismatch}
      >
        <Probe />
      </EntitlementsProvider>,
    );

    await act(async () => {
      pending.catalog[0]!(CATALOG);
      pending.me[0]!({ ...billingMe('pro'), profile_id: USER_B.id } as BillingMe);
    });

    expect(screen.getByTestId('plan').textContent).toBe('free');
    expect(screen.getByTestId('flags').textContent).toBe('');
    expect(screen.getByTestId('admin').textContent).toBe('no');
    expect(screen.getByTestId('me-state').textContent).toBe('error');
    expect(screen.getByTestId('account-mismatch').textContent).toBe('yes');
    expect(onAccountMismatch).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh entitlements' }));
    await waitFor(() => expect(pending.me).toHaveLength(2));
    await act(async () => {
      pending.catalog[1]!(CATALOG);
      pending.me[1]!({ ...billingMe('pro'), profile_id: USER_A.id } as BillingMe);
    });
    expect(screen.getByTestId('plan').textContent).toBe('pro');
    expect(screen.getByTestId('admin').textContent).toBe('yes');
    expect(screen.getByTestId('me-state').textContent).toBe('ok');
    expect(screen.getByTestId('account-mismatch').textContent).toBe('no');
  });

  it('refetches billing state when the same account starts a new session', async () => {
    const view = render(
      <EntitlementsProvider profile={USER_A} isAnonymous={false} sessionEpoch={1}>
        <Probe />
      </EntitlementsProvider>,
    );
    expect(pending.me).toHaveLength(1);

    view.rerender(
      <EntitlementsProvider profile={USER_A} isAnonymous={false} sessionEpoch={2}>
        <Probe />
      </EntitlementsProvider>,
    );
    expect(pending.me).toHaveLength(2);

    await act(async () => {
      pending.catalog[0]!(CATALOG);
      pending.me[1]!(billingMe('pro'));
    });
    expect(screen.getByTestId('plan').textContent).toBe('pro');

    await act(async () => {
      pending.me[0]!(billingMe('free'));
    });
    expect(screen.getByTestId('plan').textContent).toBe('pro');
  });

  it('ignores a late anonymous resolution from before sign-in', async () => {
    const view = render(
      <EntitlementsProvider profile={null} isAnonymous={true}>
        <Probe wantCatalog />
      </EntitlementsProvider>,
    );
    // Anonymous refresh skips /me entirely and waits only on the catalog.
    expect(pending.catalog).toHaveLength(1);
    expect(pending.me).toHaveLength(0);

    view.rerender(
      <EntitlementsProvider profile={USER_B} isAnonymous={false}>
        <Probe wantCatalog />
      </EntitlementsProvider>,
    );
    expect(pending.me).toHaveLength(1);

    await act(async () => {
      pending.catalog[0]!(CATALOG);
      pending.me[0]!(billingMe('pro', USER_B.id));
    });
    expect(screen.getByTestId('plan').textContent).toBe('pro');
    expect(screen.getByTestId('flags').textContent).toBe('flag_pro');
  });

  it('refetches the location-scoped catalog on refresh instead of reusing a stale book', async () => {
    render(
      <EntitlementsProvider isAnonymous>
        <Probe wantCatalog />
      </EntitlementsProvider>,
    );
    await waitFor(() => expect(pending.catalog).toHaveLength(1));
    await act(async () => {
      pending.catalog[0]!({
        ...CATALOG,
        pricing_context: {
          price_book: 'access',
          country_code: 'IN',
          base_currency: 'usd',
          adaptive_pricing: true,
        },
      });
    });
    expect(screen.getByTestId('price-book').textContent).toBe('access');

    fireEvent.click(screen.getByRole('button', { name: 'Refresh entitlements' }));
    await waitFor(() => expect(pending.catalog).toHaveLength(2));
    await act(async () => {
      pending.catalog[1]!({
        ...CATALOG,
        pricing_context: {
          price_book: 'standard',
          country_code: 'US',
          base_currency: 'usd',
          adaptive_pricing: false,
        },
      });
    });
    expect(screen.getByTestId('price-book').textContent).toBe('standard');
    expect(pending.fetchBillingCatalog).toHaveBeenCalledTimes(2);
  });

  it('prefers refreshed billing state over stale auth profile plan fields', async () => {
    render(
      <EntitlementsProvider
        profile={{ id: 'paid-user', plan_id: 'free', subscription_status: 'none' }}
        isAnonymous={false}
      >
        <Probe />
      </EntitlementsProvider>,
    );

    await act(async () => {
      pending.catalog[0]!(CATALOG);
      pending.me[0]!(billingMe('pro', 'paid-user'));
    });

    expect(screen.getByTestId('plan').textContent).toBe('pro');
    expect(screen.getByTestId('flags').textContent).toBe('flag_pro');
  });

  it('ignores a late /api/billing/me failure from the previous account', async () => {
    const view = render(
      <EntitlementsProvider profile={USER_A} isAnonymous={false}>
        <Probe />
      </EntitlementsProvider>,
    );
    view.rerender(
      <EntitlementsProvider profile={USER_B} isAnonymous={false}>
        <Probe />
      </EntitlementsProvider>,
    );

    await act(async () => {
      pending.catalog[0]!(CATALOG);
      pending.me[1]!(billingMe('pro', USER_B.id));
    });
    await act(async () => {
      pending.me[0]!(null);
    });
    expect(screen.getByTestId('plan').textContent).toBe('pro');
    expect(screen.getByTestId('flags').textContent).toBe('flag_pro');
  });

  it('reports a plan withheld while impersonating as hidden, not failed', async () => {
    render(
      <EntitlementsProvider profile={USER_A} isAnonymous={false}>
        <Probe />
      </EntitlementsProvider>,
    );
    await act(async () => {
      pending.catalog[0]!(CATALOG);
      pending.me[0]!(BILLING_ME_HIDDEN);
    });
    expect(screen.getByTestId('me-state').textContent).toBe('hidden');
    expect(screen.getByTestId('plan').textContent).toBe('free');

    // A later real failure is an error again, never a stale "hidden".
    fireEvent.click(screen.getByRole('button', { name: 'Refresh entitlements' }));
    await act(async () => {
      pending.catalog[1]!(CATALOG);
      pending.me[1]!(null);
    });
    expect(screen.getByTestId('me-state').textContent).toBe('error');
  });

  it('does not inherit profile.plan_id when /api/billing/me fails', async () => {
    render(
      <EntitlementsProvider
        profile={{ id: 'paid-user', plan_id: 'pro', subscription_status: 'active' }}
        isAnonymous={false}
      >
        <Probe />
      </EntitlementsProvider>,
    );

    await act(async () => {
      pending.catalog[0]!(CATALOG);
      pending.me[0]!(null);
    });

    expect(screen.getByTestId('plan').textContent).toBe('free');
  });

  it('revokes cached paid access when a later billing read fails', async () => {
    render(
      <EntitlementsProvider profile={USER_A} isAnonymous={false}>
        <Probe />
      </EntitlementsProvider>,
    );
    await act(async () => {
      pending.catalog[0]!(CATALOG);
      pending.me[0]!(billingMe('pro'));
    });
    expect(screen.getByTestId('plan').textContent).toBe('pro');

    fireEvent.click(screen.getByRole('button', { name: 'Refresh entitlements' }));
    await act(async () => {
      pending.catalog[1]!(CATALOG);
      pending.me[1]!(null);
    });
    expect(screen.getByTestId('me-state').textContent).toBe('error');
    expect(screen.getByTestId('plan').textContent).toBe('free');
    expect(screen.getByTestId('flags').textContent).not.toContain('flag_pro');

    cleanup();
    render(
      <EntitlementsProvider profile={USER_A} isAnonymous={false}>
        <Probe />
      </EntitlementsProvider>,
    );
    expect(screen.getByTestId('plan').textContent).toBe('free');
  });

  it('takes no paid plan from the profile while billing has not answered', () => {
    // Billing is the only source of the plan: an unanswered read fails closed, the
    // same as a failed one, so a stale profile cannot unlock anything on its own.
    render(
      <EntitlementsProvider
        profile={{
          id: 'dunning',
          plan_id: 'pro',
          subscription_status: 'past_due',
          current_period_end: '2099-01-01T00:00:00Z',
        }}
        isAnonymous={false}
      >
        <EffectiveProbe />
      </EntitlementsProvider>,
    );

    expect(screen.getByTestId('effective').textContent).toBe('free');
  });

  it('keeps a past-due plan once billing answers and the paid period is open', async () => {
    render(
      <EntitlementsProvider profile={{ id: 'dunning' }} isAnonymous={false}>
        <EffectiveProbe />
      </EntitlementsProvider>,
    );

    await act(async () => {
      pending.catalog[0]!(CATALOG);
      pending.me[0]!(pastDueMe('2099-01-01T00:00:00Z', 'dunning'));
    });

    expect(screen.getByTestId('effective').textContent).toBe('pro');
  });

  it('ends a past-due plan once billing answers and the paid period has ended', async () => {
    render(
      <EntitlementsProvider profile={{ id: 'lapsed' }} isAnonymous={false}>
        <EffectiveProbe />
      </EntitlementsProvider>,
    );

    await act(async () => {
      pending.catalog[0]!(CATALOG);
      pending.me[0]!(pastDueMe('2000-01-01T00:00:00Z'));
    });

    expect(screen.getByTestId('effective').textContent).toBe('free');
  });

  it('treats a billing-known admin as staff while the profile is still free', async () => {
    render(
      <EntitlementsProvider
        profile={{ id: 'staff', plan_id: 'free', subscription_status: 'none' }}
        isAnonymous={false}
      >
        <Probe />
      </EntitlementsProvider>,
    );

    await act(async () => {
      pending.catalog[0]!(CATALOG);
      pending.me[0]!({ ...billingMe('free', 'staff'), is_admin: true });
    });

    expect(screen.getByTestId('plan').textContent).toBe('free');
    expect(screen.getByTestId('admin').textContent).toBe('yes');
    expect(screen.getByTestId('meter').textContent).toBe('unlimited');
  });

  it('drops cached admin privileges while the auth session is unverified', async () => {
    const profile = { id: 'staff', plan_id: 'free', subscription_status: 'none' };
    const view = render(
      <EntitlementsProvider profile={profile} isAnonymous={false} authVerified>
        <Probe />
      </EntitlementsProvider>,
    );
    await act(async () => {
      pending.catalog[0]!(CATALOG);
      pending.me[0]!({ ...billingMe('free', 'staff'), is_admin: true });
    });
    expect(screen.getByTestId('admin').textContent).toBe('yes');
    expect(screen.getByTestId('meter').textContent).toBe('unlimited');

    view.rerender(
      <EntitlementsProvider profile={profile} isAnonymous={false} authVerified={false}>
        <Probe />
      </EntitlementsProvider>,
    );
    expect(screen.getByTestId('admin').textContent).toBe('no');
    expect(screen.getByTestId('meter').textContent).toBe('metered');

    view.rerender(
      <EntitlementsProvider profile={profile} isAnonymous={false} authVerified>
        <Probe />
      </EntitlementsProvider>,
    );
    expect(screen.getByTestId('admin').textContent).toBe('yes');
  });

  it('preserves plan features in value.entitlements when /api/billing/me resolves with empty flags', async () => {
    render(
      <EntitlementsProvider
        profile={{ id: USER_A.id, plan_id: 'pro', subscription_status: 'active' }}
        isAnonymous={false}
      >
        <Probe wantCatalog />
      </EntitlementsProvider>,
    );
    await act(async () => {
      pending.catalog[0]!({
        ...CATALOG,
        plans: [
          {
            id: 'pro',
            name: 'Pro',
            features: ['ai_resume', 'unlimited_runs', 'study_canvas'],
          } as never,
        ],
      });
      pending.me[0]!({
        ...billingMe('pro', USER_A.id),
        flags: { study_canvas: false },
      });
    });
    const activeFlags = screen
      .getByTestId('flags')
      .textContent!.split(',')
      .filter(Boolean);
    expect(activeFlags).toContain('ai_resume');
    expect(activeFlags).toContain('unlimited_runs');
  });
});
