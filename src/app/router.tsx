import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';

import { AppShell } from '@/app/layout/AppShell';
import { LoginFallback } from '@/features/auth/LoginFallback';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { RequirePermission } from '@/features/auth/RequirePermission';

/**
 * Route tree. Every top-level route is React.lazy per constitution.md.
 * Every route element is wrapped in <RequirePermission /> with the module
 * permission from architecture.md's routing table — even the ones every role
 * currently has, so the decision is explicit.
 *
 * When adding a route: add to `architecture.md` routing table in the same PR.
 */

const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));
const ClientsListPage = lazy(() => import('@/features/clients/ClientsListPage'));
const ClientDetailPage = lazy(() => import('@/features/clients/ClientDetailPage'));
const SubscriptionsListPage = lazy(
  () => import('@/features/subscriptions/SubscriptionsListPage'),
);
const ProductsPage = lazy(() => import('@/features/products/ProductsPage'));
const UsagePage = lazy(() => import('@/features/usage/UsagePage'));
const OnboardingWizardPage = lazy(
  () => import('@/features/onboarding/OnboardingWizardPage'),
);
const BillingPage = lazy(() => import('@/features/billing/BillingPage'));
const ClientUsersPage = lazy(
  () => import('@/features/clientUsers/ClientUsersPage'),
);
const NotificationsPage = lazy(
  () => import('@/features/notifications/NotificationsPage'),
);
const AuditLogPage = lazy(() => import('@/features/audit/AuditLogPage'));
const PlansPage = lazy(() => import('@/features/plans/PlansPage'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));
const StaffPage = lazy(() => import('@/features/staff/StaffPage'));
const RolesPage = lazy(() => import('@/features/roles/RolesPage'));
const RegistrationsPage = lazy(
  () => import('@/features/registrations/RegistrationsPage'),
);
const FormBuilderPage = lazy(
  () => import('@/features/formBuilder/FormBuilderPage'),
);
const NotFoundPage = lazy(() => import('@/features/notfound/NotFoundPage'));
const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
const ExternalRegistrationPage = lazy(
  () => import('@/features/externalRegistration/ExternalRegistrationPage'),
);

export const router = createBrowserRouter([
  {
    path: '/login',
    element: (
      <Suspense fallback={<LoginFallback />}>
        <LoginPage />
      </Suspense>
    ),
  },
  {
    // Public, unauthenticated self-registration for prospective clients —
    // outside RequireAuth/AppShell, same tier as /login. See
    // .ai-context/specs/external-client-registration.spec.md.
    path: '/register',
    element: (
      <Suspense fallback={<LoginFallback />}>
        <ExternalRegistrationPage />
      </Suspense>
    ),
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'dashboard', element: <Navigate to="/" replace /> },
      {
        path: 'clients',
        element: (
          <RequirePermission permission="customer_management:view">
            <ClientsListPage />
          </RequirePermission>
        ),
      },
      {
        path: 'clients/:clientId',
        element: (
          <RequirePermission permission="customer_management:view">
            <ClientDetailPage />
          </RequirePermission>
        ),
      },
      {
        path: 'subscriptions',
        element: (
          <RequirePermission permission="subscriptions:view">
            <SubscriptionsListPage />
          </RequirePermission>
        ),
      },
      {
        path: 'products',
        element: (
          <RequirePermission permission="products_plans:view">
            <ProductsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'usage',
        element: (
          <RequirePermission permission="usage_entitlements:view">
            <UsagePage />
          </RequirePermission>
        ),
      },
      {
        path: 'onboarding',
        element: (
          <RequirePermission permission="customer_management:add">
            <OnboardingWizardPage />
          </RequirePermission>
        ),
      },
      {
        path: 'billing',
        element: (
          <RequirePermission permission="billing_payments:view">
            <BillingPage />
          </RequirePermission>
        ),
      },
      {
        path: 'client-users',
        element: (
          <RequirePermission permission="client_user_management:view">
            <ClientUsersPage />
          </RequirePermission>
        ),
      },
      {
        path: 'notifications',
        element: (
          <RequirePermission permission="notifications:view">
            <NotificationsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'audit',
        element: (
          <RequirePermission permission="audit_log:view">
            <AuditLogPage />
          </RequirePermission>
        ),
      },
      {
        path: 'registrations',
        element: (
          <RequirePermission permission="registration_requests:view">
            <RegistrationsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'packages',
        element: (
          <RequirePermission permission="products_plans:view">
            <PlansPage />
          </RequirePermission>
        ),
      },
      {
        path: 'form-builder',
        element: (
          <RequirePermission permission="dynamic_form_builder:view">
            <FormBuilderPage />
          </RequirePermission>
        ),
      },
      {
        path: 'staff',
        element: (
          <RequirePermission permission="internal_staff_roles:view">
            <StaffPage />
          </RequirePermission>
        ),
      },
      {
        path: 'roles',
        element: (
          <RequirePermission permission="internal_staff_roles:view">
            <RolesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'settings',
        element: (
          <RequirePermission permission="settings:view">
            <SettingsPage />
          </RequirePermission>
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
