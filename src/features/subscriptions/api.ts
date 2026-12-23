import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import type {
  BillingCycle,
  CancelReason,
  PriceType,
  StripeMode,
  StripeModeFilter,
  Subscription,
  SubscriptionStatus,
} from '@/types/domain';
import type { ListSort } from '@/components/SortSelect';
import type { Coupon } from '@/features/billing/paymentLinkApi';

/**
 * Subscription lifecycle endpoints — real backend (`ancilebackend`'s
 * SubscriptionController): list/get are plain reads; pause/resume/cancel
 * each call Stripe first (pause_collection / cancel), then update the local
 * row, so BM-initiated actions actually take effect on the real recurring
 * subscription instead of just flipping a local status flag.
 */

export interface SubscriptionListFilters {
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  search?: string;
  /** One client's subscriptions (the client's uuid). */
  clientId?: string;
  status?: SubscriptionStatus | 'all';
  cycle?: BillingCycle | 'all';
  /** The Plan's PackageCategory.packageCategoryId, or 'all'. */
  packageCategoryId?: number | 'all';
  /** Created from, or last changed from, this source (ChangeSource), or 'all'. */
  source?: string;
  /** Stripe mode; unset = the mode of the Stripe key in use (the API's default). */
  stripeMode?: StripeModeFilter;
  /** Only the clients' open cancellation requests (ATS Funnl) staff haven't acted on yet. */
  cancellationRequested?: boolean;
  page?: number;
  pageSize?: number;
}

/** Inverse of STATUS_MAP below — 'payment_failed' is the backend's PAST_DUE
 * (a card renewal failed and Stripe is still retrying). Any status without a
 * backend equivalent would 400 against the backend's
 * `@IsEnum(SubscriptionStatus)` validator, so it's simply omitted
 * from the request rather than filtered at all. */
const STATUS_TO_BACKEND: Partial<Record<SubscriptionStatus, string>> = {
  pending: 'PENDING',
  active: 'ACTIVE',
  payment_failed: 'PAST_DUE',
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

/** Status breakdown backing SubscriptionsListPage's stat cards — across
 * every subscription matching the given search/cycle/packageCategoryId
 * filters, not just the current page, and independent of any status
 * filter (`GET subscriptions/stats`). */
export interface SubscriptionStats {
  total: number;
  active: number;
  pending: number;
  paused: number;
  paymentFailedOrSuspended: number;
  cancelled: number;
  /** The mode of the Stripe key in use — what the list shows by default
   * (absent from an older API). */
  activeStripeMode?: StripeMode;
}

export type SubscriptionStatsFilters = Pick<
  SubscriptionListFilters,
  'search' | 'cycle' | 'packageCategoryId' | 'source' | 'stripeMode'
>;

/** `GET subscriptions` query parameters — an 'all' filter is left out. */
export function subscriptionListParams(
  filters: SubscriptionListFilters | void,
): Record<string, string | number> {
  return {
    limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE,
    page: filters?.page ?? 1,
    ...(filters?.sort && { sort: filters.sort }),
    ...(filters?.search && { search: filters.search }),
    ...(filters?.clientId && { clientId: filters.clientId }),
    ...(filters?.status &&
      filters.status !== 'all' &&
      STATUS_TO_BACKEND[filters.status] && { status: STATUS_TO_BACKEND[filters.status] }),
    ...(filters?.cycle && filters.cycle !== 'all' && { cycle: filters.cycle }),
    ...(filters?.packageCategoryId !== undefined &&
      filters.packageCategoryId !== 'all' && { packageCategoryId: filters.packageCategoryId }),
    ...(filters?.source && filters.source !== 'all' && { source: filters.source }),
    ...(filters?.stripeMode && { stripeMode: filters.stripeMode }),
    ...(filters?.cancellationRequested && { cancellationRequested: 'true' }),
  };
}

/** `GET subscriptions/stats` query parameters — same filters as the list's, no status / page. */
export function subscriptionStatsParams(
  filters: SubscriptionStatsFilters | void,
): Record<string, string | number> {
  return {
    ...(filters?.search && { search: filters.search }),
    ...(filters?.cycle && filters.cycle !== 'all' && { cycle: filters.cycle }),
    ...(filters?.packageCategoryId !== undefined &&
      filters.packageCategoryId !== 'all' && { packageCategoryId: filters.packageCategoryId }),
    ...(filters?.source && filters.source !== 'all' && { source: filters.source }),
    ...(filters?.stripeMode && { stripeMode: filters.stripeMode }),
  };
}

interface PauseArgs {
  id: string;
  reason?: string;
}

/** subscription-cascading-cancellation.spec.md — which active Add-ons
 * cancelling a Main package would cascade to. `isMainPackage: false` (empty
 * `affectedAddOns`) for an Add-on subscription — cancelling one never
 * cascades. */
export interface CancellationImpact {
  isMainPackage: boolean;
  affectedAddOns: {
    id: string;
    planName: string;
    amount: number;
    billingCycle: BillingCycle;
  }[];
}

interface ResumeArgs {
  id: string;
}

/** Required only when the subscription's nextBillingDate is under 10 days
 * away — 'defer' (no charge, finalizes in 10 days), 'charge_and_credit'
 * (final cycle bills normally, finalizes 30 days after that), or 'reject'
 * (cancellation request rejected outright, subscription stays active with
 * no pending cancellation). The backend re-validates the notice-period
 * check itself regardless of what's sent. */
export type InsufficientNoticeAction = 'defer' | 'charge_and_credit' | 'reject';

interface CancelArgs {
  id: string;
  reason?: CancelReason;
  notes?: string;
  insufficientNoticeAction?: InsufficientNoticeAction;
  /** Only meaningful with insufficientNoticeAction 'charge_and_credit' —
   * overrides the default +30-day finalize date. ISO date string; must be
   * after the subscription's nextBillingDate (the backend re-validates). */
  finalizeCancellationAt?: string;
}

interface ChangeNextBillingDateArgs {
  id: string;
  /** ISO date string. */
  nextBillingDate: string;
}

/** Mirrors `CreateSubscriptionPayload`'s own PriceType→raw-BillingCycle
 * mapping (`clients/api.ts`, not exported from there) — deliberately
 * duplicated rather than imported across features, same small-duplication
 * precedent as `CYCLE_TO_PRICE_TYPE` on the backend. */
const PRICE_TYPE_TO_BACKEND_CYCLE: Record<PriceType, BackendBillingCycle> = {
  WEEKLY: 'WEEKLY_ONLY',
  MONTHLY: 'MONTHLY_ONLY',
  YEARLY: 'ANNUAL_ONLY',
};

interface UpdatePlanArgs {
  id: string;
  planId: string;
  /** Omit to keep the subscription's current billing cycle. */
  priceType?: PriceType;
}

/** Preview-only args — `intent` is never sent to the backend (the real
 * upgrade/downgrade decision is always resolved server-side from the real
 * prices, see UpdatePlanPreview's own doc comment below), but it IS part
 * of this query's RTK Query cache key. Without it, reopening the dialog
 * with the same subscription/plan/cycle but a different intent (Upgrade
 * then Downgrade, or vice versa) served the PREVIOUS intent's cached
 * response — confirmed live: closing an Upgrade preview and immediately
 * opening Downgrade on the same subscription rendered the stale Upgrade
 * breakdown ("Upgrade takes effect immediately", the old prorated amount)
 * under the Downgrade dialog's own header. Including `intent` here forces
 * RTK Query to treat the two as genuinely separate cache entries. */
interface UpdatePlanPreviewArgs extends UpdatePlanArgs {
  intent: 'upgrade' | 'downgrade';
}

/** Read-only preview for a Main-package plan/cycle change — commits
 * nothing, refetched on every plan/cycle selection change.
 * `kind: 'upgrade'` (target price >= current) is a real Stripe proration
 * preview — money moves today. `kind: 'downgrade'` (strictly cheaper) has
 * nothing to invoice now at all — deferred to `effectiveAt` via a Stripe
 * Subscription Schedule, no charge/credit until then. */
export type UpdatePlanPreview =
  | {
      kind: 'upgrade';
      currentAmountCents: number;
      newAmountCents: number;
      prorationAmountCents: number;
      currency: string;
      /** currentAmountCents/newAmountCents each already include a 3%
       * card-processing surcharge — these four fields split each one back
       * into its package price vs. the surcharge, so the dialog can show
       * staff/the client why the total is higher than the advertised
       * package price, same as the onboarding payment step already does.
       * Optional: older/not-yet-redeployed backends don't return them —
       * ChangePlanDialog derives the split locally from the total in that
       * case (see deriveSurchargeSplit in that file) rather than render
       * `$NaN`. */
      currentBaseCents?: number;
      currentSurchargeCents?: number;
      newBaseCents?: number;
      newSurchargeCents?: number;
      /** The two time-weighted components `prorationAmountCents` nets
       * together: a credit for unused time left on the current plan and a
       * charge for the new plan's remaining time in the period. Shown so
       * "Save & bill $X" is never a bare number — $X is NOT
       * newAmountCents-currentAmountCents (that ignores how much of the
       * billing period is already used); it's remainingTimeChargeCents
       * minus unusedTimeCreditCents, both prorated by Stripe. Optional for
       * the same older-backend reason as the fields above. */
      unusedTimeCreditCents?: number;
      remainingTimeChargeCents?: number;
      /** Day-level derivation of the two fields above, straight off
       * Stripe's own proration line period — lets the dialog spell out "29
       * of 31 days remaining" math instead of presenting
       * unusedTimeCreditCents/remainingTimeChargeCents as unexplained
       * numbers. Optional for the same older-backend reason as the fields
       * above, AND because Stripe's own period can in principle be absent
       * on a proration line — ChangePlanDialog shows the breakdown without
       * the day-count sentence when either is missing. */
      totalDaysInPeriod?: number;
      remainingDays?: number;
    }
  | {
      kind: 'downgrade';
      currentAmountCents: number;
      newAmountCents: number;
      currency: string;
      effectiveAt: string;
      currentBaseCents?: number;
      currentSurchargeCents?: number;
      newBaseCents?: number;
      newSurchargeCents?: number;
    };

interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

type BackendSubscriptionStatus =
  | 'PENDING'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'PAUSED'
  | 'SUSPENDED'
  | 'CANCELLED'
  | 'EXPIRED';
type BackendBillingCycle = 'WEEKLY_ONLY' | 'MONTHLY_ONLY' | 'ANNUAL_ONLY' | 'BOTH';
type BackendCancelReason = 'CLIENT_REQUEST' | 'NON_PAYMENT' | 'BREACH_OF_TERMS' | 'OTHER';

interface BackendSubscriptionDto {
  id: string;
  subscriptionId: number;
  onboardingRequestId: number;
  clientId: string;
  clientName: string;
  productOrPackage: string;
  planName: string;
  packageCategoryName: string | null;
  isMainPackage: boolean;
  amount: number;
  amountBreakdown?: Subscription['amountBreakdown'];
  billingCycle: BackendBillingCycle;
  status: BackendSubscriptionStatus;
  currentBillingDate: string | null;
  nextBillingDate: string | null;
  stripeSubscriptionId: string | null;
  /** Absent from an older API. */
  stripeMode?: StripeMode | null;
  paymentMethod?: Subscription['paymentMethod'];
  paymentMethodMissing?: boolean;
  pauseReason: string | null;
  cancellation: { reason: BackendCancelReason; notes: string | null; at: string } | null;
  pendingCancellation: {
    requestedAt: string;
    finalizeAt: string;
    deferralType: 'NOTICE_DEFERRED' | 'CHARGED_WITH_CREDIT';
  } | null;
  clientCancellationRequest?: { requestedAt: string; requestedBy: number | null } | null;
  pendingPause: { requestedAt: string; finalizeAt: string } | null;
  pendingPlanChange: {
    planName: string;
    billingCycle: BackendBillingCycle;
    effectiveAt: string;
  } | null;
  source?: string;
  lastChange?: {
    event: string;
    source: string | null;
    author?: string | null;
    at: string | null;
  } | null;
}

interface BackendCancellationImpact {
  isMainPackage: boolean;
  affectedAddOns: {
    id: string;
    planName: string;
    amount: number;
    billingCycle: BackendBillingCycle;
  }[];
}

const STATUS_MAP: Record<BackendSubscriptionStatus, SubscriptionStatus> = {
  PENDING: 'pending',
  ACTIVE: 'active',
  PAST_DUE: 'payment_failed',
  PAUSED: 'paused',
  SUSPENDED: 'suspended',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
};

const BILLING_CYCLE_MAP: Record<BackendBillingCycle, BillingCycle> = {
  WEEKLY_ONLY: 'weekly',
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

const DEFERRAL_TYPE_TO_FRONTEND: Record<
  'NOTICE_DEFERRED' | 'CHARGED_WITH_CREDIT',
  'notice_deferred' | 'charged_with_credit'
> = {
  NOTICE_DEFERRED: 'notice_deferred',
  CHARGED_WITH_CREDIT: 'charged_with_credit',
};

export function toFrontendSubscription(s: BackendSubscriptionDto): Subscription {
  return {
    id: s.id,
    subscriptionId: s.subscriptionId,
    onboardingRequestId: s.onboardingRequestId,
    clientId: s.clientId,
    clientName: s.clientName,
    productOrPackage: s.productOrPackage,
    planName: s.planName,
    packageCategoryName: s.packageCategoryName,
    isMainPackage: s.isMainPackage,
    amount: s.amount,
    ...(s.amountBreakdown && { amountBreakdown: s.amountBreakdown }),
    billingCycle: BILLING_CYCLE_MAP[s.billingCycle],
    status: STATUS_MAP[s.status] ?? 'pending',
    currentBillingDate: s.currentBillingDate ? s.currentBillingDate.slice(0, 10) : null,
    nextBillingDate: s.nextBillingDate ? s.nextBillingDate.slice(0, 10) : null,
    stripeSubscriptionId: s.stripeSubscriptionId ?? undefined,
    stripeMode: s.stripeMode ?? null,
    ...(s.paymentMethod && { paymentMethod: s.paymentMethod }),
    ...(s.paymentMethodMissing && { paymentMethodMissing: true }),
    pauseReason: s.pauseReason ?? undefined,
    ...(s.cancellation && {
      cancellation: {
        reason: CANCEL_REASON_TO_FRONTEND[s.cancellation.reason],
        notes: s.cancellation.notes ?? undefined,
        at: s.cancellation.at,
      },
    }),
    ...(s.pendingCancellation && {
      pendingCancellation: {
        requestedAt: s.pendingCancellation.requestedAt,
        finalizeAt: s.pendingCancellation.finalizeAt,
        deferralType: DEFERRAL_TYPE_TO_FRONTEND[s.pendingCancellation.deferralType],
      },
    }),
    ...(s.clientCancellationRequest && {
      clientCancellationRequest: { requestedAt: s.clientCancellationRequest.requestedAt },
    }),
    ...(s.pendingPause && {
      pendingPause: {
        requestedAt: s.pendingPause.requestedAt,
        finalizeAt: s.pendingPause.finalizeAt,
      },
    }),
    pendingPlanChange: s.pendingPlanChange && {
      planName: s.pendingPlanChange.planName,
      billingCycle: BILLING_CYCLE_MAP[s.pendingPlanChange.billingCycle],
      effectiveAt: s.pendingPlanChange.effectiveAt,
    },
    ...(s.source !== undefined && { source: s.source }),
    lastChange: s.lastChange ?? null,
  };
}

const subscriptionsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getSubscriptions: build.query<SubscriptionsPageResult, SubscriptionListFilters | void>({
      query: (filters) => ({ url: 'subscriptions', params: subscriptionListParams(filters) }),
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

    getSubscriptionStats: build.query<SubscriptionStats, SubscriptionStatsFilters | void>({
      query: (filters) => ({ url: 'subscriptions/stats', params: subscriptionStatsParams(filters) }),
      providesTags: [{ type: 'Subscription' as const, id: 'LIST' }],
    }),

    /** Minimal, unpaginated subscription list for cross-referencing "how many
     * active subscriptions does this package have" (PackagesPage.tsx) — a
     * real unpaginated backend route (`GET subscriptions/dropdown`,
     * 2026-09-22), not a padded `limit=100` on the paginated one.
     * Deliberately separate from `getSubscriptions` (the Subscriptions list
     * page's paginated query), same reasoning as getCompaniesDropdown. */
    getSubscriptionsForCounting: build.query<{ productOrPackage: string }[], void>({
      query: () => 'subscriptions/dropdown',
      providesTags: [{ type: 'Subscription' as const, id: 'LIST' }],
    }),

    // Mirrors the backend's own create() guard (one Client, one active Main
    // package at a time) — used by the onboarding wizard's Package step to
    // hide/disable Main packages up front for an "existing client" pick,
    // same role AddSubscriptionDialog.tsx's own hasActiveMainPackage already
    // plays on the Client detail page's "add a subscription" flow.
    getHasActiveMainPackage: build.query<boolean, string>({
      query: (clientId) => `subscriptions/by-client/${clientId}/active-main-package`,
    }),

    // Fetched every time the Cancel dialog opens (subscription-cascading-
    // cancellation.spec.md) — which active Add-on subscriptions cancelling
    // this one would cascade to. Empty/isMainPackage:false for an Add-on.
    getCancellationImpact: build.query<CancellationImpact, string>({
      query: (id) => `subscriptions/${id}/cancellation-impact`,
      transformResponse: (raw: BackendCancellationImpact): CancellationImpact => ({
        isMainPackage: raw.isMainPackage,
        affectedAddOns: raw.affectedAddOns.map((a) => ({
          id: a.id,
          planName: a.planName,
          amount: a.amount,
          billingCycle: BILLING_CYCLE_MAP[a.billingCycle],
        })),
      }),
    }),

    // "Link to Stripe" (a subscription migrated from ATS): every Stripe
    // subscription — live or ended — under the client's emails.
    getStripeLinkCandidates: build.query<StripeLinkCandidates, string>({
      query: (id) => `subscriptions/${id}/stripe-link-candidates`,
      providesTags: (_r, _e, id) => [{ type: 'Subscription', id: `stripe-link-${id}` }],
    }),

    linkSubscriptionToStripe: build.mutation<
      unknown,
      { id: string; stripeSubscriptionId: string; move?: boolean }
    >({
      query: ({ id, ...body }) => ({ url: `subscriptions/${id}/stripe-link`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Subscription', id: 'LIST' },
        { type: 'Subscription', id },
        { type: 'Subscription', id: `stripe-link-${id}` },
        { type: 'Client', id: 'LIST' },
      ],
    }),

    /** The one-time coupon on a subscription's next billing (none: `coupon` null). */
    getNextBillingCoupon: build.query<NextBillingCoupon, string>({
      query: (id) => `subscriptions/${id}/coupon`,
      providesTags: (_r, _e, id) => [{ type: 'Subscription', id: `coupon-${id}` }],
    }),
    applyNextBillingCoupon: build.mutation<NextBillingCoupon, { id: string; couponId: string }>({
      query: ({ id, couponId }) => ({
        url: `subscriptions/${id}/coupon`,
        method: 'POST',
        body: { couponId },
      }),
      invalidatesTags: (_r, _e, { id }) => [{ type: 'Subscription', id: `coupon-${id}` }],
    }),
    removeNextBillingCoupon: build.mutation<void, { id: string }>({
      query: ({ id }) => ({ url: `subscriptions/${id}/coupon`, method: 'DELETE' }),
      invalidatesTags: (_r, _e, { id }) => [{ type: 'Subscription', id: `coupon-${id}` }],
    }),

    unlinkSubscriptionFromStripe: build.mutation<unknown, { id: string }>({
      query: ({ id }) => ({ url: `subscriptions/${id}/stripe-unlink`, method: 'POST' }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Subscription', id: 'LIST' },
        { type: 'Subscription', id },
        { type: 'Subscription', id: `stripe-link-${id}` },
        { type: 'Client', id: 'LIST' },
      ],
    }),

    // "Sync with Stripe" — pulls every Stripe-linked subscription's current
    // status, plan and billed amount from Stripe (the account BM is connected
    // to) and corrects BM. Changes nothing in Stripe. `notInStripe`: linked
    // ids that aren't in that account (e.g. live ids, sandbox keys).
    syncSubscriptionsWithStripe: build.mutation<
      {
        statusCorrected: number;
        planCorrected: number;
        paymentMethodCorrected?: number;
        amountCorrected?: number;
        notInStripe?: number;
      },
      void
    >({
      query: () => ({ url: 'subscriptions/sync-stripe', method: 'POST' }),
      invalidatesTags: [
        { type: 'Subscription', id: 'LIST' },
        { type: 'Client', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    pauseSubscription: build.mutation<Subscription, PauseArgs>({
      query: ({ id, reason }) => ({
        url: `subscriptions/${id}/pause`,
        method: 'PATCH',
        body: { reason },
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
      query: ({ id, reason, notes, insufficientNoticeAction, finalizeCancellationAt }) => ({
        url: `subscriptions/${id}/cancel`,
        method: 'PATCH',
        body: {
          ...(reason !== undefined && { reason: CANCEL_REASON_TO_BACKEND[reason] }),
          ...(notes !== undefined && { notes }),
          ...(insufficientNoticeAction !== undefined && { insufficientNoticeAction }),
          ...(finalizeCancellationAt !== undefined && { finalizeCancellationAt }),
        },
      }),
      transformResponse: (raw: BackendSubscriptionDto) => toFrontendSubscription(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Subscription', id: arg.id },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Client', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    /** "Don't Cancel Subscription" — withdraws a scheduled cancellation (and
     * a Main package's Add-ons cancelling with it) before its date. */
    undoCancelSubscription: build.mutation<Subscription, { id: string }>({
      query: ({ id }) => ({ url: `subscriptions/${id}/undo-cancel`, method: 'PATCH' }),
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

    // Fetched fresh every time the Change Plan dialog opens or its plan/cycle
    // selection changes — mirrors getPausePreview's own "never cached"
    // convention. Commits nothing on Stripe.
    getUpdatePlanPreview: build.query<UpdatePlanPreview, UpdatePlanPreviewArgs>({
      // `intent` is deliberately excluded from the request itself — it only
      // exists to widen this query's cache key (see UpdatePlanPreviewArgs's
      // own doc comment).
      query: ({ id, planId, priceType }) => ({
        url: `subscriptions/${id}/update-plan-preview`,
        params: {
          planId,
          ...(priceType !== undefined && { billingCycle: PRICE_TYPE_TO_BACKEND_CYCLE[priceType] }),
        },
      }),
    }),

    updatePlan: build.mutation<Subscription, UpdatePlanArgs>({
      query: ({ id, planId, priceType }) => ({
        url: `subscriptions/${id}/update-plan`,
        method: 'PATCH',
        body: {
          planId,
          ...(priceType !== undefined && { billingCycle: PRICE_TYPE_TO_BACKEND_CYCLE[priceType] }),
        },
      }),
      transformResponse: (raw: BackendSubscriptionDto) => toFrontendSubscription(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Subscription', id: arg.id },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Client', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    // BRD §7.2 — cancels an already-scheduled downgrade before it takes
    // effect: releases the Stripe Subscription Schedule and clears
    // pendingPlanChange*, leaving the subscription's current plan/price
    // untouched. Backend: subscription.service.ts's revertScheduledDowngrade().
    revertScheduledDowngrade: build.mutation<Subscription, { id: string }>({
      query: ({ id }) => ({ url: `subscriptions/${id}/revert-downgrade`, method: 'PATCH' }),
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
  useGetSubscriptionStatsQuery,
  useGetSubscriptionsForCountingQuery,
  useGetHasActiveMainPackageQuery,
  useGetCancellationImpactQuery,
  useSyncSubscriptionsWithStripeMutation,
  useGetStripeLinkCandidatesQuery,
  useLinkSubscriptionToStripeMutation,
  useUnlinkSubscriptionFromStripeMutation,
  usePauseSubscriptionMutation,
  useResumeSubscriptionMutation,
  useCancelSubscriptionMutation,
  useUndoCancelSubscriptionMutation,
  useChangeNextBillingDateMutation,
  useGetUpdatePlanPreviewQuery,
  useUpdatePlanMutation,
  useRevertScheduledDowngradeMutation,
  useGetNextBillingCouponQuery,
  useApplyNextBillingCouponMutation,
  useRemoveNextBillingCouponMutation,
} = subscriptionsApi;

/** A subscription's next-billing coupon — Stripe takes it off that one charge only. */
export interface NextBillingCoupon {
  subscriptionId: number;
  nextBillingDate: string | null;
  coupon: Coupon | null;
  /** The next invoice as Stripe would bill it now (cents) — null when it can't preview it. */
  nextInvoice: {
    subtotalCents: number;
    discountCents: number;
    totalCents: number;
    currency: string;
  } | null;
}

/** One Stripe subscription a migrated subscription can be linked to. */
export interface StripeLinkCandidate {
  stripeSubscriptionId: string;
  stripeCustomerId: string;
  /** Stripe's status: active, past_due, canceled, … */
  status: string;
  startDate: string;
  canceledAt: string | null;
  currentPeriodEnd: string | null;
  amount: number;
  currency: string;
  interval: string | null;
  paymentMethodType: string | null;
  /** This subscription's own current link. */
  current: boolean;
  /** Another BM subscription that has it already. */
  linkedTo: { subscriptionId: string; clientName: string } | null;
  /** Another BM client that has its Stripe customer. */
  customerLinkedTo: string | null;
}

export interface StripeLinkCandidates {
  emails: string[];
  linkedStripeSubscriptionId: string | null;
  candidates: StripeLinkCandidate[];
}
