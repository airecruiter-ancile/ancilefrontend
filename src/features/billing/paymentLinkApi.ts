import { baseApi } from '@/lib/api/baseApi';

/**
 * Payment links (POST /api/v1/payment-links) — a Stripe Checkout page for
 * one client, on their Stripe customer, with an optional coupon already
 * applied. Single use and valid for 24 hours. Distinct from the
 * Invoice-based "send payment link" step inside onboarding.
 */

export type PackagePriceType = 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export type RecurringInterval = 'day' | 'week' | 'month' | 'year';

/** An existing, Stripe-synced Package at one of its cycles — the base price, card or bank. */
export interface CreatePackagePaymentLinkArgs {
  clientId: number;
  mode: 'package';
  packageId: string;
  priceType: PackagePriceType;
  couponId?: string;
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
}

export type CreatePaymentLinkArgs = CreatePackagePaymentLinkArgs | CreateCustomPaymentLinkArgs;

export interface PaymentLinkResult {
  id: string;
  url: string;
  /** ISO — 24 hours after the link was made. */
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

const paymentLinkApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    createPaymentLink: build.mutation<PaymentLinkResult, CreatePaymentLinkArgs>({
      query: (body) => ({ url: 'payment-links', method: 'POST', body }),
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

export const {
  useCreatePaymentLinkMutation,
  useGetPaymentLinkClientQuery,
  useGetCouponsQuery,
  useCreateCouponMutation,
} = paymentLinkApi;
