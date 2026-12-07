import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { BillingOffer, EntitlementKey, FeatureKey, MeterSnapshot } from './types';
import { useEntitlementsContext, useOptionalEntitlements } from './EntitlementsProvider';
import { planPayloadUnread } from './helpers';
import { useUpgrade } from './hooks';

const cardStyle: CSSProperties = {
  border: '1px solid rgba(148,163,184,0.35)',
  borderRadius: 12,
  padding: 16,
  // Neutral slate tint reads on both light and dark surfaces.
  background: 'rgba(148,163,184,0.12)',
};

export function Paywall({
  entitlement,
  title = 'Upgrade to unlock',
  children,
}: {
  entitlement: EntitlementKey | FeatureKey;
  title?: string;
  children?: ReactNode;
}) {
  const { can, minPlan, planName } = useEntitlementsContext();
  const { startPlanCheckout, billingEnabled } = useUpgrade();
  const entitlements = useOptionalEntitlements();
  const planStillUnread = planPayloadUnread(entitlements);
  const billingUnreadable = entitlements?.meError === true;
  if (can(entitlement)) return <>{children}</>;
  const plan = minPlan(entitlement);
  const checkoutHeld = planStillUnread || billingUnreadable;
  return (
    <div style={cardStyle} data-testid="paywall">
      <strong>{title}</strong>
      <p style={{ margin: '8px 0 12px', opacity: 0.8 }}>
        Available on {planName(plan)}. Your current plan does not include this feature.
      </p>
      {billingEnabled ? (
        <button
          type="button"
          disabled={checkoutHeld}
          onClick={() => {
            if (checkoutHeld) return;
            void startPlanCheckout(plan);
          }}
        >
          Upgrade to {planName(plan)}
        </button>
      ) : null}
      {planStillUnread ? (
        <p>Checking your plan…</p>
      ) : billingUnreadable ? (
        <p>We could not confirm your plan just now. Nothing was charged.</p>
      ) : null}
    </div>
  );
}

export function QuotaBar({ meter, label }: { meter: MeterSnapshot | string; label?: string }) {
  const ctx = useEntitlementsContext();
  const snap = typeof meter === 'string' ? ctx.meter(meter) : meter;
  // Show consumption (snap.used = limit − balance, already computed), not the
  // remaining balance — a "Usage" meter must read as how much has been used.
  const pct = snap.unlimited
    ? 0
    : snap.limit <= 0
      ? 0
      : Math.min(100, Math.round((snap.used / snap.limit) * 100));
  return (
    <div style={{ minWidth: 140 }} data-testid="quota-bar">
      <div
        style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}
      >
        <span>{label ?? snap.key}</span>
        <span>
          {snap.unknown
            ? 'Usage unavailable'
            : snap.unlimited
              ? 'Unlimited'
              : `${snap.used} / ${snap.limit}`}
        </span>
      </div>
      <div style={{ height: 6, borderRadius: 999, background: 'rgba(148,163,184,0.25)' }}>
        <div
          style={{
            width: snap.unknown ? '0%' : `${pct}%`,
            height: '100%',
            borderRadius: 999,
            background: snap.exhausted ? '#f87171' : '#34d399',
          }}
        />
      </div>
    </div>
  );
}

export function AddonPurchase({
  offer,
  quantity = 1,
  onCheckoutEvent,
}: {
  offer: BillingOffer;
  quantity?: number;
  onCheckoutEvent?: (offer: BillingOffer, quantity: number, stage: 'begin_checkout' | 'purchase') => void;
}) {
  const { startOfferCheckout, addAddon } = useUpgrade();
  const entitlements = useOptionalEntitlements();
  const billingUnreadable = entitlements?.meError === true;
  const planStillUnread = planPayloadUnread(entitlements);
  const checkoutInFlightRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onBuy = async () => {
    if (checkoutInFlightRef.current) return;
    if (billingUnreadable || planStillUnread) return;
    checkoutInFlightRef.current = true;
    setError(null);
    setBusy(true);
    try {
      if (offer.kind === 'addon_recurring') {
        const ok = await addAddon(offer.id, quantity);
        if (!ok) setError('Could not update this add-on. Try again.');
        else onCheckoutEvent?.(offer, quantity, 'purchase');
        return;
      }
      onCheckoutEvent?.(offer, quantity, 'begin_checkout');
      const ok = await startOfferCheckout(offer.id, quantity);
      if (!ok) setError('Could not start checkout. Try again.');
    } finally {
      checkoutInFlightRef.current = false;
      setBusy(false);
    }
  };
  return (
    <div style={cardStyle} data-testid="addon-purchase">
      <div style={{ fontWeight: 600 }}>{offer.title}</div>
      <p style={{ fontSize: 13, opacity: 0.8 }}>{offer.description}</p>
      <div style={{ margin: '8px 0' }}>
        ${((offer.price_cents ?? 0) / 100).toFixed(2)}
        {offer.kind === 'addon_recurring' ? ' / mo' : ''}
      </div>
      <button
        type="button"
        disabled={busy || billingUnreadable || planStillUnread}
        onClick={() => void onBuy()}
      >
        {busy ? 'Starting…' : offer.kind === 'addon_recurring' ? 'Add to subscription' : 'Buy'}
      </button>
      {planStillUnread ? (
        <p>Checking your plan…</p>
      ) : billingUnreadable ? (
        <p>We could not confirm your plan just now. Nothing was charged.</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : null}
    </div>
  );
}
