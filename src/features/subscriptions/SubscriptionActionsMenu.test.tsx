// Spec: action-level gating on the Subscriptions row-actions menu —
// Change Billing Date / Upgrade / Downgrade / Pause / Resume / Cancel each
// require their own granular `subscriptions:*` permission (2026-10-05,
// replacing the single bundled `subscriptions:edit` — see
// permissions.constants.ts's SubscriptionAction and seed-rbac.ts). The
// backend's SubscriptionController enforces the same permissions on each of
// these endpoints — this test covers the matching frontend-side hide,
// mirroring rbac-admin.spec.md's Form Builder action-gating precedent,
// AC36. Super Admin gets every permission automatically via the server's
// full-permission-set grant (rbac-admin.AC2); nothing Super-Admin-specific
// is needed here beyond the session actually holding (or not holding) the
// permission string.

import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { describe, expect, it, vi } from 'vitest';

import { authReducer, type BmSession, type Permission } from '@/features/auth/authSlice';
import { baseApi } from '@/lib/api/baseApi';
import type { Subscription } from '@/types/domain';

import { SubscriptionActionsMenu } from './SubscriptionActionsMenu';

const ALL_SUBSCRIPTION_ACTION_PERMISSIONS: Permission[] = [
  'subscriptions:change-billing-date',
  'subscriptions:upgrade',
  'subscriptions:downgrade',
  'subscriptions:pause',
  'subscriptions:resume',
  'subscriptions:cancel',
];

function makeSubscription(overrides: Partial<Subscription> = {}): Subscription {
  return {
    id: 'sub-uuid-1',
    subscriptionId: 1,
    clientId: 'client-1',
    clientName: 'Acme Corp',
    productOrPackage: 'AI Recruiting',
    planName: 'LH Essential',
    amount: 499,
    billingCycle: 'MONTHLY_ONLY' as Subscription['billingCycle'],
    status: 'active',
    currentBillingDate: '2026-10-05',
    nextBillingDate: '2026-11-04',
    isMainPackage: true,
    stripeSubscriptionId: 'sub_default',
    ...overrides,
  };
}

function renderMenu(
  permissions: Permission[],
  subscription: Subscription = makeSubscription(),
  onLinkToStripeRequested?: (s: Subscription) => void,
) {
  const session: BmSession = {
    userId: 'usr-1',
    displayName: 'Test User',
    email: 'test@ancile.com',
    initials: 'TU',
    roles: ['Sales'],
    permissions,
  };
  const store = configureStore({
    reducer: { auth: authReducer, [baseApi.reducerPath]: baseApi.reducer },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(baseApi.middleware),
    preloadedState: { auth: { session } },
  });
  return render(
    <Provider store={store}>
      <SubscriptionActionsMenu
        subscription={subscription}
        onEditRequested={vi.fn()}
        onPauseRequested={vi.fn()}
        onResumeRequested={vi.fn()}
        onCancelRequested={vi.fn()}
        onChangePlanRequested={vi.fn()}
        onLinkToStripeRequested={onLinkToStripeRequested}
      />
    </Provider>,
  );
}

// jsdom has no PointerEvent/pointer-capture support at all (see
// src/test/setup.ts's polyfill) — Radix's DropdownMenuTrigger opens on a
// real pointerdown+pointerup+click sequence; firing the three events
// directly (rather than `userEvent.click`, whose own internal pointer-state
// machine hangs indefinitely in this environment even with the polyfill in
// place) is what actually opens the menu here, and it does so synchronously
// — confirmed via `screen.queryByRole('menu')` resolving immediately after
// this call returns, with no `act()`/microtask flush needed. Deliberately
// `getByRole`/`queryByText` (synchronous), not `findByRole`/`findByText`,
// in every assertion below: `findBy*`'s `waitFor` polling loop reliably
// hangs in this same test file (confirmed via a traced debug run) despite
// the exact element it's polling for already being present in the DOM on
// the very next synchronous line — a `waitFor`/this file's RTK-Query-backed
// store interaction, not an actual async-readiness gap.
function openMenu() {
  const trigger = screen.getByRole('button', { name: /subscription actions/i });
  fireEvent.pointerDown(trigger, { button: 0, pointerType: 'mouse' });
  fireEvent.pointerUp(trigger, { button: 0, pointerType: 'mouse' });
  fireEvent.click(trigger);
}

// Opening a real Radix DropdownMenu in jsdom (via the fireEvent sequence
// above) reliably takes 10-30s+ under this environment's pointer-event
// polyfill (src/test/setup.ts) — not a hang, just genuinely slow compared
// to Vitest's 5000ms default. Every test in this file gets a longer
// per-test timeout so the suite doesn't flake under load (e.g. running
// alongside the rest of the full test suite) even though it's reliably
// fast enough in isolation.
const DROPDOWN_TEST_TIMEOUT_MS = 30000;

describe('SubscriptionActionsMenu — gated by granular subscriptions:* permissions', () => {
  it(
    'with no subscriptions:* action permission, opening the menu shows none of the mutating actions',
    () => {
      renderMenu(['subscriptions:view']);

      openMenu();

      expect(screen.getByRole('menu')).toBeInTheDocument();
      expect(screen.queryByText('Change Billing Date')).not.toBeInTheDocument();
      expect(screen.queryByText('Upgrade Package')).not.toBeInTheDocument();
      expect(screen.queryByText('Downgrade Package')).not.toBeInTheDocument();
      expect(screen.queryByText('Pause Subscription')).not.toBeInTheDocument();
      expect(screen.queryByText('Cancel Subscription')).not.toBeInTheDocument();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  it(
    'with every granular action permission, opening the menu shows every applicable mutating action',
    () => {
      renderMenu(['subscriptions:view', ...ALL_SUBSCRIPTION_ACTION_PERMISSIONS]);

      openMenu();

      expect(screen.getByText('Change Billing Date')).toBeInTheDocument();
      expect(screen.getByText('Upgrade Package')).toBeInTheDocument();
      expect(screen.getByText('Downgrade Package')).toBeInTheDocument();
      expect(screen.getByText('Pause Subscription')).toBeInTheDocument();
      expect(screen.getByText('Cancel Subscription')).toBeInTheDocument();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  it(
    'without subscriptions:resume, a paused subscription shows no Resume action',
    () => {
      renderMenu(['subscriptions:view'], makeSubscription({ status: 'paused' }));

      openMenu();

      expect(screen.getByRole('menu')).toBeInTheDocument();
      expect(screen.queryByText('Resume Subscription')).not.toBeInTheDocument();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  it(
    'with subscriptions:resume, a paused subscription shows Resume',
    () => {
      renderMenu(
        ['subscriptions:view', 'subscriptions:resume'],
        makeSubscription({ status: 'paused' }),
      );

      openMenu();

      expect(screen.getByText('Resume Subscription')).toBeInTheDocument();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  it(
    'each action permission gates only its own menu item — holding just subscriptions:pause shows Pause and nothing else',
    () => {
      renderMenu(['subscriptions:view', 'subscriptions:pause']);

      openMenu();

      expect(screen.getByText('Pause Subscription')).toBeInTheDocument();
      expect(screen.queryByText('Change Billing Date')).not.toBeInTheDocument();
      expect(screen.queryByText('Upgrade Package')).not.toBeInTheDocument();
      expect(screen.queryByText('Downgrade Package')).not.toBeInTheDocument();
      expect(screen.queryByText('Cancel Subscription')).not.toBeInTheDocument();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  it(
    'BRD §7.2 — without subscriptions:downgrade, a subscription with a scheduled downgrade shows no cancel action',
    () => {
      renderMenu(
        ['subscriptions:view'],
        makeSubscription({
          pendingPlanChange: {
            planName: 'Basic Plan',
            billingCycle: 'MONTHLY_ONLY' as Subscription['billingCycle'],
            effectiveAt: '2026-11-04',
          },
        }),
      );

      openMenu();

      expect(screen.getByRole('menu')).toBeInTheDocument();
      expect(screen.queryByText('Cancel Scheduled Downgrade')).not.toBeInTheDocument();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  it(
    'BRD §7.2 — with subscriptions:downgrade, a subscription with a scheduled downgrade shows a cancel action',
    () => {
      renderMenu(
        ['subscriptions:view', 'subscriptions:downgrade'],
        makeSubscription({
          pendingPlanChange: {
            planName: 'Basic Plan',
            billingCycle: 'MONTHLY_ONLY' as Subscription['billingCycle'],
            effectiveAt: '2026-11-04',
          },
        }),
      );

      openMenu();

      expect(screen.getByText('Cancel Scheduled Downgrade')).toBeInTheDocument();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  // 2026-10-12 — a scheduled downgrade's Stripe Subscription Schedule
  // conflicts with every other mutating action (Change Billing Date would
  // desync the schedule's own phase-1 end_date; Pause/Cancel have no
  // cancelSchedule() cleanup) — the backend now rejects all of them outright
  // while pendingPlanChangePlanId is set (subscription.service.ts's own
  // guards). "Cancel Scheduled Downgrade" is the ONLY action offered until
  // that's reverted, even with every other permission held.
  it(
    'with a scheduled downgrade pending, every OTHER action is hidden even with full permissions — only Cancel Scheduled Downgrade is offered',
    () => {
      renderMenu(
        ['subscriptions:view', ...ALL_SUBSCRIPTION_ACTION_PERMISSIONS],
        makeSubscription({
          pendingPlanChange: {
            planName: 'Basic Plan',
            billingCycle: 'MONTHLY_ONLY' as Subscription['billingCycle'],
            effectiveAt: '2026-11-04',
          },
        }),
      );

      openMenu();

      expect(screen.getByText('Cancel Scheduled Downgrade')).toBeInTheDocument();
      expect(screen.queryByText('Change Billing Date')).not.toBeInTheDocument();
      expect(screen.queryByText('Upgrade Package')).not.toBeInTheDocument();
      expect(screen.queryByText('Downgrade Package')).not.toBeInTheDocument();
      expect(screen.queryByText('Pause Subscription')).not.toBeInTheDocument();
      expect(screen.queryByText('Cancel Subscription')).not.toBeInTheDocument();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  // 2026-10-27 — a 'pending' subscription (awaiting its first charge) still
  // shows Change Billing Date (there's a real nextBillingDate to move), but
  // both it and Cancel Subscription are DISABLED, not hidden — nothing's
  // been charged yet, so there's no live commitment to actually cancel or
  // reschedule a charge for.
  it(
    "a 'pending' subscription shows Change Billing Date and Cancel Subscription, both disabled",
    () => {
      renderMenu(
        ['subscriptions:view', ...ALL_SUBSCRIPTION_ACTION_PERMISSIONS],
        makeSubscription({ status: 'pending' }),
      );

      openMenu();

      const changeBillingDate = screen.getByText('Change Billing Date').closest('[role="menuitem"]');
      expect(changeBillingDate).toHaveAttribute('data-disabled');
      const cancel = screen.getByText('Cancel Subscription').closest('[role="menuitem"]');
      expect(cancel).toHaveAttribute('data-disabled');
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  // 2026-10-27 — while a pause is already scheduled (BRD pause/resume
  // revision, deferred to period end), Change Billing Date, Upgrade/
  // Downgrade, and Cancel Subscription are all hidden entirely — mutating
  // the plan/price/billing date makes no sense on a subscription about to
  // stop billing, and cancel() itself rejects outright while a pause is
  // scheduled (subscription.service.ts's own pauseRequestedAt guard). The
  // pending-pause indicator row takes their place instead.
  it(
    'with a pause already scheduled, Change Billing Date, Upgrade/Downgrade, and Cancel are hidden entirely',
    () => {
      renderMenu(
        ['subscriptions:view', ...ALL_SUBSCRIPTION_ACTION_PERMISSIONS],
        makeSubscription({
          pendingPause: { requestedAt: '2026-10-05', finalizeAt: '2026-11-04' },
        }),
      );

      openMenu();

      expect(screen.queryByText('Change Billing Date')).not.toBeInTheDocument();
      expect(screen.queryByText('Upgrade Package')).not.toBeInTheDocument();
      expect(screen.queryByText('Downgrade Package')).not.toBeInTheDocument();
      expect(screen.queryByText('Cancel Subscription')).not.toBeInTheDocument();
      expect(screen.getByText(/Scheduled for pause/)).toBeInTheDocument();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  // 2026-10-27 — once actually PAUSED, Resume Subscription is the only
  // action offered — Change Billing Date, Upgrade, Downgrade, Pause, and
  // Cancel are all hidden, even with full permissions.
  it(
    "a 'paused' subscription shows only Resume Subscription, even with full permissions",
    () => {
      renderMenu(
        ['subscriptions:view', ...ALL_SUBSCRIPTION_ACTION_PERMISSIONS],
        makeSubscription({ status: 'paused' }),
      );

      openMenu();

      expect(screen.getByText('Resume Subscription')).toBeInTheDocument();
      expect(screen.queryByText('Change Billing Date')).not.toBeInTheDocument();
      expect(screen.queryByText('Upgrade Package')).not.toBeInTheDocument();
      expect(screen.queryByText('Downgrade Package')).not.toBeInTheDocument();
      expect(screen.queryByText('Pause Subscription')).not.toBeInTheDocument();
      expect(screen.queryByText('Cancel Subscription')).not.toBeInTheDocument();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );
});

// 2026-12-17: "Link to Stripe" — subscriptions migrated from ATS only, with
// billing:edit; offered on a cancelled one too (its Stripe history).
// 2026-12-17, UAT: Upgrade on a migrated subscription not linked to Stripe
// ended in "This client has no Stripe customer on file." — the plan is
// changed in Stripe, so it waits for the link, and the menu says so.
describe('SubscriptionActionsMenu — plan change needs Stripe', () => {
  const PLAN_PERMISSIONS: Permission[] = ['subscriptions:upgrade', 'subscriptions:downgrade'];

  it(
    'a migrated subscription not linked yet: Upgrade / Downgrade disabled, "link to Stripe first"',
    () => {
      renderMenu(
        PLAN_PERMISSIONS,
        makeSubscription({ source: 'ATS_MIGRATION', stripeSubscriptionId: undefined }),
      );

      openMenu();

      expect(screen.getByRole('menuitem', { name: /Upgrade Package/ })).toHaveAttribute(
        'data-disabled',
      );
      expect(screen.getByRole('menuitem', { name: /Downgrade Package/ })).toHaveAttribute(
        'data-disabled',
      );
      expect(
        screen.getByText('Link to Stripe first to upgrade or downgrade.'),
      ).toBeInTheDocument();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  it(
    'any other subscription not on Stripe: disabled, says why',
    () => {
      renderMenu(PLAN_PERMISSIONS, makeSubscription({ stripeSubscriptionId: undefined }));

      openMenu();

      expect(screen.getByRole('menuitem', { name: /Upgrade Package/ })).toHaveAttribute(
        'data-disabled',
      );
      expect(
        screen.getByText("Not billed in Stripe — the plan can't be changed here."),
      ).toBeInTheDocument();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  it(
    'linked to Stripe: both enabled, no hint',
    () => {
      renderMenu(PLAN_PERMISSIONS, makeSubscription({ source: 'ATS_MIGRATION' }));

      openMenu();

      expect(screen.getByRole('menuitem', { name: /Upgrade Package/ })).not.toHaveAttribute(
        'data-disabled',
      );
      expect(screen.queryByText(/Link to Stripe first/)).toBeNull();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );
});

describe('SubscriptionActionsMenu — Link to Stripe', () => {
  it(
    'a migrated, cancelled, unlinked subscription offers Link to Stripe',
    () => {
      const onLink = vi.fn();
      const migrated = makeSubscription({
        source: 'ATS_MIGRATION',
        status: 'cancelled',
        stripeSubscriptionId: undefined,
      });
      renderMenu(['billing:edit'], migrated, onLink);

      openMenu();
      fireEvent.click(screen.getByText('Link to Stripe…'));

      expect(onLink).toHaveBeenCalledWith(migrated);
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  it(
    'a linked migrated subscription offers its Stripe link',
    () => {
      renderMenu(
        ['billing:edit'],
        makeSubscription({ source: 'ATS_MIGRATION', stripeSubscriptionId: 'sub_1' }),
        vi.fn(),
      );

      openMenu();

      expect(screen.getByText('Stripe link…')).toBeInTheDocument();
    },
    DROPDOWN_TEST_TIMEOUT_MS,
  );

  it('not offered without billing:edit, or for a subscription BM created', () => {
    renderMenu(['subscriptions:view'], makeSubscription({ source: 'ATS_MIGRATION', status: 'cancelled' }), vi.fn());
    expect(screen.queryByRole('button', { name: /subscription actions/i })).toBeNull();

    renderMenu(['billing:edit'], makeSubscription({ source: 'BM', status: 'cancelled' }), vi.fn());
    expect(screen.queryAllByRole('button', { name: /subscription actions/i })).toHaveLength(0);
  });
});

