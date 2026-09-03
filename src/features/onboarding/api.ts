import { baseApi } from '@/lib/api/baseApi';
import type { SavedPaymentMethod } from './types';

// ---- Arg types for each onboarding step ------------------------------------

export interface CreateCustomerArgs {
  name: string;
  primaryContactName: string;
  primaryEmail: string;
  registrationNumber?: string;
  jobTitle?: string;
  phone?: string;
  address?: string;
  industry?: string;
  companySize?: string;
}

export interface SubmitPlanArgs {
  customerId: string;
  planId: string;
  billingCycle: 'WEEKLY' | 'MONTHLY' | 'ANNUAL';
  firstBillingDate: string;
  billingEmail: string;
  planNotes?: string;
}

export interface SubmitBillingArgs {
  customerId: string;
  billingEmail: string;
  billingNotes?: string;
}

export interface PaymentIntentResult {
  clientSecret: string;
  amount: number;
  currency: string;
}

export interface PaymentLinkResult {
  invoiceId: string;
  hostedInvoiceUrl: string;
}

export interface SubmitFormsArgs {
  customerId: string;
  formResponses: {
    productId: string;
    responses: Record<string, unknown>;
  }[];
}

export interface SubmitUsersArgs {
  customerId: string;
  users: {
    email: string;
    name: string;
    isPrimary?: boolean;
  }[];
}

// ---- API slice --------------------------------------------------------------

const onboardingApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    /** Step 1 — create the customer record (DRAFT status). Returns the new customer ID. */
    createOnboardingCustomer: build.mutation<{ id: string }, CreateCustomerArgs>({
      query: (body) => ({ url: 'onboarding/customers', method: 'POST', body }),
    }),

    /** Step 3+4 — plan selection is submitted together with billing at the billing step. */
    submitOnboardingPlan: build.mutation<unknown, SubmitPlanArgs>({
      query: ({ customerId, ...body }) => ({
        url: `onboarding/${customerId}/billing`,
        method: 'PUT',
        body,
      }),
    }),

    /** Step 4 — billing contact details. */
    submitOnboardingBilling: build.mutation<unknown, SubmitBillingArgs>({
      query: ({ customerId, ...body }) => ({
        url: `onboarding/${customerId}/billing`,
        method: 'PUT',
        body,
      }),
    }),

    /** Step 5 — records payment; optionally saves PM id as default card on the Stripe Customer. */
    recordOnboardingPayment: build.mutation<unknown, { customerId: string; paymentMethodId?: string }>({
      query: ({ customerId, paymentMethodId }) => ({
        url: `onboarding/${customerId}/payment`,
        method: 'PUT',
        body: paymentMethodId ? { paymentMethodId } : {},
      }),
      // A submitted paymentMethodId means a card was just saved on the Stripe
      // Customer — without this, getSavedPaymentMethods keeps serving its
      // stale (pre-save) cached result if the admin navigates back to the
      // Payment step in the same session, and the saved-card picker never
      // appears.
      invalidatesTags: (_result, _error, { customerId, paymentMethodId }) =>
        paymentMethodId ? [{ type: 'Client' as const, id: `pm-${customerId}` }] : [],
    }),

    /** Step 5a — creates a Stripe PaymentIntent; returns clientSecret for Stripe.js. */
    createPaymentIntent: build.mutation<PaymentIntentResult, { customerId: string }>({
      query: ({ customerId }) => ({
        url: `onboarding/${customerId}/payment-intent`,
        method: 'POST',
      }),
    }),

    /**
     * Step 5a (save-card) — creates a Stripe SetupIntent; confirming it
     * client-side (stripe.confirmSetup) saves a new card to the Customer
     * independent of any subsequent charge, so a declined payment right
     * after doesn't lose the card the admin just entered.
     */
    createSetupIntent: build.mutation<{ clientSecret: string }, { customerId: string }>({
      query: ({ customerId }) => ({
        url: `onboarding/${customerId}/setup-intent`,
        method: 'POST',
      }),
    }),

    /** Step 5 — lists saved Stripe card PMs for the customer (display metadata only). */
    getSavedPaymentMethods: build.query<SavedPaymentMethod[], { customerId: string }>({
      query: ({ customerId }) => `onboarding/${customerId}/payment-methods`,
      providesTags: (_r, _e, { customerId }) => [
        { type: 'Client' as const, id: `pm-${customerId}` },
      ],
    }),

    /** Step 5b — creates and emails a Stripe Invoice; returns hostedInvoiceUrl. */
    sendPaymentLink: build.mutation<PaymentLinkResult, { customerId: string }>({
      query: ({ customerId }) => ({
        url: `onboarding/${customerId}/send-payment-link`,
        method: 'POST',
      }),
    }),

    /** Step 6 — product-specific onboarding form answers. */
    submitOnboardingForms: build.mutation<unknown, SubmitFormsArgs>({
      query: ({ customerId, formResponses }) => ({
        url: `onboarding/${customerId}/forms`,
        method: 'PUT',
        body: { formResponses },
      }),
    }),

    /**
     * Step 7 (bulk) — invite client users for the customer's tenant. Writes
     * the same `ClientUser` rows `OnboardingService.activate()` requires at
     * least one of (delegates server-side to `CustomerService.addUsers`).
     * The onboarding wizard's own "Add" flow uses `addOnboardingUser`
     * (below) instead — the bulk endpoint now rejects re-submitting an
     * already-saved email as a 409, so it can't be used for incremental adds.
     */
    submitOnboardingUsers: build.mutation<unknown, SubmitUsersArgs>({
      query: ({ customerId, users }) => ({
        url: `onboarding/${customerId}/users`,
        method: 'PUT',
        body: { users },
      }),
    }),

    /**
     * Step 7 (incremental) — adds exactly one client user per call, used by
     * the wizard's Add button. 409 USER_ALREADY_EXISTS if that email is
     * already on this customer.
     */
    addOnboardingUser: build.mutation<
      { id: string },
      { customerId: string; email: string; name: string; isPrimary?: boolean }
    >({
      query: ({ customerId, ...body }) => ({
        url: `onboarding/${customerId}/users`,
        method: 'POST',
        body,
      }),
    }),

    /** Step 8 — activate the customer and all subscriptions. */
    activateOnboardingCustomer: build.mutation<unknown, { customerId: string }>({
      query: ({ customerId }) => ({
        url: `onboarding/${customerId}/activate`,
        method: 'POST',
      }),
      invalidatesTags: [
        { type: 'Client', id: 'LIST' },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
        { type: 'Dashboard', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useCreateOnboardingCustomerMutation,
  useSubmitOnboardingPlanMutation,
  useSubmitOnboardingBillingMutation,
  useRecordOnboardingPaymentMutation,
  useSubmitOnboardingFormsMutation,
  useSubmitOnboardingUsersMutation,
  useAddOnboardingUserMutation,
  useActivateOnboardingCustomerMutation,
  useCreatePaymentIntentMutation,
  useCreateSetupIntentMutation,
  useSendPaymentLinkMutation,
  useGetSavedPaymentMethodsQuery,
} = onboardingApi;
