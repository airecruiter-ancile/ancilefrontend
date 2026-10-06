// Spec: ancilefrontend/.ai-context/specs/rbac-admin.spec.md
// Revision: B4 — sidebar gating
//
// RED PHASE — navGroups items don't carry a `permission` field yet, and
// Sidebar() doesn't filter by it.
//
// Genuine full RTL render test (not a disclosed coverage gap, unlike
// FormEditor's properties panel) — Sidebar only reads plain Redux state
// (auth + ui slices), no RTK Query, so a minimal store is all it needs.

import { configureStore } from '@reduxjs/toolkit';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { authReducer, type BmSession, type Permission } from '@/features/auth/authSlice';
import { uiReducer } from '@/features/ui/uiSlice';

import { Sidebar } from './Sidebar';

function renderSidebar(permissions: Permission[]) {
  const session: BmSession = {
    userId: 'usr-1',
    displayName: 'Test User',
    email: 'test@ancile.com',
    initials: 'TU',
    roles: ['Sales'],
    permissions,
  };
  const store = configureStore({
    reducer: { auth: authReducer, ui: uiReducer },
    preloadedState: { auth: { session, accessToken: null } },
  });
  return render(
    <Provider store={store}>
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>
    </Provider>,
  );
}

describe('Sidebar — gated by real permissions (rbac-admin.B4)', () => {
  it('shows only Dashboard (always visible) plus items the permission set grants', () => {
    renderSidebar(['companies:view']);

    expect(screen.getByRole('link', { name: /dashboard/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /companies/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /internal staff/i })).not.toBeInTheDocument();
  });

  // The old single `customer:view` gated Companies/Clients/Onboarding
  // Requests together; split 2026-10-06 into one permission per tab
  // (companies/clients/onboarding-requests) — holding only companies:view
  // must no longer also reveal the other two.
  it('each split-out permission gates only its own tab — companies:view alone does not reveal Clients or Onboarding Requests', () => {
    renderSidebar(['companies:view']);

    expect(screen.getByRole('link', { name: /companies/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^clients$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /onboarding requests/i })).not.toBeInTheDocument();
  });

  it('hides an entire group heading when every item in it is filtered out', () => {
    renderSidebar(['companies:view']);

    // "Administration" heading's items (Staff/Roles/Audit Log/Settings) all
    // require permissions this session doesn't have — the heading itself
    // must not render either.
    expect(screen.queryByText('Administration')).not.toBeInTheDocument();
  });

  it('shows every nav item for a Super-Admin-shaped full permission set', () => {
    const all = [
      'companies:view',
      'companies:add',
      'clients:view',
      'onboarding-requests:view',
      'users:view',
      'products:view',
      'package-categories:view',
      'packages:view',
      'subscriptions:view',
      'billing:view',
      'usage:view',
      'notifications:view',
      'forms:view',
      'staff:view',
      'roles:view',
      'audit-log:view',
      'settings:view',
    ] as Permission[];
    renderSidebar(all);

    expect(screen.getByRole('link', { name: /internal staff/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /roles & permissions/i })).toBeInTheDocument();
    expect(screen.getByText('Administration')).toBeInTheDocument();
  });
});
