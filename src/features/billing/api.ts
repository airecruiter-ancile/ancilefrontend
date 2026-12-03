import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
import { baseApi, withLatency } from '@/lib/api/baseApi';
import { billingKpis, mutateWebhookEvent, webhookEvents } from '@/lib/api/mockDb';
import type {
  BillingKpis,
  Invoice,
  InvoiceStatus,
  RefundReason,
  WebhookEvent,
} from '@/types/domain';
import type { ListSort } from '@/components/SortSelect';

/**
 * Billing / Stripe surface. Invoice list, refund, retry-failed-payment, and
 * the webhook event log all hit the real backend (`ancilebackend`'s
 * BillingInvoicesController) — BM never talks to Stripe directly from the
 * browser either way (the constitution's PCI clause forbids it); the webhook
 * event log is enriched server-side by re-fetching each event from Stripe
 * live (BillingService.listRecentWebhookEvents), refunds resolve the
 * invoice's PaymentIntent from Stripe and call stripe.refunds.create, and a
 * retry re-attempts collection via stripe.invoices.pay, all server-side.
 *
 * KPIs and single-event webhook redelivery remain mock — no real backend
 * endpoint exists yet for either (BillingKpis has no backing DTO/controller;
 * a manual single-event webhook retry has no endpoint — only a daily batch
 * reconciliation job re-drives FAILED events automatically today).
 */

export interface InvoiceFilters {
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  status?: InvoiceStatus | 'all';
  clientId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface InvoicesPageResult {
  rows: Invoice[];
  page: number;
  totalPages: number;
  total: number;
}

export interface WebhookEventFilters {
  limit?: number;
}

export interface StripeWebhookEndpoint {
  id: string;
  url: string;
  description: string | null;
  status: 'enabled' | 'disabled';
  apiVersion: string | null;
  /** `['*']` means every event. */
  enabledEvents: string[];
  /** Posts to BM's own webhook receiver. */
  isBmEndpoint: boolean;
  /** Events BM handles that this destination isn't subscribed to. */
  missingHandledEvents: string[];
}

interface RefundArgs {
  invoiceId: string;
  amount: number;
  reason: RefundReason;
  notes?: string;
  actor: string;
}

// ---- Backend response shapes ------------------------------------------------

type BackendInvoiceStatus = 'PAID' | 'FAILED' | 'OPEN' | 'VOID' | 'REFUNDED' | 'PENDING_ACH';

interface BackendInvoiceRefund {
  amountCents: number;
  reason: string;
  notes: string | null;
  at: string;
  by: string;
}

interface BackendInvoice {
  id: string;
  clientId: string;
  clientName: string;
  amountCents: number;
  setupFeeCents: number | null;
  surchargeCents: number | null;
  currency: string;
  periodStart: string;
  periodEnd: string;
  issuedAt: string;
  status: BackendInvoiceStatus;
  stripePaymentIntentId: string | null;
  refund: BackendInvoiceRefund | null;
}

interface BackendPaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Matches WebhookEventDto (ancilebackend) field-for-field — no mapping needed. */
interface BackendWebhookEvent {
  id: string;
  type: string;
  receivedAt: string;
  status: 'delivered' | 'failed' | 'retrying';
  attemptCount: number;
  relatedInvoiceId?: string;
  relatedClientName?: string;
  message?: string;
}

const INVOICE_STATUS_MAP: Record<BackendInvoiceStatus, InvoiceStatus> = {
  PAID: 'paid',
  FAILED: 'failed',
  OPEN: 'open',
  VOID: 'void',
  REFUNDED: 'refunded',
  PENDING_ACH: 'pending_ach',
};

const INVOICE_STATUS_TO_BACKEND: Record<InvoiceStatus, BackendInvoiceStatus> = {
  paid: 'PAID',
  failed: 'FAILED',
  open: 'OPEN',
  void: 'VOID',
  refunded: 'REFUNDED',
  pending_ach: 'PENDING_ACH',
};

/** Only 'duplicate' has a real backend/Stripe equivalent — the rest are business-only reasons the backend simply doesn't forward to Stripe. */
const REFUND_REASON_TO_BACKEND: Record<RefundReason, string> = {
  duplicate: 'duplicate',
  service_not_delivered: 'service_not_delivered',
  client_request: 'client_request',
  error: 'error',
};

function toFrontendInvoice(raw: BackendInvoice): Invoice {
  return {
    id: raw.id,
    clientId: raw.clientId,
    clientName: raw.clientName,
    amount: raw.amountCents / 100,
    ...(raw.setupFeeCents !== null && { setupFee: raw.setupFeeCents / 100 }),
    ...(raw.surchargeCents !== null && { surcharge: raw.surchargeCents / 100 }),
    currency: 'USD',
    periodStart: raw.periodStart,
    periodEnd: raw.periodEnd,
    issuedAt: raw.issuedAt,
    status: INVOICE_STATUS_MAP[raw.status] ?? 'open',
    ...(raw.stripePaymentIntentId !== null && { stripePaymentIntentId: raw.stripePaymentIntentId }),
    ...(raw.refund && {
      refund: {
        amount: raw.refund.amountCents / 100,
        reason: (raw.refund.reason as RefundReason) || 'client_request',
        ...(raw.refund.notes !== null && { notes: raw.refund.notes }),
        at: raw.refund.at,
        actor: raw.refund.by,
      },
    }),
  };
}

interface RetryPaymentArgs {
  invoiceId: string;
}

interface RetryWebhookArgs {
  eventId: string;
}

const billingApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getBillingKpis: build.query<BillingKpis, void>({
      queryFn: () => withLatency({ ...billingKpis }),
      providesTags: [{ type: 'BillingKpis', id: 'CURRENT' }],
    }),

    getInvoices: build.query<InvoicesPageResult, InvoiceFilters | void>({
      query: (filters) => {
        const params = new URLSearchParams({ limit: String(filters?.pageSize ?? DEFAULT_PAGE_SIZE), page: String(filters?.page ?? 1) });
        if (filters?.status && filters.status !== 'all') {
          params.set('status', INVOICE_STATUS_TO_BACKEND[filters.status]);
        }
        if (filters?.clientId) params.set('clientId', filters.clientId);
        if (filters?.search) params.set('search', filters.search);
        if (filters?.sort) params.set('sort', filters.sort);
        return `billing/invoices?${params}`;
      },
      transformResponse: (raw: BackendPaginatedResponse<BackendInvoice>): InvoicesPageResult => ({
        rows: raw.data.map(toFrontendInvoice),
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((i) => ({ type: 'Invoice' as const, id: i.id })),
              { type: 'Invoice' as const, id: 'LIST' },
            ]
          : [{ type: 'Invoice' as const, id: 'LIST' }],
    }),

    getWebhookEvents: build.query<WebhookEvent[], WebhookEventFilters | void>({
      query: (filters) => `billing/webhook-events?limit=${filters?.limit ?? 5}`,
      transformResponse: (raw: BackendWebhookEvent[]) => raw,
      providesTags: (result) =>
        result
          ? [
              ...result.map((e) => ({ type: 'WebhookEvent' as const, id: e.id })),
              { type: 'WebhookEvent' as const, id: 'LIST' },
            ]
          : [{ type: 'WebhookEvent' as const, id: 'LIST' }],
    }),

    // Webhook destinations configured in Stripe (Settings' "Stripe webhooks"
    // card) — live from Stripe, not stored in BM.
    getStripeWebhookEndpoints: build.query<StripeWebhookEndpoint[], void>({
      query: () => 'billing/webhook-endpoints',
      // Refetched when the Stripe keys are changed in Settings.
      providesTags: [{ type: 'Settings', id: 'STRIPE_WEBHOOKS' }],
    }),

    refundInvoice: build.mutation<Invoice, RefundArgs>({
      query: ({ invoiceId, amount, reason, notes }) => ({
        url: `billing/invoices/${invoiceId}/refund`,
        method: 'POST',
        body: {
          amountCents: Math.round(amount * 100),
          reason: REFUND_REASON_TO_BACKEND[reason],
          ...(notes !== undefined && { notes }),
        },
      }),
      transformResponse: (raw: BackendInvoice) => toFrontendInvoice(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Invoice', id: arg.invoiceId },
        { type: 'Invoice', id: 'LIST' },
        { type: 'BillingKpis', id: 'CURRENT' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    // Real backend call — re-attempts payment on a FAILED invoice via Stripe
    // (BillingService.retryFailedPayment / StripeService.retryInvoicePayment).
    retryFailedPayment: build.mutation<Invoice, RetryPaymentArgs>({
      query: ({ invoiceId }) => ({
        url: `billing/invoices/${invoiceId}/retry`,
        method: 'POST',
      }),
      transformResponse: (raw: BackendInvoice) => toFrontendInvoice(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'Invoice', id: arg.invoiceId },
        { type: 'Invoice', id: 'LIST' },
        { type: 'WebhookEvent', id: 'LIST' },
        { type: 'BillingKpis', id: 'CURRENT' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    retryWebhookDelivery: build.mutation<WebhookEvent, RetryWebhookArgs>({
      queryFn: ({ eventId }) => {
        const target = webhookEvents.find((e) => e.id === eventId);
        if (!target) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Webhook event ${eventId} not found` } },
          });
        }
        if (target.status === 'delivered') {
          return Promise.resolve({
            error: {
              status: 400,
              data: { message: 'This event has already been delivered.' },
            },
          });
        }
        const updated = mutateWebhookEvent(eventId, (e) => ({
          ...e,
          status: 'delivered',
          attemptCount: e.attemptCount + 1,
          message: undefined,
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 500, data: { message: 'Retry failed to persist.' } },
          });
        }
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'WebhookEvent', id: arg.eventId },
        { type: 'WebhookEvent', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useGetBillingKpisQuery,
  useGetInvoicesQuery,
  useGetWebhookEventsQuery,
  useGetStripeWebhookEndpointsQuery,
  useRefundInvoiceMutation,
  useRetryFailedPaymentMutation,
  useRetryWebhookDeliveryMutation,
} = billingApi;

/**
 * The invoice PDF is a binary response (not the app's usual `{ data }` JSON
 * envelope). Plain authenticated fetch, mirroring how `features/audit/api.ts`'s
 * `exportAuditLog` already does one-off plain fetches outside RTK Query for
 * non-standard response shapes. Caller supplies the access token (from
 * `selectAccessToken`) since this lives outside the RTK Query lifecycle that
 * would otherwise inject it via `prepareHeaders`.
 */
export async function downloadInvoicePdf(
  accessToken: string | null,
  invoiceId: string,
): Promise<Blob> {
  const base = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
  const res = await fetch(`${base}/billing/invoices/${invoiceId}/pdf`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `Download failed (${res.status})`);
  }
  return res.blob();
}
