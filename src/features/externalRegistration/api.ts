import {
  toFrontendPackage,
  toFrontendProduct,
  type BackendPackage,
  type BackendPageResult,
  type BackendProduct,
} from '@/features/products/api';
import { toFrontendTemplateFromOnboarding, type BackendOnboardingFormTemplate } from '@/features/formBuilder/api';
import { baseApi } from '@/lib/api/baseApi';
import type { Package, Product } from '@/types/domain';

/**
 * Public self-registration flow — same request/response shapes as
 * `onboarding/api.ts`, pointed at the unauthenticated `external/*` routes
 * (`ancilebackend`'s `ExternalRegistrationController`) instead of the
 * session-gated `onboarding/*` ones. Kept as its own slice rather than
 * reusing `onboarding/api.ts` so an unauthenticated page can never
 * accidentally share a cache entry or a URL with the internal wizard's.
 */

export interface CreateExternalCustomerArgs {
  name: string;
  primaryContactName: string;
  primaryEmail: string;
  registrationNumber?: string;
  jobTitle?: string;
  phone?: string;
  address?: string;
}

export interface SubmitExternalPlanArgs {
  customerId: string;
  planId: string;
  billingCycle: 'WEEKLY' | 'MONTHLY' | 'ANNUAL';
  firstBillingDate: string;
  billingEmail: string;
}

export interface SubmitExternalFormsArgs {
  customerId: string;
  formResponses: { productId: string; responses: Record<string, unknown> }[];
}

export interface ExternalPaymentIntentResult {
  clientSecret: string;
  amount: number;
  currency: string;
}

export interface ExternalFormTemplateResult {
  productId: string;
  template: ReturnType<typeof toFrontendTemplateFromOnboarding> | null;
  error: boolean;
}

const externalRegistrationApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getExternalProducts: build.query<Product[], void>({
      query: () => 'external/products',
      transformResponse: (raw: BackendPageResult<BackendProduct> | BackendProduct[]) => {
        const list = Array.isArray(raw) ? raw : raw.data;
        return list.map(toFrontendProduct);
      },
    }),

    getExternalPackagesByProducts: build.query<Package[], { productIds: string[]; productType: 'INDIVIDUAL' | 'BUNDLED' }>({
      query: ({ productIds, productType }) => ({
        url: 'external/packages',
        params: { packageIds: productIds.join(','), productType },
      }),
      transformResponse: (raw: BackendPackage[]) => raw.map(toFrontendPackage),
    }),

    /**
     * For the "Select Product" card grid — each product card needs its OWN
     * individual (single-product) package/price, unlike
     * getExternalPackagesByProducts, which resolves one combined
     * package for a whole product SELECTION. Loops fetchWithBQ per product
     * (same batching pattern as products/api.ts's getFeaturesForProducts)
     * instead of calling the query hook in a loop, which React forbids.
     */
    getExternalProductPricing: build.query<{ productBackendId: string; individualPackage: Package | null }[], string[]>({
      queryFn: async (productBackendIds, _api, _extra, fetchWithBQ) => {
        const results: { productBackendId: string; individualPackage: Package | null }[] = [];
        for (const productBackendId of productBackendIds) {
          const result = await fetchWithBQ({
            url: 'external/packages',
            params: { packageIds: productBackendId, productType: 'INDIVIDUAL' },
          });
          const raw = (result.error ? [] : (result.data as BackendPackage[])) ?? [];
          results.push({ productBackendId, individualPackage: raw[0] ? toFrontendPackage(raw[0]) : null });
        }
        return { data: results };
      },
    }),

    getExternalFormTemplatesByProducts: build.query<ExternalFormTemplateResult[], string[]>({
      queryFn: async (productIds, _api, _extra, fetchWithBQ) => {
        const results: ExternalFormTemplateResult[] = [];
        for (const productId of productIds) {
          const result = await fetchWithBQ(
            `external/form-templates?productId=${encodeURIComponent(productId)}&status=PUBLISHED`,
          );
          if (result.error) {
            results.push({ productId, template: null, error: true });
            continue;
          }
          const raw = result.data as BackendOnboardingFormTemplate[];
          results.push({
            productId,
            template: raw.length > 0 ? toFrontendTemplateFromOnboarding(raw[0]!) : null,
            error: false,
          });
        }
        return { data: results };
      },
    }),

    /** Step 1 — create the customer record (DRAFT status). Returns the new customer ID. */
    createExternalCustomer: build.mutation<{ id: string }, CreateExternalCustomerArgs>({
      query: (body) => ({ url: 'external/customers', method: 'POST', body }),
    }),

    /** Step 3 — plan selection + billing cycle/email in one call. */
    submitExternalPlan: build.mutation<unknown, SubmitExternalPlanArgs>({
      query: ({ customerId, ...body }) => ({
        url: `external/${customerId}/billing`,
        method: 'PUT',
        body,
      }),
    }),

    /** Step 4a — creates a Stripe PaymentIntent for card capture. */
    createExternalPaymentIntent: build.mutation<ExternalPaymentIntentResult, { customerId: string }>({
      query: ({ customerId }) => ({
        url: `external/${customerId}/payment-intent`,
        method: 'POST',
      }),
    }),

    /** Step 4 — records the confirmed payment. */
    recordExternalPayment: build.mutation<unknown, { customerId: string; paymentMethodId?: string }>({
      query: ({ customerId, paymentMethodId }) => ({
        url: `external/${customerId}/payment`,
        method: 'PUT',
        body: paymentMethodId ? { paymentMethodId } : {},
      }),
    }),

    /** Step 5 — product-specific onboarding form answers. */
    submitExternalForms: build.mutation<unknown, SubmitExternalFormsArgs>({
      query: ({ customerId, formResponses }) => ({
        url: `external/${customerId}/forms`,
        method: 'PUT',
        body: { formResponses },
      }),
    }),
  }),
});

export const {
  useGetExternalProductsQuery,
  useGetExternalPackagesByProductsQuery,
  useGetExternalProductPricingQuery,
  useGetExternalFormTemplatesByProductsQuery,
  useCreateExternalCustomerMutation,
  useSubmitExternalPlanMutation,
  useCreateExternalPaymentIntentMutation,
  useRecordExternalPaymentMutation,
  useSubmitExternalFormsMutation,
} = externalRegistrationApi;
