import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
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
  search?: string;
  status?: SubscriptionStatus | 'all';
  cycle?: BillingCycle | 'all';
  page?: number;
  pageSize?: number;
}

/** Inverse of STATUS_MAP below — 'payment_failed' has no backend equivalent
 * (STATUS_MAP never actually produces it from real data either) and is
 * deliberately left unmapped: sending it as-is would 400 against the
 * backend's `@IsEnum(SubscriptionStatus)` validator, so it's simply omitted
 * from the request rather than filtered at all. */
const STATUS_TO_BACKEND: Partial<Record<SubscriptionStatus, string>> = {
  pending: 'PENDING',
  active: 'ACTIVE',
  paused: 'PAUSED',
  suspended: 'SUSPENDED',
  cancelled: 'CANCELLED',
  expired: 'EXPIRED',
};

export interface SubscriptionsPageResult {
  rows: Subscription[];
  page: number;
  totalPages: number;
  total: number;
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
    getSubscriptions: build.query<SubscriptionsPageResult, SubscriptionListFilters | void>({
      query: (filters) => ({
        url: 'subscriptions',
        params: {
          limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE,
          page: filters?.page ?? 1,
          ...(filters?.search && { search: filters.search }),
          ...(filters?.status &&
            filters.status !== 'all' &&
            STATUS_TO_BACKEND[filters.status] && { status: STATUS_TO_BACKEND[filters.status] }),
          ...(filters?.cycle && filters.cycle !== 'all' && { cycle: filters.cycle }),
        },
      }),
      transformResponse: (raw: PaginatedResponse<BackendSubscriptionDto>): SubscriptionsPageResult => ({
        rows: raw.data.map(toFrontendSubscription),
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((s) => ({ type: 'Subscription' as const, id: s.id })),
              { type: 'Subscription' as const, id: 'LIST' },
            ]
          : [{ type: 'Subscription' as const, id: 'LIST' }],
    }),

    /** Minimal, unpaginated subscription list for cross-referencing "how many
     * active subscriptions does this package have" (PackagesPage.tsx) —
     * deliberately separate from `getSubscriptions` (the Subscriptions list
     * page's paginated query), same reasoning as getCompaniesDropdown. */
    getSubscriptionsForCounting: build.query<{ productOrPackage: string }[], void>({
      query: () => 'subscriptions?limit=100',
      transformResponse: (raw: PaginatedResponse<BackendSubscriptionDto>) =>
        raw.data.map((s) => ({ productOrPackage: s.productOrPackage })),
      providesTags: [{ type: 'Subscription' as const, id: 'LIST' }],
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
  useGetSubscriptionsForCountingQuery,
  useGetPausePreviewQuery,
  usePauseSubscriptionMutation,
  useResumeSubscriptionMutation,
  useCancelSubscriptionMutation,
  useChangeNextBillingDateMutation,
} = subscriptionsApi;
