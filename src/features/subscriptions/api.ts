import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  mutateSubscription,
  pushActivity,
  subscriptions,
} from '@/lib/api/mockDb';
import type {
  ActivityKind,
  CancelReason,
  Subscription,
  SubscriptionStatus,
} from '@/types/domain';

/**
 * Subscription lifecycle endpoints. Read model is a simple list query; writes
 * cover BRD-002 lifecycle transitions (pause / resume / cancel). Each write
 * updates the mock DB, appends a lifecycle entry to the subscription, and
 * pushes an activity entry so the dashboard and client-detail activity feeds
 * pick it up on next cache refetch.
 *
 * Phase 2: replace `queryFn` bodies with `query: { url, method, body }`
 * shapes; cache-tag scheme stays put.
 */

export interface SubscriptionListFilters {
  status?: SubscriptionStatus | 'all';
}

interface PauseArgs {
  id: string;
  reason: string;
  actor: string;
}

interface ResumeArgs {
  id: string;
  actor: string;
}

interface CancelArgs {
  id: string;
  reason: CancelReason;
  notes?: string;
  actor: string;
}

const ACTIVITY_KIND: Record<'pause' | 'resume' | 'cancel', ActivityKind> = {
  pause: 'subscription.paused',
  resume: 'subscription.resumed',
  cancel: 'subscription.cancelled',
};

const subscriptionsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getSubscriptions: build.query<Subscription[], SubscriptionListFilters | void>({
      queryFn: (filters) => {
        const status = filters?.status;
        const rows =
          !status || status === 'all'
            ? subscriptions
            : subscriptions.filter((s) => s.status === status);
        return withLatency([...rows]);
      },
      providesTags: (result) =>
        result
          ? [
              ...result.map((s) => ({ type: 'Subscription' as const, id: s.id })),
              { type: 'Subscription' as const, id: 'LIST' },
            ]
          : [{ type: 'Subscription' as const, id: 'LIST' }],
    }),

    pauseSubscription: build.mutation<Subscription, PauseArgs>({
      queryFn: ({ id, reason, actor }) => {
        const updated = mutateSubscription(id, (s) => ({
          ...s,
          status: 'paused',
          pauseReason: reason,
          lifecycle: [
            ...(s.lifecycle ?? []),
            {
              at: new Date().toISOString(),
              actor,
              action: 'paused',
              reason,
            },
          ],
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Subscription ${id} not found` } },
          });
        }
        pushActivity({
          id: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
          actor,
          kind: ACTIVITY_KIND.pause,
          targetClientId: updated.clientId,
          targetClientName: updated.clientName,
          note: reason,
        });
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Subscription', id: arg.id },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Client', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    resumeSubscription: build.mutation<Subscription, ResumeArgs>({
      queryFn: ({ id, actor }) => {
        const updated = mutateSubscription(id, (s) => ({
          ...s,
          status: 'active',
          pauseReason: undefined,
          lifecycle: [
            ...(s.lifecycle ?? []),
            {
              at: new Date().toISOString(),
              actor,
              action: 'resumed',
            },
          ],
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Subscription ${id} not found` } },
          });
        }
        pushActivity({
          id: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
          actor,
          kind: ACTIVITY_KIND.resume,
          targetClientId: updated.clientId,
          targetClientName: updated.clientName,
          note: 'Subscription resumed',
        });
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Subscription', id: arg.id },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Client', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    cancelSubscription: build.mutation<Subscription, CancelArgs>({
      queryFn: ({ id, reason, notes, actor }) => {
        const at = new Date().toISOString();
        const updated = mutateSubscription(id, (s) => ({
          ...s,
          status: 'cancelled',
          nextBillingDate: null,
          cancellation: { reason, notes, at },
          lifecycle: [
            ...(s.lifecycle ?? []),
            {
              at,
              actor,
              action: 'cancelled',
              cancelReason: reason,
              reason: notes,
            },
          ],
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Subscription ${id} not found` } },
          });
        }
        pushActivity({
          id: crypto.randomUUID(),
          timestamp: at,
          actor,
          kind: ACTIVITY_KIND.cancel,
          targetClientId: updated.clientId,
          targetClientName: updated.clientName,
          note: notes ? `Cancelled — ${notes}` : 'Subscription cancelled',
        });
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Subscription', id: arg.id },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Client', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useGetSubscriptionsQuery,
  usePauseSubscriptionMutation,
  useResumeSubscriptionMutation,
  useCancelSubscriptionMutation,
} = subscriptionsApi;
