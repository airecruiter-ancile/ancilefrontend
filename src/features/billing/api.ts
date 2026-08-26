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
import type {
  BillingKpis,
  Invoice,
  InvoiceStatus,
  RefundReason,
  WebhookDeliveryStatus,
  WebhookEvent,
} from '@/types/domain';

/**
 * Billing / Stripe surface. Read model = KPIs + invoice list + webhook event
 * log. Writes = refund an invoice, retry a failed payment, retry a failed
 * webhook delivery. In Phase 2 all three writes proxy to Stripe on the
 * backend (BM never talks to Stripe directly from the browser — the
 * constitution's PCI clause forbids it).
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
      queryFn: (filters) => {
        const status = filters?.status;
        const clientId = filters?.clientId;
        const search = filters?.search?.trim().toLowerCase() ?? '';
        const rows = invoices.filter((inv) => {
          if (status && status !== 'all' && inv.status !== status) return false;
          if (clientId && inv.clientId !== clientId) return false;
          if (search) {
            return (
              inv.id.toLowerCase().includes(search) ||
              inv.clientName.toLowerCase().includes(search)
            );
          }
          return true;
        });
        return withLatency([...rows]);
      },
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
      queryFn: ({ invoiceId, amount, reason, notes, actor }) => {
        const target = invoices.find((i) => i.id === invoiceId);
        if (!target) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Invoice ${invoiceId} not found` } },
          });
        }
        if (target.status !== 'paid') {
          return Promise.resolve({
            error: {
              status: 400,
              data: { message: 'Only paid invoices can be refunded.' },
            },
          });
        }
        if (amount > target.amount) {
          return Promise.resolve({
            error: {
              status: 400,
              data: { message: 'Refund amount cannot exceed the invoice total.' },
            },
          });
        }
        const at = new Date().toISOString();
        const updated = mutateInvoice(invoiceId, (i) => ({
          ...i,
          status: 'refunded',
          refund: { amount, reason, notes, at, actor },
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 500, data: { message: 'Refund failed to persist.' } },
          });
        }
        pushActivity({
          id: crypto.randomUUID(),
          timestamp: at,
          actor,
          kind: 'payment.refunded',
          targetClientId: updated.clientId,
          targetClientName: updated.clientName,
          note: `Refunded ${updated.id} — ${reason}`,
        });
        return withLatency(updated);
      },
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
