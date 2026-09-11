import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from '@reduxjs/toolkit/query';

import { sessionCleared } from '@/features/auth/authSlice';
import { clearStoredToken } from '@/features/auth/RequireAuth';
import { clearStoredWizardDraft } from '@/features/onboarding/wizardDraftStorage';

/**
 * Root RTK Query API. Every feature extends this via `injectEndpoints`.
 *
 * Base query uses fetchBaseQuery so `query:` endpoints hit the real backend.
 * Existing mock endpoints use `queryFn:` — RTK Query bypasses the base query
 * for those, so they continue to work alongside real HTTP endpoints.
 *
 * Auth: the Redux auth slice holds the JWT access token acquired from
 * GET /auth/token after the Azure AD OIDC callback. prepareHeaders injects it
 * as Bearer on every request that reaches fetchBaseQuery.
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
  prepareHeaders: (headers, { getState }) => {
    const token = (getState() as { auth: { accessToken: string | null } }).auth.accessToken;
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return headers;
  },
});

const baseQueryWithEnvelopeUnwrap: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (
  args,
  api,
  extraOptions,
) => {
  const result = await rawBaseQuery(args, api, extraOptions);
  if (result.error) {
    const { status } = result.error;
    // 401 = session expired or invalid token — force logout and clear persisted token.
    // FETCH_ERROR (network unreachable, CORS) is NOT treated as a logout trigger:
    // it's transient and the user's session is still valid once connectivity resumes.
    if (status === 401) {
      clearStoredToken();
      clearStoredWizardDraft();
      api.dispatch(sessionCleared());
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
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
    'Package',
    'Usage',
    'ClientUser',
    'BmUser',
    'Role',
    'AuditLog',
    'Notification',
    'Dashboard',
    'Activity',
    'Invoice',
    'WebhookEvent',
    'BillingKpis',
    'RegistrationRequest',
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
