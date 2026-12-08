/**
 * @vitest-environment happy-dom
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BillingUsagePage } from './BillingUsagePage';
import {
  EntitlementsProvider,
  resetEntitlementsCachesForTests,
  useEntitlementsContext,
} from './EntitlementsProvider';
import type { BillingCatalog, BillingMe } from './types';

const pending = vi.hoisted(() => {
  const me: Array<(value: BillingMe | null) => void> = [];
  const catalog: Array<(value: BillingCatalog | null) => void> = [];
  return {
    me,
    catalog,
    fetchBillingMe: vi.fn(() => new Promise<BillingMe | null>((r) => me.push(r))),
    fetchBillingCatalog: vi.fn(() => new Promise<BillingCatalog | null>((r) => catalog.push(r))),
    fetchBillingPurchases: vi.fn(async (): Promise<Array<Record<string, unknown>>> => []),
    fetchBillingUsage: vi.fn(async () => null),
    removeBillingAddon: vi.fn(async (..._args: unknown[]) => ({ ok: true })),
  };
});

vi.mock('./api', () => ({
  fetchBillingCatalog: pending.fetchBillingCatalog,
  fetchBillingMe: pending.fetchBillingMe,
  fetchBillingPurchases: pending.fetchBillingPurchases,
  fetchBillingUsage: pending.fetchBillingUsage,
  removeBillingAddon: (...args: unknown[]) => pending.removeBillingAddon(...args),
}));

const CATALOG: BillingCatalog = {
  enabled: true,
  services: [
    { id: 'ai', name: 'AI', description: '', sort_order: 1, active: true },
    { id: 'autoapply', name: 'Auto-apply', description: '', sort_order: 2, active: true },
    { id: 'resumes', name: 'Resumes', description: '', sort_order: 3, active: true },
  ],
  entitlements: [
    {
      key: 'ai_requests',
      service_id: 'ai',
      kind: 'meter',
      unit: 'request',
      reset_period: 'day',
      rollover: false,
      display_name: 'AI Requests',
      description: '',
      active: true,
    },
    {
      key: 'job_applies',
      service_id: 'autoapply',
      kind: 'meter',
      unit: 'apply',
      reset_period: 'billing_cycle',
      rollover: true,
      display_name: 'Job Applies',
      description: '',
      active: true,
    },
    {
      key: 'resume_exports',
      service_id: 'resumes',
      kind: 'meter',
      unit: 'export',
      reset_period: 'month',
      rollover: false,
      display_name: 'Resume Exports',
      description: '',
      active: true,
    },
  ],
  plans: [],
  offers: [
    {
      id: 'pack_applies_50',
      kind: 'pack_one_time',
      title: '50 Apply Credits',
      description: 'Assisted job applications',
      price_cents: 500,
      max_quantity: 10,
      sort_order: 1,
      grant_key: 'job_applies',
      visible: true,
      active: true,
    },
  ],
};

const ME: BillingMe = {
  profile_id: 'u1',
  plan_id: 'pro',
  effective_plan_id: 'pro',
  subscription_status: 'none',
  flags: {},
  limits: {
    ai_requests: -1,
    job_applies: -1,
    resume_exports: -1,
  },
  balances: {
    ai_requests: -1,
    job_applies: -1,
    resume_exports: -1,
  },
  content: {},
  addons: [],
};

describe('BillingUsagePage product filters', () => {
  beforeEach(() => {
    resetEntitlementsCachesForTests();
    pending.me.length = 0;
    pending.catalog.length = 0;
    pending.fetchBillingPurchases.mockReset().mockResolvedValue([]);
    pending.removeBillingAddon.mockClear();
  });

  afterEach(() => cleanup());

  it('defaults to job apply packs and every meter', async () => {
    render(
      <EntitlementsProvider
        profile={{ id: 'u1', plan_id: 'pro', subscription_status: 'none' }}
        isAnonymous={false}
      >
        <BillingUsagePage />
      </EntitlementsProvider>,
    );

    pending.me[0]?.(ME);
    pending.catalog[0]?.(CATALOG);
    // ensureCatalog from the page may queue a second catalog resolve
    pending.catalog[1]?.(CATALOG);

    expect(await screen.findByText('Job Applies')).toBeTruthy();
    expect(screen.getByText('Resume Exports')).toBeTruthy();
    expect(screen.getByText('AI Requests')).toBeTruthy();
    expect(screen.getByText('Buy more applies')).toBeTruthy();
    expect(screen.getByText('50 Apply Credits')).toBeTruthy();
  });

  it('shows the fallback plan while billing has not loaded', async () => {
    render(
      <EntitlementsProvider
        profile={{ id: 'u1', plan_id: 'pro', subscription_status: 'active' }}
        isAnonymous={false}
      >
        <BillingUsagePage
          fallbackPlan={{ planId: 'pro', status: 'active', periodEnd: '2099-06-01T00:00:00.000Z' }}
        />
      </EntitlementsProvider>,
    );

    expect(await screen.findByText(/Current plan/)).toBeTruthy();
    expect(screen.getByText('pro')).toBeTruthy();
    expect(screen.getByText(/Status: active/)).toBeTruthy();
    expect(screen.queryByText(/Loading your plan/)).toBeNull();
  });

  it('shows the fallback plan when billing could not be read', async () => {
    render(
      <EntitlementsProvider
        profile={{ id: 'u1', plan_id: 'pro', subscription_status: 'active' }}
        isAnonymous={false}
      >
        <BillingUsagePage
          fallbackPlan={{ planId: 'pro', status: 'active', periodEnd: '2099-06-01T00:00:00.000Z' }}
        />
      </EntitlementsProvider>,
    );

    pending.me[0]?.(null);
    pending.catalog[0]?.(CATALOG);
    pending.catalog[1]?.(CATALOG);

    expect(await screen.findByText(/Current plan/)).toBeTruthy();
    expect(screen.getByText('pro')).toBeTruthy();
    expect(screen.getByText(/Status: active/)).toBeTruthy();
    expect(screen.queryByText(/Status: none/)).toBeNull();
  });

  it('replaces purchase history when the billing account changes', async () => {
    pending.fetchBillingPurchases
      .mockResolvedValueOnce([{ id: 'purchase-a', offer_id: 'offer-a', status: 'completed' }])
      .mockResolvedValueOnce([{ id: 'purchase-b', offer_id: 'offer-b', status: 'completed' }]);
    const view = render(
      <EntitlementsProvider profile={{ id: 'u1' }} isAnonymous={false}>
        <BillingUsagePage />
      </EntitlementsProvider>,
    );
    expect(await screen.findByText('offer-a')).toBeTruthy();

    view.rerender(
      <EntitlementsProvider profile={{ id: 'u2' }} isAnonymous={false}>
        <BillingUsagePage />
      </EntitlementsProvider>,
    );
    expect(screen.queryByText('offer-a')).toBeNull();
    expect(await screen.findByText('offer-b')).toBeTruthy();
    expect(pending.fetchBillingPurchases).toHaveBeenCalledTimes(2);
  });

  it('drops the usage ledger when the next account has none to show', async () => {
    pending.fetchBillingUsage.mockReset().mockResolvedValueOnce({
      meters: {},
      ledger: [{ id: 'l1', reason: 'u1-ledger-row', delta: -1, created_at: '2026-01-01T00:00:00Z' }],
    } as never);
    pending.fetchBillingUsage.mockResolvedValue(null);
    const loaded = async (profileId: string) => {
      await act(async () => {
        for (const resolve of pending.me.splice(0)) resolve({ ...ME, profile_id: profileId });
        for (const resolve of pending.catalog.splice(0)) resolve(CATALOG);
      });
    };
    const view = render(
      <EntitlementsProvider profile={{ id: 'u1' }} isAnonymous={false}>
        <BillingUsagePage />
      </EntitlementsProvider>,
    );
    await loaded('u1');
    expect(await screen.findByText('u1-ledger-row')).toBeTruthy();

    view.rerender(
      <EntitlementsProvider profile={{ id: 'u2' }} isAnonymous={false}>
        <BillingUsagePage />
      </EntitlementsProvider>,
    );
    await loaded('u2');
    await waitFor(() => expect(pending.fetchBillingUsage).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(screen.queryByText('u1-ledger-row')).toBeNull();
  });

  it('ignores an earlier account purchase response after a switch', async () => {
    let finishFirst!: (rows: Array<Record<string, unknown>>) => void;
    pending.fetchBillingPurchases
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishFirst = resolve;
          }),
      )
      .mockResolvedValueOnce([{ id: 'purchase-b', offer_id: 'offer-b', status: 'completed' }]);
    const view = render(
      <EntitlementsProvider profile={{ id: 'u1' }} isAnonymous={false}>
        <BillingUsagePage />
      </EntitlementsProvider>,
    );
    expect(pending.fetchBillingPurchases).toHaveBeenCalledTimes(1);

    view.rerender(
      <EntitlementsProvider profile={{ id: 'u2' }} isAnonymous={false}>
        <BillingUsagePage />
      </EntitlementsProvider>,
    );
    expect(await screen.findByText('offer-b')).toBeTruthy();
    await act(async () => finishFirst([{ id: 'purchase-a', offer_id: 'offer-a' }]));
    expect(screen.queryByText('offer-a')).toBeNull();
    expect(screen.getByText('offer-b')).toBeTruthy();
  });

  it('hides add-on removal when billing could not be read', async () => {
    window.confirm = vi.fn(() => true);
    function Reload() {
      const { refresh } = useEntitlementsContext();
      return (
        <button type="button" onClick={() => void refresh()}>
          Reload billing
        </button>
      );
    }
    render(
      <EntitlementsProvider
        profile={{ id: 'u1', plan_id: 'pro', subscription_status: 'active' }}
        isAnonymous={false}
      >
        <BillingUsagePage />
        <Reload />
      </EntitlementsProvider>,
    );

    pending.me[0]?.({
      ...ME,
      addons: [
        {
          id: 'addon-1',
          profile_id: 'u1',
          offer_id: 'extra-seats',
          quantity: 1,
          status: 'active',
        },
      ],
    });
    pending.catalog[0]?.(CATALOG);
    pending.catalog[1]?.(CATALOG);

    expect(await screen.findByRole('button', { name: 'Remove' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reload billing' }));
    await waitFor(() => expect(pending.me).toHaveLength(2));
    pending.me[1]?.(null);
    pending.catalog[pending.catalog.length - 1]?.(CATALOG);

    expect(await screen.findByText(/load your billing details/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(pending.removeBillingAddon).not.toHaveBeenCalled();
  });

  it.each([
    ['failed', { ok: false, error: 'Old account failure' }],
    ['successful', { ok: true }],
  ])('does not carry a pending %s add-on removal into another account', async (_name, result) => {
    window.confirm = vi.fn(() => true);
    let finishRemoval!: (result: { ok: boolean; error?: string }) => void;
    pending.removeBillingAddon.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishRemoval = resolve;
        }),
    );
    const accountMe = {
      ...ME,
      addons: [
        { id: 'addon-1', profile_id: 'u1', offer_id: 'extra-seats', quantity: 1, status: 'active' },
      ],
    };
    const view = render(
      <EntitlementsProvider profile={{ id: 'u1' }} isAnonymous={false}>
        <BillingUsagePage />
      </EntitlementsProvider>,
    );
    await act(async () => {
      pending.me[0]?.(accountMe);
      pending.catalog[0]?.(CATALOG);
    });
    const firstRemove = await screen.findByRole('button', { name: 'Remove' });
    fireEvent.click(firstRemove);
    expect((firstRemove as HTMLButtonElement).disabled).toBe(true);

    view.rerender(
      <EntitlementsProvider profile={{ id: 'u2' }} isAnonymous={false}>
        <BillingUsagePage />
      </EntitlementsProvider>,
    );
    await waitFor(() => expect(pending.me).toHaveLength(2));
    await act(async () => {
      pending.me[1]?.({
        ...accountMe,
        profile_id: 'u2',
        addons: [{ ...accountMe.addons[0]!, profile_id: 'u2' }],
      });
      pending.catalog[pending.catalog.length - 1]?.(CATALOG);
    });
    const nextRemove = await screen.findByRole('button', { name: 'Remove' });
    expect((nextRemove as HTMLButtonElement).disabled).toBe(false);

    await act(async () => finishRemoval(result));
    expect(screen.queryByText('Old account failure')).toBeNull();
    expect((nextRemove as HTMLButtonElement).disabled).toBe(false);
    expect(pending.me).toHaveLength(2);
  });

  it('hides job meters and apply packs when a host filters for Learn', async () => {
    render(
      <EntitlementsProvider
        profile={{ id: 'u1', plan_id: 'pro', subscription_status: 'none' }}
        isAnonymous={false}
      >
        <BillingUsagePage
          includeMeter={(key) => key === 'ai_requests'}
          includePackOffer={() => false}
          packsSectionTitle="Add-ons & packs"
        />
      </EntitlementsProvider>,
    );

    pending.me[0]?.(ME);
    pending.catalog[0]?.(CATALOG);
    pending.catalog[1]?.(CATALOG);

    expect(await screen.findByText('AI Requests')).toBeTruthy();
    expect(screen.queryByText('Job Applies')).toBeNull();
    expect(screen.queryByText('Resume Exports')).toBeNull();
    expect(screen.queryByText('Buy more applies')).toBeNull();
    expect(screen.queryByText('Add-ons & packs')).toBeNull();
    expect(screen.queryByText('50 Apply Credits')).toBeNull();
  });
});
