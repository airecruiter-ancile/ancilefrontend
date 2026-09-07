import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  billingKpis,
  invoices,
  mutateInvoice,
  mutateWebhookEvent,
  pushActivity,
  pushWebhookEvent,
  webhookEvents,
} from '@/lib/api/mockDb';
import { formatDate } from '@/lib/format';
import type {
  BillingKpis,
  Invoice,
  InvoiceStatus,
  RefundReason,
  WebhookDeliveryStatus,
  WebhookEvent,
} from '@/types/domain';

/**
 * Billing / Stripe surface. Invoice list + refund hit the real backend
 * (`ancilebackend`'s BillingInvoicesController, backed by `SubscriptionInvoice`
 * — recurring-billing-cycle-2-onward rows written by StripeWebhookProcessor).
 * KPIs, the webhook event log, and payment/webhook retry remain mock —
 * BM never talks to Stripe directly from the browser either way (the
 * constitution's PCI clause forbids it); refunds proxy through the backend,
 * which resolves the invoice's PaymentIntent from Stripe and calls
 * stripe.refunds.create server-side.
 */

export interface InvoiceFilters {
  status?: InvoiceStatus | 'all';
  clientId?: string;
  search?: string;
}

export interface WebhookEventFilters {
  status?: WebhookDeliveryStatus | 'all';
  limit?: number;
}

interface RefundArgs {
  invoiceId: string;
  amount: number;
  reason: RefundReason;
  notes?: string;
  actor: string;
}

// ---- Backend response shapes ------------------------------------------------

type BackendInvoiceStatus = 'PAID' | 'FAILED' | 'OPEN' | 'VOID' | 'REFUNDED';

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

const INVOICE_STATUS_MAP: Record<BackendInvoiceStatus, InvoiceStatus> = {
  PAID: 'paid',
  FAILED: 'failed',
  OPEN: 'open',
  VOID: 'void',
  REFUNDED: 'refunded',
};

const INVOICE_STATUS_TO_BACKEND: Record<InvoiceStatus, BackendInvoiceStatus> = {
  paid: 'PAID',
  failed: 'FAILED',
  open: 'OPEN',
  void: 'VOID',
  refunded: 'REFUNDED',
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
    currency: 'USD',
    period: `${formatDate(raw.periodStart, 'dd MMM')} – ${formatDate(raw.periodEnd, 'dd MMM yyyy')}`,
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
  actor: string;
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

    getInvoices: build.query<Invoice[], InvoiceFilters | void>({
      query: (filters) => {
        const params = new URLSearchParams({ limit: '10' });
        if (filters?.status && filters.status !== 'all') {
          params.set('status', INVOICE_STATUS_TO_BACKEND[filters.status]);
        }
        if (filters?.clientId) params.set('clientId', filters.clientId);
        if (filters?.search) params.set('search', filters.search);
        return `billing/invoices?${params}`;
      },
      transformResponse: (raw: BackendPaginatedResponse<BackendInvoice>) => raw.data.map(toFrontendInvoice),
      providesTags: (result) =>
        result
          ? [
              ...result.map((i) => ({ type: 'Invoice' as const, id: i.id })),
              { type: 'Invoice' as const, id: 'LIST' },
            ]
          : [{ type: 'Invoice' as const, id: 'LIST' }],
    }),

    getWebhookEvents: build.query<WebhookEvent[], WebhookEventFilters | void>({
      queryFn: (filters) => {
        const status = filters?.status;
        const rows =
          !status || status === 'all'
            ? webhookEvents
            : webhookEvents.filter((e) => e.status === status);
        const limited =
          typeof filters?.limit === 'number' ? rows.slice(0, filters.limit) : rows;
        return withLatency([...limited]);
      },
      providesTags: (result) =>
        result
          ? [
              ...result.map((e) => ({ type: 'WebhookEvent' as const, id: e.id })),
              { type: 'WebhookEvent' as const, id: 'LIST' },
            ]
          : [{ type: 'WebhookEvent' as const, id: 'LIST' }],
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

    retryFailedPayment: build.mutation<Invoice, RetryPaymentArgs>({
      queryFn: ({ invoiceId, actor }) => {
        const target = invoices.find((i) => i.id === invoiceId);
        if (!target) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Invoice ${invoiceId} not found` } },
          });
        }
        if (target.status !== 'failed') {
          return Promise.resolve({
            error: {
              status: 400,
              data: { message: 'Only failed invoices can be retried.' },
            },
          });
        }
        const at = new Date().toISOString();
        const updated = mutateInvoice(invoiceId, (i) => ({
          ...i,
          status: 'paid',
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 500, data: { message: 'Retry failed to persist.' } },
          });
        }
        pushActivity({
          id: crypto.randomUUID(),
          timestamp: at,
          actor,
          kind: 'payment.succeeded',
          targetClientId: updated.clientId,
          targetClientName: updated.clientName,
          note: `Retry succeeded for ${updated.id}`,
        });
        pushWebhookEvent({
          id: `evt_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
          type: 'invoice.payment_succeeded',
          receivedAt: at,
          status: 'delivered',
          attemptCount: 1,
          relatedInvoiceId: updated.id,
          relatedClientName: updated.clientName,
        });
        return withLatency(updated);
      },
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
  useRefundInvoiceMutation,
  useRetryFailedPaymentMutation,
  useRetryWebhookDeliveryMutation,
} = billingApi;
