import { baseApi } from '@/lib/api/baseApi';

/**
 * Standalone Stripe Payment Links (POST /api/v1/payment-links) — a genuine,
 * shareable Stripe-hosted checkout URL, not tied to any Company/Client
 * record already in BM. Distinct from the Invoice-based "send payment link"
 * step inside onboarding, which is pre-filled to one known customer.
 */

export interface CreatePaymentLinkArgs {
  productName: string;
  amountCents: number;
  currency?: string;
  recurringInterval?: 'day' | 'week' | 'month' | 'year';
}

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
