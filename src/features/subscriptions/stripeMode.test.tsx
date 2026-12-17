import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  subscriptionListParams,
  subscriptionStatsParams,
  toFrontendSubscription,
} from '@/features/subscriptions/api';

import { StripeModeBadge } from './StripeModeFilter';
import { stripeModeOptionLabel } from './stripeModeLabel';

// 2026-12-17: live and test / sandbox Stripe subscriptions are kept apart —
// the list shows the key's mode by default, a filter picks another, and a
// test-mode row is marked.

describe('Stripe mode — Subscriptions list', () => {
  it("sends no mode by default (the API uses the key's), and the one picked otherwise", () => {
    expect(subscriptionListParams({})).not.toHaveProperty('stripeMode');
    expect(subscriptionListParams({ stripeMode: 'test' })).toMatchObject({ stripeMode: 'test' });
    expect(subscriptionListParams({ stripeMode: 'all' })).toMatchObject({ stripeMode: 'all' });
  });

  it('the stat cards ask for the same mode', () => {
    expect(subscriptionStatsParams({})).not.toHaveProperty('stripeMode');
    expect(subscriptionStatsParams({ stripeMode: 'live', search: 'acme' })).toEqual({
      search: 'acme',
      stripeMode: 'live',
    });
  });

  it("each row keeps its mode; one from an older API has none", () => {
    const row = { stripeMode: 'test' } as Parameters<typeof toFrontendSubscription>[0];
    expect(toFrontendSubscription({ ...baseRow, ...row }).stripeMode).toBe('test');
    expect(toFrontendSubscription(baseRow).stripeMode).toBeNull();
  });

  it('marks the active mode in the filter', () => {
    expect(stripeModeOptionLabel('live', 'live')).toBe('Live Stripe (active)');
    expect(stripeModeOptionLabel('test', 'live')).toBe('Test Stripe');
    expect(stripeModeOptionLabel('all', 'live')).toBe('All Stripe modes');
  });

  it('a test-mode row gets a Test badge; live and not-on-Stripe rows none', () => {
    const { rerender, container } = render(<StripeModeBadge mode="test" />);
    expect(screen.getByText('Test')).toBeInTheDocument();

    rerender(<StripeModeBadge mode="live" />);
    expect(container).toBeEmptyDOMElement();

    rerender(<StripeModeBadge mode={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});

const baseRow = {
  id: 'sub-uuid',
  subscriptionId: 41,
  onboardingRequestId: 7,
  clientId: 'client-uuid',
  clientName: 'Acme',
  productOrPackage: 'ATS',
  planName: 'ATS Pro',
  packageCategoryName: 'Main',
  isMainPackage: true,
  amount: 30,
  billingCycle: 'MONTHLY_ONLY',
  status: 'ACTIVE',
  currentBillingDate: null,
  nextBillingDate: null,
  stripeSubscriptionId: null,
  pauseReason: null,
  cancellation: null,
  pendingCancellation: null,
  pendingPause: null,
  pendingPlanChange: null,
} as unknown as Parameters<typeof toFrontendSubscription>[0];
