import { REFUND_REASON_TO_BACKEND } from '@/features/billing/api';
import { baseApi } from '@/lib/api/baseApi';
import { authFetch } from '@/lib/auth/tokenManager';
import type { RefundReason } from '@/types/domain';

/**
 * Payment links (POST /api/v1/payment-links) — a Stripe Checkout page for
 * one client, on their Stripe customer, with an optional coupon already
 * applied. Single use, valid 30 minutes to 24 hours (Stripe's limits).
 * Distinct from the Invoice-based "send payment link" step inside
 * onboarding. Each link made is recorded — the client page's Payment Links
 * tab lists them (GET payment-links/clients/{clientId}/links).
 */

export type PackagePriceType = 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export type RecurringInterval = 'day' | 'week' | 'month' | 'year';

/** How long a link works, in minutes — the range Stripe allows a checkout. */
export const LINK_EXPIRY_OPTIONS = [
  { minutes: 30, label: '30 minutes' },
  { minutes: 60, label: '1 hour' },
  { minutes: 120, label: '2 hours' },
  { minutes: 360, label: '6 hours' },
  { minutes: 720, label: '12 hours' },
  { minutes: 1440, label: '24 hours' },
] as const;
export type LinkExpiryMinutes = (typeof LINK_EXPIRY_OPTIONS)[number]['minutes'];
export const DEFAULT_LINK_EXPIRY: LinkExpiryMinutes = 1440;

/** "24 hours", "30 minutes" — a link's lifetime as the expiry picker words it. */
export function linkExpiryLabel(minutes: number): string {
  const option = LINK_EXPIRY_OPTIONS.find((o) => o.minutes === minutes);
  if (option) return option.label;
  if (minutes % 60 === 0) return `${minutes / 60} hour${minutes === 60 ? '' : 's'}`;
  return `${minutes} minutes`;
}

/** An existing, Stripe-synced Package at one of its cycles — the base price, card or bank. */
export interface CreatePackagePaymentLinkArgs {
  clientId: number;
  mode: 'package';
  packageId: string;
  priceType: PackagePriceType;
  couponId?: string;
  expiresInMinutes?: LinkExpiryMinutes;
}

export interface PaymentLinkItem {
  description: string;
  /** Unit price in cents. */
  amountCents: number;
  quantity: number;
}

/** Line items with their own amounts, one-time or recurring. */
export interface CreateCustomPaymentLinkArgs {
  clientId: number;
  mode: 'custom';
  items: PaymentLinkItem[];
  currency?: string;
  recurringInterval?: RecurringInterval;
  couponId?: string;
  expiresInMinutes?: LinkExpiryMinutes;
}

export type CreatePaymentLinkArgs = CreatePackagePaymentLinkArgs | CreateCustomPaymentLinkArgs;

export interface PaymentLinkResult {
  id: string;
  url: string;
  /** ISO — when the link stops working (the expiry picked). */
  expiresAt: string;
  clientId: number;
  /** Where Stripe sends the invoice. */
  billingEmail: string;
  /** Stripe's total due at checkout, coupon applied. */
  amountDueCents: number | null;
}

export type CouponDuration = 'once' | 'repeating' | 'forever';

export interface Coupon {
  id: string;
  name: string | null;
  percentOff: number | null;
  amountOffCents: number | null;
  currency: string | null;
  duration: CouponDuration;
  durationInMonths: number | null;
}

export type CreateCouponArgs = {
  name: string;
  duration: CouponDuration;
  durationInMonths?: number;
} & ({ percentOff: number } | { amountOffCents: number; currency: string });

export interface PaymentLinkClient {
  clientId: number;
  clientName: string;
  companyName: string;
  billingEmail: string | null;
  /** Categories of the client's current packages — empty: any package. */
  packageCategoryIds: number[];
}

/**
 * OPEN — can still be paid; PROCESSING — paid by bank (ACH), settling;
 * PAID; EXPIRED — not paid in time.
 */
export type PaymentLinkStatus = 'OPEN' | 'PROCESSING' | 'PAID' | 'EXPIRED';

/** One recorded payment link, as Stripe has it now. */
export interface PaymentLinkListItem {
  id: string;
  paymentLinkId: number;
  kind: 'PACKAGE' | 'CUSTOM';
  /** The package's name, or the custom items. */
  description: string;
  priceType: PackagePriceType | null;
  recurringInterval: RecurringInterval | null;
  currency: string;
  amountDueCents: number | null;
  couponId: string | null;
  billingEmail: string;
  status: PaymentLinkStatus;
  /** The link — only while it can still be paid. */
  url: string | null;
  expiresAt: string;
  expiresInMinutes: number;
  paidAt: string | null;
  createdAt: string;
  createdBy: { id: string; name: string } | null;
  /** The invoice Stripe issued for the payment. */
  invoice: {
    stripeInvoiceId: string;
    number: string | null;
    hostedUrl: string | null;
    /** Stripe emailed it (the payment went through). */
    sent: boolean;
    /** The BM invoice (client page → Billing), once recorded. */
    paymentsInvoiceId: string | null;
    paymentsInvoiceNumber: string | null;
  } | null;
  /** A refund staff issued against its Stripe invoice (one with no BM invoice). */
  refund: { amountCents: number; reason: string; notes: string | null; at: string; by: string } | null;
  /** The BM subscription the payment started. */
  subscription: { subscriptionId: number; status: string } | null;
  stripeMode: 'live' | 'test';
}

export interface PaymentLinksPage {
  rows: PaymentLinkListItem[];
  page: number;
  totalPages: number;
  total: number;
}

const paymentLinkApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    createPaymentLink: build.mutation<PaymentLinkResult, CreatePaymentLinkArgs>({
      query: (body) => ({ url: 'payment-links', method: 'POST', body }),
      invalidatesTags: [{ type: 'Invoice', id: 'PAYMENT_LINKS' }],
    }),
    getClientPaymentLinks: build.query<
      PaymentLinksPage,
      { clientId: number; page: number; pageSize: number }
    >({
      query: ({ clientId, page, pageSize }) =>
        `payment-links/clients/${clientId}/links?page=${page}&limit=${pageSize}`,
      transformResponse: (raw: {
        data: PaymentLinkListItem[];
        page: number;
        totalPages: number;
        total: number;
      }): PaymentLinksPage => ({
        rows: raw.data,
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: [{ type: 'Invoice', id: 'PAYMENT_LINKS' }],
    }),
    // A paid link's Stripe invoice (no BM invoice — a one-time link): email it / refund it.
    sendPaymentLinkInvoice: build.mutation<{ sentTo: string[] }, string>({
      query: (id) => ({ url: `payment-links/${id}/invoice/send`, method: 'POST' }),
    }),
    refundPaymentLinkInvoice: build.mutation<
      void,
      { id: string; amount: number; reason: RefundReason; notes?: string }
    >({
      query: ({ id, amount, reason, notes }) => ({
        url: `payment-links/${id}/refund`,
        method: 'POST',
        body: {
          amountCents: Math.round(amount * 100),
          reason: REFUND_REASON_TO_BACKEND[reason],
          ...(notes ? { notes } : {}),
        },
      }),
      invalidatesTags: [{ type: 'Invoice', id: 'PAYMENT_LINKS' }],
    }),
    getPaymentLinkClient: build.query<PaymentLinkClient, number>({
      query: (clientId) => `payment-links/clients/${clientId}`,
    }),
    getCoupons: build.query<Coupon[], void>({
      query: () => 'payment-links/coupons',
      providesTags: [{ type: 'Invoice', id: 'COUPONS' }],
    }),
    createCoupon: build.mutation<Coupon, CreateCouponArgs>({
      query: (body) => ({ url: 'payment-links/coupons', method: 'POST', body }),
      invalidatesTags: [{ type: 'Invoice', id: 'COUPONS' }],
    }),
  }),
});

/** A paid link's Stripe invoice PDF (no envelope — `authFetch` adds the token and DPoP proof). */
export async function downloadPaymentLinkInvoicePdf(id: string): Promise<Blob> {
  const base = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
  const res = await authFetch(`${base}/payment-links/${id}/invoice/pdf`);
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `Download failed (${res.status})`);
  }
  return res.blob();
}

export const {
  useSendPaymentLinkInvoiceMutation,
  useRefundPaymentLinkInvoiceMutation,
  useCreatePaymentLinkMutation,
  useGetClientPaymentLinksQuery,
  useGetPaymentLinkClientQuery,
  useGetCouponsQuery,
  useCreateCouponMutation,
} = paymentLinkApi;
