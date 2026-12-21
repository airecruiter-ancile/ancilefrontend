import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';

import { AppShell } from '@/app/layout/AppShell';
import { LoginFallback } from '@/features/auth/LoginFallback';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { RequirePermission } from '@/features/auth/RequirePermission';
import { RequireQueueLogShown } from '@/features/queue-log/RequireQueueLogShown';
import { RequireClientAuth } from '@/features/clientAuth/RequireClientAuth';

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
const ClientsPage = lazy(() => import('@/features/clients/ClientsPage'));
const ClientDetailPage = lazy(() => import('@/features/clients/ClientDetailPage'));
const CompanyDetailPage = lazy(() => import('@/features/clients/CompanyDetailPage'));
const SubscriptionsListPage = lazy(
  () => import('@/features/subscriptions/SubscriptionsListPage'),
);
const ProductsPage = lazy(() => import('@/features/products/ProductsPage'));
const UsagePage = lazy(() => import('@/features/usage/UsagePage'));
const OnboardingWizardPage = lazy(
  () => import('@/features/onboarding/OnboardingWizardPage'),
);
const OnboardingRequestsListPage = lazy(
  () => import('@/features/onboarding/OnboardingRequestsListPage'),
);
const RetryOnboardingPage = lazy(
  () => import('@/features/onboarding/RetryOnboardingPage'),
);
const ResolveSubscriptionConflictPage = lazy(
  () => import('@/features/onboarding/ResolveSubscriptionConflictPage'),
);
const BillingPage = lazy(() => import('@/features/billing/BillingPage'));
const ClientUsersPage = lazy(
  () => import('@/features/clientUsers/ClientUsersPage'),
);
const NotificationsPage = lazy(
  () => import('@/features/notifications/NotificationsPage'),
);
const AuditLogPage = lazy(() => import('@/features/audit/AuditLogPage'));
const ApiErrorLogPage = lazy(() => import('@/features/api-error-log/ApiErrorLogPage'));
const QueueLogPage = lazy(() => import('@/features/queue-log/QueueLogPage'));
const ApiIntegrationLogPage = lazy(
  () => import('@/features/api-integration-log/ApiIntegrationLogPage'),
);
const PlansPage = lazy(() => import('@/features/plans/PlansPage'));
const PackageCategoriesPage = lazy(
  () => import('@/features/packageCategories/PackageCategoriesPage'),
);
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));
const StaffPage = lazy(() => import('@/features/staff/StaffPage'));
const RolesPage = lazy(() => import('@/features/roles/RolesPage'));
const FormBuilderPage = lazy(
  () => import('@/features/formBuilder/FormBuilderPage'),
);
const NotFoundPage = lazy(() => import('@/features/notfound/NotFoundPage'));
const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
const ExternalRegistrationPage = lazy(
  () => import('@/features/externalRegistration/ExternalRegistrationPage'),
);
const ClientDashboardPage = lazy(
  () => import('@/features/clientAuth/ClientDashboardPage'),
);
const ClientResumePage = lazy(
  () => import('@/features/externalRegistration/ClientResumePage'),
);
const SetPasswordPage = lazy(() => import('@/features/auth/SetPasswordPage'));
const PaymentCompletePage = lazy(() => import('@/features/billing/PaymentCompletePage'));
export const router = createBrowserRouter(
  [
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
      // Public, unauthenticated resume link — the target of the signed
      // client-resume token sent by sendStaleFormsReminders (backend). Same
      // tier as /login and /register: no RequireAuth/RequireClientAuth, the
      // token itself is the credential.
      path: '/resume/:token',
      element: (
        <Suspense fallback={<LoginFallback />}>
          <ClientResumePage />
        </Suspense>
      ),
    },
    {
      // Public, unauthenticated — same tier as /login/register/resume. Serves
      // both a brand-new ClientUser's first "Set your password" (the CTA
      // link in sendClientUserCredentialsEmail) and an existing one's
      // "Forgot password?" (LoginPage.tsx) — see SetPasswordPage.tsx's own
      // doc comment for why both reach the identical flow.
      path: '/set-password',
      element: (
        <Suspense fallback={<LoginFallback />}>
          <SetPasswordPage />
        </Suspense>
      ),
    },
    {
      // Public, unauthenticated — where Stripe sends a client after paying
      // on a payment link (the checkout's success_url). Same tier as
      // /login/register/resume.
      path: '/payment-complete',
      element: (
        <Suspense fallback={<LoginFallback />}>
          <PaymentCompletePage />
        </Suspense>
      ),
    },
    {
      // ClientUser-facing dashboard (2026-09-10) — its own tiny surface, not
      // nested under the staff AppShell/RequireAuth (no staff sidebar/nav).
      // See features/clientAuth/RequireClientAuth.tsx.
      path: '/client/dashboard',
      element: (
        <Suspense fallback={<LoginFallback />}>
          <RequireClientAuth>
            <ClientDashboardPage />
          </RequireClientAuth>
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
            <RequirePermission permission="companies:view">
              <ClientsListPage />
            </RequirePermission>
          ),
        },
        {
          path: 'client-contacts',
          element: (
            <RequirePermission permission="clients:view">
              <ClientsPage />
            </RequirePermission>
          ),
        },
        {
          path: 'clients/:clientId',
          element: (
            <RequirePermission permission="clients:view">
              <ClientDetailPage />
            </RequirePermission>
          ),
        },
        {
          // The Companies list ("Companies" nav item) actually lives at
          // /clients (ClientsListPage) — pre-existing naming, not this
          // route's doing. Deliberately a separate top-level path rather
          // than nested under /clients, which /clients/:clientId already
          // claims for individual Client detail.
          path: 'companies/:companyId',
          element: (
            <RequirePermission permission="companies:view">
              <CompanyDetailPage />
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
            <RequirePermission permission="products:view">
              <ProductsPage />
            </RequirePermission>
          ),
        },
        {
          path: 'usage',
          element: (
            <RequirePermission permission="usage:view">
              <UsagePage />
            </RequirePermission>
          ),
        },
        {
          // The wizard/creation form — reached via the "New Onboarding Request"
          // button on the list below, not directly from the sidebar. Gated on
          // companies:add (not onboarding-requests:add) since the wizard's
          // primary output is a new Company record, even though it also
          // writes Client and Onboarding Request rows in the same flow
          // (rbac-admin, 2026-10-06 per-tab permission split).
          path: 'onboarding',
          element: (
            <RequirePermission permission="companies:add">
              <OnboardingWizardPage />
            </RequirePermission>
          ),
        },
        {
          // The list — what the sidebar's "Onboarding Request" nav item
          // actually links to; a view permission since it's read-only.
          path: 'onboarding-requests',
          element: (
            <RequirePermission permission="onboarding-requests:view">
              <OnboardingRequestsListPage />
            </RequirePermission>
          ),
        },
        {
          // "Retry Onboarding" on a staging row (onboarding-staging-review
          // .spec.md Addendum 2) — a real resolve action (creates a Client/
          // OnboardingRequest), gated the same as the wizard itself rather
          // than the read-only list view above.
          path: 'onboarding-requests/staging/:stagingRequestId/retry',
          element: (
            <RequirePermission permission="companies:add">
              <RetryOnboardingPage />
            </RequirePermission>
          ),
        },
        {
          // "Retry Onboarding" on a pendingSubscriptionConflict row (the
          // client already has an active Main package) — replaces the old
          // ResolveSubscriptionConflictDialog modal with a real page.
          path: 'onboarding-requests/:customerId/resolve-conflict',
          element: (
            <RequirePermission permission="companies:add">
              <ResolveSubscriptionConflictPage />
            </RequirePermission>
          ),
        },
        {
          path: 'billing',
          element: (
            <RequirePermission permission="billing:view">
              <BillingPage />
            </RequirePermission>
          ),
        },
        {
          path: 'client-users',
          element: (
            <RequirePermission permission="users:view">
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
            <RequirePermission permission="audit-log:view">
              <AuditLogPage />
            </RequirePermission>
          ),
        },
        {
          path: 'api-error-log',
          element: (
            <RequirePermission permission="audit-log:view">
              <ApiErrorLogPage />
            </RequirePermission>
          ),
        },
        {
          path: 'api-integration-log',
          element: (
            <RequirePermission permission="audit-log:view">
              <ApiIntegrationLogPage />
            </RequirePermission>
          ),
        },
        {
          path: 'queue-log',
          element: (
            <RequirePermission permission="audit-log:view">
              <RequireQueueLogShown>
                <QueueLogPage />
              </RequireQueueLogShown>
            </RequirePermission>
          ),
        },
        {
          path: 'packages',
          element: (
            <RequirePermission permission="packages:view">
              <PlansPage />
            </RequirePermission>
          ),
        },
        {
          path: 'package-categories',
          element: (
            <RequirePermission permission="package-categories:view">
              <PackageCategoriesPage />
            </RequirePermission>
          ),
        },
        {
          path: 'form-builder',
          element: (
            <RequirePermission permission="forms:view">
              <FormBuilderPage />
            </RequirePermission>
          ),
        },
        {
          path: 'staff',
          element: (
            <RequirePermission permission="staff:view">
              <StaffPage />
            </RequirePermission>
          ),
        },
        {
          path: 'roles',
          element: (
            <RequirePermission permission="roles:view">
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
  ],
  { basename: import.meta.env.BASE_URL },
);
