import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Subscription } from '@/types/domain';

import { ChangePlanDialog } from './ChangePlanDialog';

// 2026-12-17, UAT: the upgrade / downgrade dialog showed nothing below the
// packages when the preview failed (or came back as the other kind) — no
// reason, and Save still enabled. Now it says why, and Save waits for a
// preview that matches.

const dispatch = vi.fn();
const updatePlan = vi.fn();
let stripeStatus: { stripeMode: 'live' | 'test'; packages: Record<string, boolean> } | undefined;
let previewState: {
  data?: unknown;
  isFetching?: boolean;
  isError?: boolean;
  error?: unknown;
} = {};

vi.mock('@/app/hooks', () => ({ useAppDispatch: () => dispatch }));
vi.mock('@/features/packageCategories/api', () => ({
  useGetPackageCategoriesDropdownQuery: () => ({
    data: [{ packageCategoryId: 7, name: 'Main' }],
  }),
}));
vi.mock('@/features/products/api', () => ({
  useGetPackagesStripeStatusQuery: () => ({ data: stripeStatus }),
  useGetPackagesDropdownQuery: () => ({
    data: [
      {
        id: 'plan-current',
        name: 'P&D Essential',
        packageCategoryId: 7,
        pricing: [{ priceType: 'MONTHLY', priceValue: 30 }],
      },
      {
        id: 'plan-pro',
        name: 'P&D Pro',
        packageCategoryId: 7,
        pricing: [{ priceType: 'MONTHLY', priceValue: 800 }],
      },
      {
        id: 'plan-max',
        name: 'P&D Max',
        packageCategoryId: 7,
        pricing: [{ priceType: 'MONTHLY', priceValue: 2000 }],
      },
    ],
  }),
}));
vi.mock('@/features/subscriptions/api', () => ({
  useGetUpdatePlanPreviewQuery: () => previewState,
  useUpdatePlanMutation: () => [updatePlan, { isLoading: false }],
}));

const subscription = (overrides: Partial<Subscription> = {}): Subscription =>
  ({
    id: 'sub-uuid',
    clientName: 'Parcel Brothers',
    planName: 'P&D Essential',
    packageCategoryName: 'Main',
    amount: 30,
    billingCycle: 'MONTHLY_ONLY',
    ...overrides,
  }) as Subscription;

const upgradePreview = {
  kind: 'upgrade',
  currentAmountCents: 3090,
  newAmountCents: 82400,
  prorationAmountCents: 40000,
  currency: 'usd',
  currentBaseCents: 3000,
  currentSurchargeCents: 90,
  newBaseCents: 80000,
  newSurchargeCents: 2400,
};

function pickPro() {
  fireEvent.click(screen.getByRole('button', { name: '$800/mo' }));
}

describe('ChangePlanDialog', () => {
  beforeEach(() => {
    stripeStatus = undefined;
    previewState = {};
    dispatch.mockReset();
    updatePlan.mockReset();
  });

  it('says why when the preview fails, and keeps Save disabled', () => {
    previewState = {
      isError: true,
      error: {
        status: 400,
        data: { message: 'This client has no saved default payment method on file anymore.' },
      },
    };
    render(<ChangePlanDialog subscription={subscription()} open onOpenChange={vi.fn()} intent="upgrade" />);
    pickPro();

    expect(
      screen.getByText('This client has no saved default payment method on file anymore.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('shows that the price change is being worked out', () => {
    previewState = { isFetching: true };
    render(<ChangePlanDialog subscription={subscription()} open onOpenChange={vi.fn()} intent="upgrade" />);
    pickPro();

    expect(screen.getByText('Working out the price change…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('a change the server prices as the other kind is explained, not hidden', () => {
    previewState = { data: { ...upgradePreview, kind: 'downgrade', effectiveAt: '2026-12-20' } };
    render(<ChangePlanDialog subscription={subscription()} open onOpenChange={vi.fn()} intent="upgrade" />);
    pickPro();

    expect(screen.getByText(/this is a downgrade/i)).toBeInTheDocument();
    expect(screen.getByText(/Use “Downgrade package” instead/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  // 2026-12-20, UAT: clicking the selected package again unselected it but
  // showed "Plan is required" — unselecting is a choice, not a mistake.
  it.each(['upgrade', 'downgrade'] as const)(
    '%s: clicking the selected package again unselects it, with no error',
    async (intent) => {
      // Pro ($800) is an upgrade from $30 and a downgrade from $3,000.
      const current = subscription({ amount: intent === 'upgrade' ? 30 : 3000 });
      render(<ChangePlanDialog subscription={current} open onOpenChange={vi.fn()} intent={intent} />);
      pickPro();
      pickPro();
      // Let the form's (async) validation settle before looking.
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });

      expect(screen.queryByText('Plan is required')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: '$800/mo' })).not.toHaveClass('border-primary');
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    },
  );

  it('a matching preview shows the billing and enables Save', () => {
    previewState = { data: upgradePreview };
    render(<ChangePlanDialog subscription={subscription()} open onOpenChange={vi.fn()} intent="upgrade" />);
    pickPro();

    expect(screen.getByText('Upgrade billing')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save & bill $400' })).toBeEnabled();
  });

  // 2026-12-17, UAT: packages whose Stripe product is only in the sandbox
  // account ("No such product" on the live key) aren't offered.
  it("a package Stripe can't bill (product only in the other account) isn't offered, and says so", () => {
    stripeStatus = { stripeMode: 'live', packages: { 'plan-pro': false, 'plan-max': true } };
    render(<ChangePlanDialog subscription={subscription()} open onOpenChange={vi.fn()} intent="upgrade" />);

    expect(screen.queryByRole('button', { name: '$800/mo' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '$2,000/mo' })).toBeInTheDocument();
    expect(
      screen.getByText('1 package not shown — not set up in the live Stripe account yet.'),
    ).toBeInTheDocument();
  });

  it('while that is still being checked, nothing is hidden', () => {
    render(<ChangePlanDialog subscription={subscription()} open onOpenChange={vi.fn()} intent="upgrade" />);

    expect(screen.getByRole('button', { name: '$800/mo' })).toBeInTheDocument();
    expect(screen.queryByText(/not shown/)).toBeNull();
  });

  it('a subscription billed in Stripe at its own price is compared against what Stripe bills', () => {
    render(
      <ChangePlanDialog
        subscription={subscription({
          amountBreakdown: {
            packagePrice: 1235,
            cardFee: 0,
            recurringTotal: 1235,
            cardFeePercent: null,
            setupFee: 0,
            firstPaymentTotal: 1235,
            stripePrice: true,
          },
        })}
        open
        onOpenChange={vi.fn()}
        intent="upgrade"
      />,
    );

    expect(screen.getByText('Current: $1,235 / MONTHLY_ONLY')).toBeInTheDocument();
    // $800 is below what the client pays now — not offered as an upgrade.
    expect(screen.queryByRole('button', { name: '$800/mo' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '$2,000/mo' })).toBeInTheDocument();
  });
});
