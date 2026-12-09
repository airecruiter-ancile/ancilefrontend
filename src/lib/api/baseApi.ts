import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from '@reduxjs/toolkit/query';

import { sessionCleared } from '@/features/auth/authSlice';
import { clearStoredWizardDraft } from '@/features/onboarding/wizardDraftStorage';
import { authFetch, signOutLocally } from '@/lib/auth/tokenManager';

/**
 * Root RTK Query API. Every feature extends this via `injectEndpoints`.
 *
 * Base query uses fetchBaseQuery so `query:` endpoints hit the real backend.
 * Existing mock endpoints use `queryFn:` — RTK Query bypasses the base query
 * for those, so they continue to work alongside real HTTP endpoints.
 *
 * Auth: every request goes through `authFetch` (lib/auth/tokenManager.ts) —
 * the in-memory access token as `Authorization: DPoP <token>` plus a fresh
 * DPoP proof, the token renewed before it expires, and a 401 answered by one
 * shared refresh + retry (dpop-session-security.spec.md). A 401 that still
 * comes back here means the session itself is over.
 *
 * Cache tag scheme (constitution: never blast global cache on mutation):
 *   List queries  → { type: 'X', id: 'LIST' }
 *   Detail queries → { type: 'X', id }
 *   Mutations invalidate the minimum set they actually changed.
 *
 * Response envelope: the backend wraps every successful response in
 * { success, statusCode, message, data }. The base query unwraps `data`
 * so transformResponse functions and mutation results receive the payload
 * directly — no changes needed at the call site.
 */

const rawBaseQuery = fetchBaseQuery({
  baseUrl: `${import.meta.env.VITE_API_BASE_URL ?? '/api/v1'}/`,
  fetchFn: authFetch,
});

const baseQueryWithEnvelopeUnwrap: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (
  args,
  api,
  extraOptions,
) => {
  const result = await rawBaseQuery(args, api, extraOptions);
  if (result.error) {
    const { status } = result.error;
    // 401 after authFetch's own refresh + retry = the session is over (idle /
    // absolute timeout, logout elsewhere, or revoked) — force logout.
    // FETCH_ERROR (network unreachable, CORS) is NOT treated as a logout trigger:
    // it's transient and the user's session is still valid once connectivity resumes.
    if (status === 401) {
      signOutLocally();
      clearStoredWizardDraft();
      api.dispatch(sessionCleared());
      // Outside React Router here (plain RTK Query middleware, no
      // useNavigate available), and a bare '/login' ignores the app's
      // basename (router.tsx) on a deployment reverse-proxied under a
      // sub-path (e.g. /ancile_bm_dev/) — both the comparison and the
      // redirect target need that same prefix or this 404s, or worse,
      // loops (the pathname check never matches, so it re-fires every time).
      const loginPath = `${import.meta.env.BASE_URL}login`.replace(/\/{2,}/g, '/');
      if (window.location.pathname !== loginPath) {
        window.location.href = loginPath;
      }
    }
    return result;
  }
  const envelope = result.data as { data?: unknown };
  if (envelope !== null && typeof envelope === 'object' && 'data' in envelope) {
    return { ...result, data: envelope.data };
  }
  return result;
};

export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithEnvelopeUnwrap,
  keepUnusedDataFor: 300, // cache survives 5 min of inactivity — prevents re-fetches on tab switches
  tagTypes: [
    'Client',
    'Subscription',
    'Product',
    'ProductCategory',
    'Package',
    'PackageCategory',
    'Usage',
    'ClientUser',
    'BmUser',
    'Role',
    'PermissionModule',
    'AuditLog',
    'ApiErrorLog',
    'ApiIntegrationLog',
    'QueueLog',
    'Notification',
    'Dashboard',
    'Activity',
    'Invoice',
    'WebhookEvent',
    'BillingKpis',
    'FormTemplate',
    'Feature',
    'Settings',
    'Company',
    'DirectoryClient',
    'OnboardingDraft',
  ],
  endpoints: () => ({}),
});

/**
 * Small helper for mock queryFn endpoints to simulate network latency so
 * loading skeletons are visible. Used only by endpoints that haven't been
 * migrated to real HTTP calls yet.
 */
export function withLatency<T>(payload: T, ms = 180): Promise<{ data: T }> {
  return new Promise((resolve) => {
    setTimeout(() => resolve({ data: payload }), ms);
  });
}
