import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { fetchBillingCatalog } from './api';
import { planDisplayName } from './helpers';
import { useUpgrade } from './hooks';
import { isBillingPriceBook, type BillingPlan, type BillingPriceBook, type PlanId } from './types';

const cardStyle: CSSProperties = {
  border: '1px solid rgba(148,163,184,0.35)',
  borderRadius: 12,
  padding: 16,
  background: 'rgba(15,23,42,0.04)',
};

const CYCLE_SUFFIX: Record<string, string> = { week: 'wk', month: 'mo', year: 'yr' };

function formatPrice(cents: number, interval = 'month'): string {
  if (cents <= 0) return 'Free';
  const amount = `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
  return `${amount}/${CYCLE_SUFFIX[interval] ?? 'mo'}`;
}

// Canonical cycle type lives in ./types (weekly is sold too). Imported for local
// use and re-exported so existing importers of this module keep resolving it.
import type { BillingInterval } from './types';

export type { BillingInterval };

export type PricingGridProps = {
  /** Highlight a plan (e.g. min plan for a feature). */
  highlightPlanId?: PlanId;
  /** Filter to visible/active plans only. */
  visibleOnly?: boolean;
  /**
   * Called when user selects a paid plan; defaults to Stripe checkout.
   * Interval defaults to month when omitted (monthly card CTA).
   */
  onSelectPlan?: (
    planId: PlanId,
    interval?: BillingInterval,
    expectedPriceBook?: BillingPriceBook,
  ) => void;
  /** Optional wrapper for each card (app-specific styling). */
  renderCard?: (plan: BillingPlan, card: ReactNode) => ReactNode;
  className?: string;
  style?: CSSProperties;
};

export function PricingGrid({
  highlightPlanId,
  visibleOnly = true,
  onSelectPlan,
  renderCard,
  className,
  style,
}: PricingGridProps) {
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [enabled, setEnabled] = useState(false);
  const [priceBook, setPriceBook] = useState<BillingPriceBook>('standard');
  const { startPlanCheckout, billingEnabled } = useUpgrade();

  useEffect(() => {
    const controller = new AbortController();
    void fetchBillingCatalog(controller.signal).then((cat) => {
      if (!cat || controller.signal.aborted) return;
      setEnabled(!!cat.enabled);
      setPriceBook(
        isBillingPriceBook(cat.pricing_context?.price_book)
          ? cat.pricing_context.price_book
          : 'standard',
      );
      setPlans(cat.plans ?? []);
    });
    return () => controller.abort();
  }, []);

  const visible = plans.filter((p) => {
    // Non-month rows are checkout variants of the month card, not extra cards.
    // Weekly is sold too, so this cannot test for 'year' alone.
    if ((p.interval || 'month') !== 'month') return false;
    const rowPriceBook = isBillingPriceBook(p.price_book) ? p.price_book : 'standard';
    if (p.id === 'pro' ? rowPriceBook !== priceBook : rowPriceBook !== 'standard') return false;
    // Learn public pricing is Free + Pro; Starter remains in the catalog for Job / legacy.
    if (p.id === 'starter') return false;
    if (p.id === 'free') return true;
    if (!visibleOnly) return true;
    return p.visible !== false && p.active !== false;
  });

  const yearlyFor = (planId: PlanId): BillingPlan | undefined =>
    plans.find((p) => {
      if (p.id !== planId || p.interval !== 'year') return false;
      const rowPriceBook = isBillingPriceBook(p.price_book) ? p.price_book : 'standard';
      return planId === 'pro' ? rowPriceBook === priceBook : rowPriceBook === 'standard';
    });

  /**
   * The yearly price the catalog sells — never a discount computed here. This
   * used to render monthly × 12 × 50%, which was right only while yearly
   * happened to be half of monthly; after the $19/$79 repricing it would have
   * advertised $114/yr against a $79 charge.
   */
  const yearlyDisplayCents = (year: BillingPlan): number => year.price_cents ?? 0;

  const checkout =
    onSelectPlan ??
    ((
      planId: PlanId,
      interval: BillingInterval = 'month',
      expectedPriceBook: BillingPriceBook = planId === 'pro' ? priceBook : 'standard',
    ) => void startPlanCheckout(planId, interval, expectedPriceBook));

  return (
    <div
      className={className}
      style={{
        display: 'grid',
        gap: 12,
        gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))',
        ...style,
      }}
      data-testid="pricing-grid"
    >
      {visible.map((plan) => {
        const highlighted = plan.id === highlightPlanId || plan.highlight;
        const yearly = plan.id !== 'free' ? yearlyFor(plan.id) : undefined;
        const card = (
          <div
            style={{
              ...cardStyle,
              outline: highlighted ? '2px solid #38bdf8' : undefined,
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
            }}
            data-testid="pricing-grid-card"
          >
            <div style={{ fontWeight: 600 }}>{plan.name}</div>
            <div style={{ fontSize: 22, margin: '8px 0' }}>
              {formatPrice(plan.price_cents ?? 0, plan.interval)}
            </div>
            <p style={{ fontSize: 13, opacity: 0.8, flex: 1, minHeight: 40 }}>{plan.description}</p>
            {plan.id !== 'free' ? (
              <>
                <button
                  type="button"
                  disabled={!billingEnabled && !enabled}
                  onClick={() =>
                    checkout(plan.id, 'month', plan.id === 'pro' ? priceBook : 'standard')
                  }
                >
                  {plan.id === highlightPlanId ? `Upgrade to ${plan.name}` : 'Select'}
                </button>
                {yearly ? (
                  <button
                    type="button"
                    disabled={!billingEnabled && !enabled}
                    onClick={() =>
                      checkout(plan.id, 'year', plan.id === 'pro' ? priceBook : 'standard')
                    }
                    data-testid="pricing-grid-year-option"
                    style={{
                      marginTop: 6,
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      fontSize: 12,
                      opacity: 0.75,
                      cursor: 'pointer',
                      textDecoration: 'underline',
                    }}
                  >
                    or {formatPrice(yearlyDisplayCents(yearly), 'year')}
                  </button>
                ) : null}
              </>
            ) : (
              <span style={{ fontSize: 13, opacity: 0.7 }}>Included by default</span>
            )}
          </div>
        );
        return (
          <Fragment key={`${plan.id}:${plan.interval || 'month'}`}>
            {renderCard ? renderCard(plan, card) : card}
          </Fragment>
        );
      })}
    </div>
  );
}

export { planDisplayName };
