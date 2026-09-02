import { baseApi } from '@/lib/api/baseApi';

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

    /** Step 5 — records that Stripe payment has been initiated. */
    recordOnboardingPayment: build.mutation<unknown, { customerId: string }>({
      query: ({ customerId }) => ({
        url: `onboarding/${customerId}/payment`,
        method: 'PUT',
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

    /** Step 7 — invite client users for the customer's tenant. */
    submitOnboardingUsers: build.mutation<unknown, SubmitUsersArgs>({
      query: ({ customerId, users }) => ({
        url: `onboarding/${customerId}/users`,
        method: 'PUT',
        body: { users },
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
  useActivateOnboardingCustomerMutation,
} = onboardingApi;
