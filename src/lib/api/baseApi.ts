import { createApi, fakeBaseQuery } from '@reduxjs/toolkit/query/react';

/**
 * Root RTK Query API. Every feature extends this via `injectEndpoints`.
 *
 * Phase 1: fakeBaseQuery + queryFn returning from `mockDb.ts`.
 * Phase 2: swap the base to `fetchBaseQuery({ baseUrl, prepareHeaders })`
 *          and rewrite each endpoint to use `query:` instead of `queryFn:`.
 *          Cache tag scheme stays the same so components need no changes.
 *
 * Cache tag scheme (constitution: never blast global cache on mutation):
 *   List queries  → { type: 'X', id: 'LIST' }
 *   Detail queries → { type: 'X', id }
 *   Mutations invalidate the minimum set they actually changed.
 */
export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery: fakeBaseQuery<{ status: number; message: string }>(),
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
 * Small helper for endpoints to simulate a network delay so loading skeletons
 * are visible. Remove when swapping to fetchBaseQuery in Phase 2.
 */
export function withLatency<T>(payload: T, ms = 180): Promise<{ data: T }> {
  return new Promise((resolve) => {
    setTimeout(() => resolve({ data: payload }), ms);
  });
}
