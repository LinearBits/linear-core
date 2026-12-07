/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PricingGrid } from './PricingGrid';
import type { BillingPlan } from './types';

const startPlanCheckout = vi.hoisted(() => vi.fn(async () => true));

vi.mock('./api', () => ({
  fetchBillingCatalog: async () => ({
    enabled: true,
    pricing_context: {
      price_book: 'access',
      country_code: 'IN',
      base_currency: 'usd',
      adaptive_pricing: true,
    },
    plans: [
      {
        id: 'free',
        name: 'Free',
        price_cents: 0,
        price_book: 'standard',
        interval: 'month',
        description: 'Free tier',
        features: ['learn'],
        visible: true,
        active: true,
      },
      {
        id: 'pro',
        name: 'Pro',
        price_cents: 600,
        price_book: 'access',
        interval: 'month',
        description: 'Everything unlocked — full problem library, problem scenes.',
        features: ['premium_content', 'problem_scenes'],
        highlight: true,
        visible: true,
        active: true,
      },
      {
        id: 'pro',
        name: 'Pro',
        price_cents: 200,
        price_book: 'access',
        interval: 'week',
        description: 'Everything unlocked — full problem library, problem scenes.',
        features: ['premium_content', 'problem_scenes'],
        highlight: true,
        visible: true,
        active: true,
      },
      {
        id: 'pro',
        name: 'Pro',
        price_cents: 3000,
        price_book: 'access',
        interval: 'year',
        description: 'Everything unlocked — full problem library, problem scenes.',
        features: ['premium_content', 'problem_scenes'],
        highlight: true,
        visible: true,
        active: true,
      },
    ] satisfies BillingPlan[],
  }),
}));

vi.mock('./hooks', () => ({
  useUpgrade: () => ({
    startPlanCheckout,
    billingEnabled: true,
  }),
}));

describe('PricingGrid', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    startPlanCheckout.mockClear();
  });

  it('renders monthly cards and a yearly Pro option that checks out with year interval', async () => {
    render(<PricingGrid />);

    const grid = await screen.findByTestId('pricing-grid');
    expect(await within(grid).findByText('Pro')).toBeTruthy();
    expect(within(grid).getByText('$6/mo')).toBeTruthy();
    // One card per plan: the weekly row is a checkout variant, not a third card.
    expect(within(grid).getAllByTestId('pricing-grid-card')).toHaveLength(2);
    const year = within(grid).getByTestId('pricing-grid-year-option');
    // The catalog's yearly price, not monthly x 12 x a hardcoded discount.
    expect(year.textContent).toContain('$30/yr');

    fireEvent.click(within(grid).getByRole('button', { name: 'Select' }));
    expect(startPlanCheckout).toHaveBeenCalledWith('pro', 'month', 'access');

    fireEvent.click(year);
    expect(startPlanCheckout).toHaveBeenCalledWith('pro', 'year', 'access');
  });

  it('still shows the yearly option when onSelectPlan overrides checkout', async () => {
    const onSelectPlan = vi.fn();
    render(<PricingGrid onSelectPlan={onSelectPlan} />);

    const grid = await screen.findByTestId('pricing-grid');
    fireEvent.click(within(grid).getByTestId('pricing-grid-year-option'));
    expect(onSelectPlan).toHaveBeenCalledWith('pro', 'year', 'access');
  });
});
