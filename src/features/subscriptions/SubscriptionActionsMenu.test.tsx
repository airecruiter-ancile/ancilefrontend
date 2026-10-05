// Spec: new action-level gating on the Subscriptions row-actions menu —
// Change Billing Date / Upgrade / Downgrade / Pause / Resume / Cancel all
// require `subscriptions:edit` (the backend's SubscriptionController already
// enforces the same permission on each of these endpoints — this test covers
// the matching frontend-side hide, mirroring rbac-admin.spec.md's Form
// Builder action-gating precedent, AC36). Super Admin gets `subscriptions:edit`
// automatically via the server's full-permission-set grant (rbac-admin.AC2);
// nothing Super-Admin-specific is needed here beyond the session actually
// holding (or not holding) the permission string.

import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { describe, expect, it, vi } from 'vitest';

import { authReducer, type BmSession, type Permission } from '@/features/auth/authSlice';
import { baseApi } from '@/lib/api/baseApi';
import type { Subscription } from '@/types/domain';

import { SubscriptionActionsMenu } from './SubscriptionActionsMenu';

vi.mock('@/features/subscriptions/api', () => ({
  useResumeSubscriptionMutation: () => [vi.fn(), { isLoading: false }],
}));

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
    ...overrides,
  };
}

function renderMenu(permissions: Permission[], subscription: Subscription = makeSubscription()) {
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
    preloadedState: { auth: { session, accessToken: null } },
  });
  return render(
    <Provider store={store}>
      <SubscriptionActionsMenu
        subscription={subscription}
        onEditRequested={vi.fn()}
        onPauseRequested={vi.fn()}
        onCancelRequested={vi.fn()}
        onChangePlanRequested={vi.fn()}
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

describe('SubscriptionActionsMenu — gated by subscriptions:edit', () => {
  it('without subscriptions:edit, opening the menu shows none of the mutating actions', () => {
    renderMenu(['subscriptions:view']);

    openMenu();

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.queryByText('Change Billing Date')).not.toBeInTheDocument();
    expect(screen.queryByText('Upgrade Package')).not.toBeInTheDocument();
    expect(screen.queryByText('Downgrade Package')).not.toBeInTheDocument();
    expect(screen.queryByText('Pause Subscription')).not.toBeInTheDocument();
    expect(screen.queryByText('Cancel Subscription')).not.toBeInTheDocument();
  });

  it('with subscriptions:edit, opening the menu shows every applicable mutating action', () => {
    renderMenu(['subscriptions:view', 'subscriptions:edit']);

    openMenu();

    expect(screen.getByText('Change Billing Date')).toBeInTheDocument();
    expect(screen.getByText('Upgrade Package')).toBeInTheDocument();
    expect(screen.getByText('Downgrade Package')).toBeInTheDocument();
    expect(screen.getByText('Pause Subscription')).toBeInTheDocument();
    expect(screen.getByText('Cancel Subscription')).toBeInTheDocument();
  });

  it('without subscriptions:edit, a paused subscription shows no Resume action either', () => {
    renderMenu(['subscriptions:view'], makeSubscription({ status: 'paused' }));

    openMenu();

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.queryByText('Resume Subscription')).not.toBeInTheDocument();
  });

  it('with subscriptions:edit, a paused subscription shows Resume', () => {
    renderMenu(['subscriptions:view', 'subscriptions:edit'], makeSubscription({ status: 'paused' }));

    openMenu();

    expect(screen.getByText('Resume Subscription')).toBeInTheDocument();
  });
});
