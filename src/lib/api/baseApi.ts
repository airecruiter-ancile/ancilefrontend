import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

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
 */
export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery: fetchBaseQuery({
    baseUrl: `${import.meta.env.VITE_API_BASE_URL ?? '/api/v1'}/`,
    prepareHeaders: (headers, { getState }) => {
      const token = (getState() as { auth: { accessToken: string | null } }).auth.accessToken;
      if (token) headers.set('Authorization', `Bearer ${token}`);
      return headers;
    },
  }),
  tagTypes: [
    'Client',
    'Subscription',
    'Product',
    'Plan',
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
    'Settings',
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
