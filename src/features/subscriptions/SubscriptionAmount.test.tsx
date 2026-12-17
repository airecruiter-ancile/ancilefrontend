import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { Subscription } from '@/types/domain';

import { SubscriptionAmount } from './SubscriptionAmount';

// 2026-12-17: a client billed in Stripe at its own price (e.g. migrated from
// ATS) shows Stripe's amount, labelled as such — not the package price.

const subscription = (breakdown: Subscription['amountBreakdown']): Subscription =>
  ({ amount: 30, billingCycle: 'monthly', amountBreakdown: breakdown }) as Subscription;

// The breakdown is the tooltip's content — rendered inline here (Radix
// tooltips don't open reliably in jsdom).
vi.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

const renderAmount = (s: Subscription) => render(<SubscriptionAmount subscription={s} />);

describe('SubscriptionAmount', () => {
  it("shows Stripe's own price and says so", () => {
    renderAmount(
      subscription({
        packagePrice: 514,
        cardFee: 0,
        recurringTotal: 514,
        cardFeePercent: null,
        setupFee: 0,
        firstPaymentTotal: 514,
        stripePrice: true,
      }),
    );

    expect(screen.getAllByText('$514.00')).not.toHaveLength(0);
    expect(
      screen.getByText("Billed in Stripe at this client's own price, not the package price."),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Stripe price')).not.toHaveLength(0);
    expect(screen.queryByText('Not card-billed — no card processing fee.')).toBeNull();
  });

  it('keeps the package breakdown otherwise', () => {
    renderAmount(
      subscription({
        packagePrice: 30,
        cardFee: 0.9,
        recurringTotal: 30.9,
        cardFeePercent: 3,
        setupFee: 0,
        firstPaymentTotal: 30.9,
        stripePrice: false,
      }),
    );

    expect(screen.getAllByText('Package price')).not.toHaveLength(0);
    expect(screen.queryByText('Stripe price')).toBeNull();
  });
});
