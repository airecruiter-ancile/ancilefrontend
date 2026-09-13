import { baseApi } from '@/lib/api/baseApi';
import type { BillingCycle, CancelReason, Subscription, SubscriptionStatus } from '@/types/domain';

/**
 * Subscription lifecycle endpoints — real backend (`ancilebackend`'s
 * SubscriptionController): list/get are plain reads; pause/resume/cancel
 * each call Stripe first (pause_collection / cancel), then update the local
 * row, so BM-initiated actions actually take effect on the real recurring
 * subscription instead of just flipping a local status flag.
 */

export interface SubscriptionListFilters {
  status?: SubscriptionStatus | 'all';
}

interface PauseArgs {
  id: string;
  reason: string;
  /** Prorated client credit (cents) for unused time in the current billing period — omitted means "pause with no credit." */
  refundAmountCents?: number;
}

export interface PausePreview {
  eligible: boolean;
  invoiceId: string | null;
  suggestedAmountCents: number;
  maxAmountCents: number;
}

interface ResumeArgs {
  id: string;
}

interface CancelArgs {
  id: string;
  reason: CancelReason;
  notes?: string;
}

interface ChangeNextBillingDateArgs {
  id: string;
  /** ISO date string. */
  nextBillingDate: string;
}

interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

type BackendSubscriptionStatus = 'PENDING' | 'ACTIVE' | 'PAUSED' | 'SUSPENDED' | 'CANCELLED' | 'EXPIRED';
type BackendBillingCycle = 'WEEKLY_ONLY' | 'MONTHLY_ONLY' | 'ANNUAL_ONLY' | 'BOTH';
type BackendCancelReason = 'CLIENT_REQUEST' | 'NON_PAYMENT' | 'BREACH_OF_TERMS' | 'OTHER';

interface BackendSubscriptionDto {
  id: string;
  subscriptionId: number;
  clientId: string;
  clientName: string;
  productOrPackage: string;
  planName: string;
  amount: number;
  billingCycle: BackendBillingCycle;
  status: BackendSubscriptionStatus;
  nextBillingDate: string | null;
  stripeSubscriptionId: string | null;
  pauseReason: string | null;
  cancellation: { reason: BackendCancelReason; notes: string | null; at: string } | null;
}

const STATUS_MAP: Record<BackendSubscriptionStatus, SubscriptionStatus> = {
  PENDING: 'pending',
  ACTIVE: 'active',
  PAUSED: 'paused',
  SUSPENDED: 'suspended',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
};

const BILLING_CYCLE_MAP: Record<BackendBillingCycle, BillingCycle> = {
  WEEKLY_ONLY: 'monthly', // no dedicated frontend "weekly" bucket yet — displayed via amount/nextBillingDate regardless
  MONTHLY_ONLY: 'monthly',
  ANNUAL_ONLY: 'annual',
  BOTH: 'monthly',
};

const CANCEL_REASON_TO_FRONTEND: Record<BackendCancelReason, CancelReason> = {
  CLIENT_REQUEST: 'client_request',
  NON_PAYMENT: 'non_payment',
  BREACH_OF_TERMS: 'breach_of_terms',
  OTHER: 'other',
};

const CANCEL_REASON_TO_BACKEND: Record<CancelReason, BackendCancelReason> = {
  client_request: 'CLIENT_REQUEST',
  non_payment: 'NON_PAYMENT',
  breach_of_terms: 'BREACH_OF_TERMS',
  other: 'OTHER',
};

function toFrontendSubscription(s: BackendSubscriptionDto): Subscription {
  return {
    id: s.id,
    subscriptionId: s.subscriptionId,
    clientId: s.clientId,
    clientName: s.clientName,
    productOrPackage: s.productOrPackage,
    planName: s.planName,
    amount: s.amount,
    billingCycle: BILLING_CYCLE_MAP[s.billingCycle],
    status: STATUS_MAP[s.status] ?? 'pending',
    nextBillingDate: s.nextBillingDate ? s.nextBillingDate.slice(0, 10) : null,
    stripeSubscriptionId: s.stripeSubscriptionId ?? undefined,
    pauseReason: s.pauseReason ?? undefined,
    ...(s.cancellation && {
      cancellation: {
        reason: CANCEL_REASON_TO_FRONTEND[s.cancellation.reason],
        notes: s.cancellation.notes ?? undefined,
        at: s.cancellation.at,
      },
    }),
  };
}

const subscriptionsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getSubscriptions: build.query<Subscription[], SubscriptionListFilters | void>({
      query: () => 'subscriptions?limit=10',
      transformResponse: (raw: PaginatedResponse<BackendSubscriptionDto>, _meta, filters) => {
        const mapped = raw.data.map(toFrontendSubscription);
        const status = (filters as SubscriptionListFilters | void)?.status;
        return !status || status === 'all' ? mapped : mapped.filter((s) => s.status === status);
      },
      providesTags: (result) =>
        result
          ? [
              ...result.map((s) => ({ type: 'Subscription' as const, id: s.id })),
              { type: 'Subscription' as const, id: 'LIST' },
            ]
          : [{ type: 'Subscription' as const, id: 'LIST' }],
    }),

    // Fetched fresh every time the Pause dialog opens — the suggested amount
    // decays every second it sits open, so it's deliberately not cached.
    getPausePreview: build.query<PausePreview, string>({
      query: (id) => `subscriptions/${id}/pause-preview`,
    }),

    pauseSubscription: build.mutation<Subscription, PauseArgs>({
      query: ({ id, reason, refundAmountCents }) => ({
        url: `subscriptions/${id}/pause`,
        method: 'PATCH',
        body: { reason, ...(refundAmountCents !== undefined && refundAmountCents > 0 && { refundAmountCents }) },
      }),
      transformResponse: (raw: BackendSubscriptionDto) => toFrontendSubscription(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Subscription', id: arg.id },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Client', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    resumeSubscription: build.mutation<Subscription, ResumeArgs>({
      query: ({ id }) => ({ url: `subscriptions/${id}/resume`, method: 'PATCH' }),
      transformResponse: (raw: BackendSubscriptionDto) => toFrontendSubscription(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Subscription', id: arg.id },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Client', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    cancelSubscription: build.mutation<Subscription, CancelArgs>({
      query: ({ id, reason, notes }) => ({
        url: `subscriptions/${id}/cancel`,
        method: 'PATCH',
        body: { reason: CANCEL_REASON_TO_BACKEND[reason], ...(notes !== undefined && { notes }) },
      }),
      transformResponse: (raw: BackendSubscriptionDto) => toFrontendSubscription(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Subscription', id: arg.id },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Client', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    changeNextBillingDate: build.mutation<Subscription, ChangeNextBillingDateArgs>({
      query: ({ id, nextBillingDate }) => ({
        url: `subscriptions/${id}/next-billing-date`,
        method: 'PATCH',
        body: { nextBillingDate },
      }),
      transformResponse: (raw: BackendSubscriptionDto) => toFrontendSubscription(raw),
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
  useGetPausePreviewQuery,
  usePauseSubscriptionMutation,
  useResumeSubscriptionMutation,
  useCancelSubscriptionMutation,
  useChangeNextBillingDateMutation,
} = subscriptionsApi;
