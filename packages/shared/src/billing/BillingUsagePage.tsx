import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as billingApi from './api';
import {
  fetchBillingPurchases,
  removeBillingAddon,
  type BillingUsageResponse,
} from './api';
import { planDisplayName, planPayloadUnread, safeExternalBillingUrl } from './helpers';
import { AddonPurchase, QuotaBar } from './components';
import { useEntitlementsContext } from './EntitlementsProvider';
import { useUpgrade } from './hooks';
import type { BillingOffer, EntitlementDef } from './types';
import { quotedCsvCell as escapeCsvCell } from '../csv';

function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const csv = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const moneyFormatters = new Map<string, Intl.NumberFormat>();

function formatMoney(cents: number, currency = 'usd'): string {
  const code = currency.toUpperCase();
  const amount = Number.isFinite(cents) ? cents / 100 : 0;
  let fmt = moneyFormatters.get(code);
  if (!fmt) {
    try {
      fmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: code });
    } catch {
      // A malformed currency code throws RangeError, which took the whole
      // billing page down over one odd purchase row.
      return `${amount.toFixed(2)} ${code}`;
    }
    moneyFormatters.set(code, fmt);
  }
  return fmt.format(amount);
}

const sectionStyle = {
  border: '1px solid rgba(148,163,184,0.35)',
  borderRadius: 12,
  padding: 16,
  // Neutral slate tint reads on both light and dark surfaces (a near-black tint
  // was invisible in dark mode).
  background: 'rgba(148,163,184,0.12)',
};

/** Default pack shelf for the Jobs product (apply credits / apply add-ons). */
function isDefaultJobPackOffer(offer: BillingOffer): boolean {
  return (
    (offer.kind === 'addon_recurring' || offer.kind === 'pack_one_time') &&
    (offer.grant_key === 'job_applies' ||
      offer.id.includes('applies') ||
      offer.id.startsWith('pack_'))
  );
}

export type BillingUsagePageProps = {
  onBack?: () => void;
  /** Hide the built-in heading when a host (e.g. the profile shell) already shows one. */
  hideHeading?: boolean;
  /**
   * Product surfaces share one catalog. Hosts (Learn vs Job) pass a predicate
   * so only their meters appear. Default: show every limit key.
   */
  includeMeter?: (key: string, def?: EntitlementDef) => boolean;
  /**
   * Packs / recurring add-ons listed for purchase. Default: job-apply packs
   * (Jobs usage page). Learn passes a non-job filter instead.
   */
  includePackOffer?: (offer: BillingOffer) => boolean;
  /**
   * Already-subscribed add-ons to list. Default: show all. Learn hides
   * job/resume add-ons that may still appear on a shared account.
   */
  includeAddonOffer?: (offer: BillingOffer) => boolean;
  /** Heading above purchasable packs. Default matches the Jobs shelf. */
  packsSectionTitle?: string;
  /** Product surface for scoped usage & ledger queries ('learn' or 'jobs'). */
  surface?: 'learn' | 'jobs';
  /** Optional analytics callback for pack/add-on checkout & purchase steps. */
  onOfferCheckoutEvent?: (
    offer: BillingOffer,
    quantity: number,
    stage: 'begin_checkout' | 'purchase',
  ) => void;
  /**
   * Plan to show when `/api/billing/me` failed. The context plan fail-closes
   * to Free so access stays shut; this page would otherwise tell a subscriber
   * they are on Free.
   */
  fallbackPlan?: {
    planId: string;
    status?: string | null;
    periodEnd?: string | null;
  };
};

/** Signed-in billing dashboard: plan, meters, add-ons, purchases, credit packs. */
export function BillingUsagePage({
  onBack,
  hideHeading = false,
  includeMeter,
  includePackOffer = isDefaultJobPackOffer,
  includeAddonOffer,
  packsSectionTitle = 'Buy more applies',
  surface,
  onOfferCheckoutEvent,
  fallbackPlan,
}: BillingUsagePageProps) {
  const ctx = useEntitlementsContext();
  const accountKey = ctx.accountKey;
  const { openPortal, billingEnabled } = useUpgrade();
  const audienceRef = useRef({ key: accountKey });
  if (audienceRef.current.key !== accountKey) audienceRef.current = { key: accountKey };
  const audience = audienceRef.current;
  const purchaseRequestRef = useRef(0);
  const [purchaseHistory, setPurchaseHistory] = useState<{
    accountKey: string;
    rows: Array<Record<string, unknown>>;
    loading: boolean;
    error: boolean;
  }>(() => ({ accountKey, rows: [], loading: true, error: false }));
  const purchases = useMemo(
    () => (purchaseHistory.accountKey === accountKey ? purchaseHistory.rows : []),
    [purchaseHistory.accountKey, purchaseHistory.rows, accountKey],
  );
  const loadingPurchases = purchaseHistory.accountKey !== accountKey || purchaseHistory.loading;
  const purchasesError = purchaseHistory.accountKey === accountKey && purchaseHistory.error;
  const [portalBusyFor, setPortalBusyFor] = useState<typeof audience | null>(null);
  const [removingAddonFor, setRemovingAddonFor] = useState<typeof audience | null>(null);
  const [actionError, setActionError] = useState<{
    audience: typeof audience;
    message: string;
  } | null>(null);
  const [selectedLedgerMeter, setSelectedLedgerMeter] = useState<string>(
    surface === 'learn' ? 'sandbox_runs' : 'job_applies',
  );
  // Keyed like purchase history: a failed fetch for another account or meter
  // used to leave the previous ledger (and its CSV export) under the new label.
  const usageKey = `${accountKey}\n${selectedLedgerMeter}\n${surface ?? ''}`;
  const [usage, setUsage] = useState<{ key: string; data: BillingUsageResponse | null }>({
    key: '',
    data: null,
  });
  const usageData = usage.key === usageKey ? usage.data : null;
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [purchaseFilter, setPurchaseFilter] = useState<'all' | 'paid' | 'refunded'>('all');
  const portalBusy = portalBusyFor === audience;
  const removingCurrent = removingAddonFor === audience;
  const error = actionError?.audience === audience ? actionError.message : null;

  const { ensureCatalog, refresh, me, fullCatalog, meError, loading } = ctx;
  // The first paint has no payload and fail-closes to Free. A host that already
  // knows the account plan passes it so this page does not rename a subscriber.
  const holdPlan = Boolean((meError || planPayloadUnread(ctx)) && fallbackPlan);
  const subscriptionStatus =
    holdPlan && fallbackPlan?.status
      ? fallbackPlan.status
      : ctx.subscriptionStatus || me?.subscription_status || 'none';
  const shownPlanId = holdPlan && fallbackPlan ? fallbackPlan.planId : ctx.effectivePlanId;
  const shownPeriodEnd = me?.current_period_end ?? (holdPlan ? fallbackPlan?.periodEnd : undefined);
  // A trial subscriber has not renewed anything yet — "Renews <date>" would
  // mislabel the day their card is first charged.
  const onTrial = subscriptionStatus === 'trialing';

  // Depend on stable callbacks only — `ctx` is a new object whenever `loading`
  // flips inside refresh(), which would otherwise storm the billing catalog.
  useEffect(() => {
    ensureCatalog();
    void refresh();
  }, [ensureCatalog, refresh]);

  const loadPurchases = useCallback(() => {
    const request = ++purchaseRequestRef.current;
    setPurchaseHistory({ accountKey, rows: [], loading: true, error: false });
    return fetchBillingPurchases()
      .then((rows) => {
        if (purchaseRequestRef.current === request) {
          setPurchaseHistory({ accountKey, rows, loading: false, error: false });
        }
      })
      .catch(() => {
        if (purchaseRequestRef.current === request) {
          setPurchaseHistory({ accountKey, rows: [], loading: false, error: true });
        }
      });
  }, [accountKey]);

  useEffect(() => {
    void loadPurchases();
    return () => {
      purchaseRequestRef.current += 1;
    };
  }, [loadPurchases]);

  useEffect(() => {
    let loadUsage: typeof billingApi.fetchBillingUsage | undefined;
    try {
      loadUsage = Object.prototype.hasOwnProperty.call(billingApi, 'fetchBillingUsage')
        ? billingApi.fetchBillingUsage
        : undefined;
    } catch {
      loadUsage = undefined;
    }
    if (typeof loadUsage !== 'function') return undefined;
    let alive = true;
    setLoadingLedger(true);
    void loadUsage(selectedLedgerMeter, surface)
      .then((res) => {
        if (alive && res) setUsage({ key: usageKey, data: res });
      })
      .finally(() => {
        if (alive) setLoadingLedger(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedLedgerMeter, surface, accountKey, usageKey]);

  const entitlementsByKey = useMemo(() => {
    const map = new Map<string, EntitlementDef>();
    for (const e of fullCatalog?.entitlements ?? []) map.set(e.key, e);
    return map;
  }, [fullCatalog?.entitlements]);

  const meterKeys = useMemo(() => {
    const keys = Object.keys(me?.limits ?? {});
    if (!includeMeter) return keys;
    return keys.filter((key) => includeMeter(key, entitlementsByKey.get(key)));
  }, [me?.limits, includeMeter, entitlementsByKey]);

  const offersById = useMemo(() => {
    const map = new Map<string, BillingOffer>();
    for (const o of fullCatalog?.offers ?? []) map.set(o.id, o);
    return map;
  }, [fullCatalog?.offers]);

  const packOffers = useMemo(
    () =>
      (fullCatalog?.offers ?? []).filter(
        (o) => o.visible !== false && o.active !== false && includePackOffer(o),
      ),
    [fullCatalog?.offers, includePackOffer],
  );

  const visibleAddons = useMemo(() => {
    const addons = me?.addons ?? [];
    if (!includeAddonOffer) return addons;
    return addons.filter((addon) => {
      const offer = offersById.get(addon.offer_id);
      // Unknown catalog rows stay visible so a stale offer id is still removable.
      if (!offer) return true;
      return includeAddonOffer(offer);
    });
  }, [me?.addons, offersById, includeAddonOffer]);

  const handlePortal = useCallback(async () => {
    setActionError(null);
    setPortalBusyFor(audience);
    const ok = await openPortal();
    if (audienceRef.current !== audience) return;
    setPortalBusyFor(null);
    if (!ok) setActionError({ audience, message: 'Could not open the Stripe billing portal.' });
  }, [audience, openPortal]);

  const handleRemoveAddon = useCallback(
    async (offerId: string) => {
      if (!window.confirm('Remove this add-on from your subscription?')) return;
      if (meError) {
        setActionError({
          audience,
          message: 'Billing could not be read just now. Nothing was changed.',
        });
        return;
      }
      setActionError(null);
      setRemovingAddonFor(audience);
      // The call resolves to a result object, which is always truthy: testing
      // the object itself reported every failed cancellation as a success.
      const res = await removeBillingAddon(offerId);
      if (audienceRef.current !== audience) return;
      setRemovingAddonFor(null);
      if (!res.ok) {
        setActionError({ audience, message: res.error || 'Could not remove add-on.' });
        return;
      }
      await refresh();
    },
    [audience, meError, refresh],
  );

  const ledgerRows = usageData?.ledger ?? [];
  const filteredPurchases = useMemo(() => {
    if (purchaseFilter === 'all') return purchases;
    return purchases.filter((row) => {
      const s = String(row.status ?? '').toLowerCase();
      return purchaseFilter === 'refunded' ? s.includes('refund') : !s.includes('refund');
    });
  }, [purchases, purchaseFilter]);

  return (
    <div data-surface="billing-usage" style={{ display: 'grid', gap: 20 }}>
      {!hideHeading || onBack ? (
        <div
          style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}
        >
          {!hideHeading ? (
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Billing &amp; usage</h2>
              <p style={{ margin: '4px 0 0', opacity: 0.75, fontSize: 14 }}>
                Plan, meters, add-ons, and purchase history.
              </p>
            </div>
          ) : (
            <div />
          )}
          {onBack ? (
            <button type="button" onClick={onBack}>
              Back to profile
            </button>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p role="alert" style={{ margin: 0, color: '#ef4444', fontWeight: 500 }}>
          {error}
        </p>
      ) : null}

      {meError ? (
        <div
          role="alert"
          style={{
            ...sectionStyle,
            borderColor: 'rgba(239,68,68,0.5)',
            background: 'rgba(239,68,68,0.08)',
          }}
        >
          <p style={{ margin: 0, fontWeight: 600 }}>Couldn’t load your billing details</p>
          <p style={{ margin: '4px 0 8px', fontSize: 13, opacity: 0.85 }}>
            Your plan and usage may be out of date. Please try again.
          </p>
          <button type="button" onClick={() => void refresh()}>
            Try again
          </button>
        </div>
      ) : null}

      <section style={sectionStyle}>
        {loading && !me && !meError && !holdPlan ? (
          <p style={{ margin: 0, opacity: 0.75 }}>Loading your plan…</p>
        ) : (
          <div
            style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}
          >
            <div>
              <p style={{ margin: 0, fontWeight: 600 }}>
                Current plan:{' '}
                <span style={{ color: '#38bdf8' }}>
                  {planDisplayName(shownPlanId, ctx.catalog)}
                </span>
              </p>
              <p style={{ margin: '4px 0 0', fontSize: 12, opacity: 0.75 }}>
                Status: {onTrial ? 'free trial' : subscriptionStatus}
                {shownPeriodEnd
                  ? ` · ${onTrial ? 'First charge' : 'Renews'} ${formatDate(shownPeriodEnd) ?? shownPeriodEnd}`
                  : null}
              </p>
            </div>
            {me?.portal_available ? (
              <button
                type="button"
                disabled={portalBusy || !billingEnabled}
                onClick={() => void handlePortal()}
              >
                {portalBusy ? 'Opening…' : 'Stripe portal'}
              </button>
            ) : null}
          </div>
        )}
      </section>

      {meterKeys.length ? (
        <section>
          <h3 style={{ fontSize: 12, textTransform: 'uppercase', opacity: 0.7 }}>Usage</h3>
          <div
            style={{
              display: 'grid',
              gap: 12,
              gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))',
            }}
          >
            {meterKeys.map((key) => {
              const def = fullCatalog?.entitlements.find((e) => e.key === key);
              return (
                <div key={key} style={sectionStyle}>
                  <QuotaBar meter={key} label={def?.display_name ?? key} />
                </div>
              );
            })}
          </div>

          <div data-testid="usage-ledger-explorer" style={{ ...sectionStyle, marginTop: 12 }}>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 10,
              }}
            >
              <strong style={{ fontSize: 13 }}>Usage ledger history</strong>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <select
                  aria-label="Select usage meter ledger"
                  value={selectedLedgerMeter}
                  onChange={(e) => setSelectedLedgerMeter(e.target.value)}
                  style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6 }}
                >
                  {meterKeys.map((key) => {
                    const def = fullCatalog?.entitlements.find((e) => e.key === key);
                    return (
                      <option key={key} value={key}>
                        Ledger: {def?.display_name ?? key}
                      </option>
                    );
                  })}
                </select>
                {ledgerRows.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsvFile(
                        `usage-ledger-${selectedLedgerMeter}.csv`,
                        ['Created At', 'Reason', 'Delta', 'Period Ref', 'Ref ID'],
                        ledgerRows.map((row) => [
                          row.created_at ?? row.createdAt ?? '',
                          row.reason ?? '',
                          row.delta ?? '',
                          row.period_ref ?? row.periodRef ?? '',
                          row.ref_id ?? row.refId ?? '',
                        ]),
                      )
                    }
                    style={{ fontSize: 12 }}
                  >
                    Export CSV
                  </button>
                ) : null}
              </div>
            </div>
            {loadingLedger ? (
              <p style={{ margin: 0, fontSize: 12, opacity: 0.75 }}>Loading meter ledger…</p>
            ) : ledgerRows.length === 0 ? (
              <p style={{ margin: 0, fontSize: 12, opacity: 0.75 }}>
                No ledger activity recorded yet for {selectedLedgerMeter}.
              </p>
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                {ledgerRows.slice(0, 15).map((row, i) => {
                  const delta = Number(row.delta ?? 0);
                  const created = String(row.created_at ?? row.createdAt ?? '');
                  return (
                    <li
                      key={String(row.id ?? i)}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 12,
                        borderBottom: '1px solid rgba(148,163,184,0.16)',
                        paddingBottom: 6,
                      }}
                    >
                      <span>
                        <strong>{String(row.reason ?? 'usage')}</strong>
                        {created ? ` · ${formatDate(created) ?? created}` : ''}
                      </span>
                      <span
                        style={{
                          fontFamily: 'monospace',
                          color: delta >= 0 ? '#22c55e' : '#94a3b8',
                        }}
                      >
                        {delta > 0 ? `+${delta}` : delta}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      ) : null}

      {usageData?.standing_limits ? (
        <section data-testid="usage-standing-limits">
          <h3 style={{ fontSize: 12, textTransform: 'uppercase', opacity: 0.7 }}>
            Plan capacities
          </h3>
          <div
            style={{
              ...sectionStyle,
              display: 'grid',
              gap: 12,
              gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))',
            }}
          >
            {Object.entries(usageData.standing_limits).map(([key, limit]) => (
              <div key={key}>
                <div style={{ fontSize: 12, opacity: 0.75 }}>
                  {entitlementsByKey.get(key)?.display_name ?? key.replace(/_/g, ' ')}
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>
                  {limit < 0 ? 'Unlimited' : limit}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {visibleAddons.length ? (
        <section>
          <h3 style={{ fontSize: 12, textTransform: 'uppercase', opacity: 0.7 }}>Add-ons</h3>
          <ul style={{ ...sectionStyle, listStyle: 'none', margin: 0, padding: 0 }}>
            {visibleAddons.map((addon) => {
              const offer = offersById.get(addon.offer_id);
              return (
                <li
                  key={addon.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '10px 0',
                    borderBottom: '1px solid rgba(148,163,184,0.2)',
                  }}
                >
                  <span>
                    {offer?.title ?? addon.offer_id} ×{addon.quantity}
                  </span>
                  <button
                    type="button"
                    disabled={removingCurrent}
                    onClick={() => void handleRemoveAddon(addon.offer_id)}
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {billingEnabled && packOffers.length ? (
        <section>
          <h3 style={{ fontSize: 12, textTransform: 'uppercase', opacity: 0.7 }}>
            {packsSectionTitle}
          </h3>
          <div
            style={{
              display: 'grid',
              gap: 12,
              gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))',
            }}
          >
            {packOffers.map((offer) => (
              <AddonPurchase
                key={offer.id}
                offer={offer}
                {...(onOfferCheckoutEvent ? { onCheckoutEvent: onOfferCheckoutEvent } : {})}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 8,
          }}
        >
          <h3 style={{ fontSize: 12, textTransform: 'uppercase', opacity: 0.7, margin: 0 }}>
            Purchase history
          </h3>
          {purchases.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              {(['all', 'paid', 'refunded'] as const).map((statusFilter) => (
                <button
                  key={statusFilter}
                  type="button"
                  aria-pressed={purchaseFilter === statusFilter}
                  onClick={() => setPurchaseFilter(statusFilter)}
                  style={{
                    fontSize: 11,
                    padding: '2px 8px',
                    borderRadius: 999,
                    fontWeight: purchaseFilter === statusFilter ? 700 : 400,
                  }}
                >
                  {statusFilter === 'all'
                    ? 'All'
                    : statusFilter === 'paid'
                      ? 'Paid'
                      : 'Refunded'}
                </button>
              ))}
              <button
                type="button"
                data-testid="export-purchases-csv"
                onClick={() =>
                  downloadCsvFile(
                    'linearbits-purchases.csv',
                    ['Date', 'Offer', 'Amount', 'Currency', 'Status', 'Receipt URL'],
                    filteredPurchases.map((row) => {
                      const offerId = String(row.offer_id ?? row.offerId ?? '');
                      const offer = offersById.get(offerId);
                      const cents = Number(row.amount_cents ?? row.amountCents ?? 0);
                      return [
                        row.created_at ?? row.createdAt ?? '',
                        offer?.title ?? (offerId || 'Purchase'),
                        (cents / 100).toFixed(2),
                        String(row.currency || row.currencyCode || 'usd').toUpperCase(),
                        row.status ?? '',
                        row.receipt_url ?? row.receiptUrl ?? row.hosted_invoice_url ?? '',
                      ];
                    }),
                  )
                }
                style={{ fontSize: 12 }}
              >
                Export CSV
              </button>
            </div>
          ) : null}
        </div>
        {loadingPurchases ? (
          <p style={{ opacity: 0.75 }}>Loading…</p>
        ) : purchasesError ? (
          <p role="alert" style={{ opacity: 0.85 }}>
            Couldn’t load purchase history.{' '}
            <button type="button" onClick={() => void loadPurchases()}>
              Try again
            </button>
          </p>
        ) : filteredPurchases.length === 0 ? (
          <p style={{ opacity: 0.75 }}>No purchases yet.</p>
        ) : (
          <ul style={{ ...sectionStyle, listStyle: 'none', margin: 0, padding: 0 }}>
            {filteredPurchases.map((row, i) => {
              const offerId = String(row.offer_id ?? row.offerId ?? '');
              const offer = offersById.get(offerId);
              const cents = Number(row.amount_cents ?? row.amountCents ?? 0);
              // `||` (not `??`) so an empty-string / falsy currency still falls
              // back — an unknown code would throw RangeError in Intl.NumberFormat.
              const currency = String(row.currency || row.currencyCode || 'usd');
              const created = String(row.created_at ?? row.createdAt ?? '');
              const receiptUrl = safeExternalBillingUrl(
                row.receipt_url ?? row.receiptUrl ?? row.hosted_invoice_url ?? '',
              );
              return (
                <li key={String(row.id ?? i)} style={{ padding: '8px 0' }}>
                  <div style={{ fontWeight: 600 }}>{offer?.title ?? (offerId || 'Purchase')}</div>
                  <div style={{ fontSize: 12, opacity: 0.75 }}>
                    {formatMoney(cents, currency)} · {String(row.status ?? 'unknown')}
                    {created ? ` · ${formatDate(created) ?? created}` : null}
                    {receiptUrl ? (
                      <>
                        {' · '}
                        <a href={receiptUrl} target="_blank" rel="noreferrer">
                          Receipt
                        </a>
                      </>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
