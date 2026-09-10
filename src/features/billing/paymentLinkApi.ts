import { baseApi } from '@/lib/api/baseApi';

/**
 * Standalone Stripe Payment Links (POST /api/v1/payment-links) — a genuine,
 * shareable Stripe-hosted checkout URL, not tied to any Company/Client
 * record already in BM. Distinct from the Invoice-based "send payment link"
 * step inside onboarding, which is pre-filled to one known customer.
 */

/** An existing, already Stripe-synced catalog Package, priced at one of its
 * real cycles — reuses the real Product/Price instead of an ad-hoc one-off. */
export interface CreatePackagePaymentLinkArgs {
  mode: 'package';
  packageId: string;
  priceType: 'WEEKLY' | 'MONTHLY' | 'YEARLY';
}

/** A one-off amount not tied to any catalog Package (e.g. "Onboarding fee"). */
export interface CreateCustomPaymentLinkArgs {
  mode: 'custom';
  productName: string;
  amountCents: number;
  currency?: string;
  recurringInterval?: 'day' | 'week' | 'month' | 'year';
}

export type CreatePaymentLinkArgs = CreatePackagePaymentLinkArgs | CreateCustomPaymentLinkArgs;

export interface PaymentLinkResult {
  id: string;
  url: string;
}

const paymentLinkApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    createPaymentLink: build.mutation<PaymentLinkResult, CreatePaymentLinkArgs>({
      query: (body) => ({ url: 'payment-links', method: 'POST', body }),
    }),
  }),
});

export const { useCreatePaymentLinkMutation } = paymentLinkApi;
