import type { CompanyOption } from '@/components/CompanySearchInput';
import {
  toFrontendPackage,
  toFrontendProduct,
  type BackendPackage,
  type BackendPageResult,
  type BackendProduct,
} from '@/features/products/api';
import { toFrontendTemplateFromOnboarding, type BackendOnboardingFormTemplate } from '@/features/formBuilder/api';
import { baseApi } from '@/lib/api/baseApi';
import type { Package, PackageCategory, Product } from '@/types/domain';

interface BackendPackageCategory {
  id: string;
  packageCategoryId: number;
  name: string;
  code: string;
  isPrimary: boolean;
  isActive: boolean;
}

function toFrontendPackageCategory(c: BackendPackageCategory): PackageCategory {
  return {
    id: c.id,
    packageCategoryId: c.packageCategoryId,
    name: c.name,
    code: c.code,
    isPrimary: c.isPrimary,
    isActive: c.isActive,
  };
}

/**
 * Public self-registration flow — same request/response shapes as
 * `onboarding/api.ts`, pointed at the unauthenticated `external/*` routes
 * (`ancilebackend`'s `ExternalRegistrationController`) instead of the
 * session-gated `onboarding/*` ones. Kept as its own slice rather than
 * reusing `onboarding/api.ts` so an unauthenticated page can never
 * accidentally share a cache entry or a URL with the internal wizard's.
 */

export interface CreateExternalCustomerArgs {
  /** Mutually exclusive with `companyId` — a search-or-create combobox
   * (`CompanyDetailsStep.tsx`) decides which one gets sent, same
   * companyId/newCompanyName split as the internal wizard's own DTO. */
  name?: string;
  companyId?: number;
  /** The client's own name/email — distinct from the primary contact
   * (`primaryContactName`/`primaryEmail` below). Same optional fields
   * `CreateOnboardingRequestDto` already accepts for the internal wizard;
   * this controller uses the identical DTO. */
  clientName?: string;
  clientEmail?: string;
  primaryContactName: string;
  primaryEmail: string;
  phone?: string;
  /** 2026-09-15 — deferred-until-payment-succeeds checkout: this browser
   * session's own guest Stripe Customer id (from `guestCreateExternalCustomer`
   * below), already charged before this call is made. Attached to the new
   * Client immediately so no second Stripe round-trip is needed. */
  stripeCustomerId?: string;
  /** The packages, invoice and card from this already-paid checkout. Kept
   * by the backend only if this registration gets staged for review, so
   * staff resolving it can go straight to the forms. */
  subscriptions?: SubmitExternalPlanSubscriptionArgs[];
  stripeInvoiceId?: string;
  paymentMethodId?: string;
}

export interface GuestCustomerResult {
  stripeCustomerId: string;
}

export interface GuestPaymentIntentArgs {
  stripeCustomerId: string;
  /** One entry per selected package (2026-09-29, feature parity with the
   * internal wizard) — each keeps its own independent billingCycle, no
   * shared-cycle requirement. */
  selections: { planId: string; billingCycle: 'WEEKLY' | 'MONTHLY' | 'ANNUAL' }[];
  /** Card adds the 3% card processing fee; ACH (US bank debit) doesn't. */
  paymentMethodType?: 'card' | 'ach';
  /** The invoice made earlier in this checkout for the other method — voided. */
  replacesInvoiceId?: string;
}

export type EmailCheckStatus = 'new' | 'mapped' | 'different_company';

/** One selected package — 0-1 entry across the array may set `isMain: true`
 * (the Main Packages section's single pick); any number may be Add-ons.
 * Each entry keeps its own independent `billingCycle`. */
export interface SubmitExternalPlanSubscriptionArgs {
  planId: string;
  billingCycle: 'WEEKLY' | 'MONTHLY' | 'ANNUAL';
  billingEmail: string;
  planNotes?: string;
  isMain?: boolean;
}

export interface SubmitExternalPlanArgs {
  customerId: string;
  subscriptions: SubmitExternalPlanSubscriptionArgs[];
  /** `submitExternalResumePlan` only (onboarding-staging-review.spec.md
   * Addendum 4) — the fresh-registration call site's already-confirmed
   * SetupIntent payment method, carried through so a deferred-then-resolved
   * conflict can still save it for future billing. `submitExternalPlan`
   * ignores this field entirely (that route's own separate recordPayment
   * call is still what collects it there). */
  paymentMethodId?: string;
  /** The real Stripe Invoice (2026-10-14) this confirmed card payment
   * settled — same "fresh-registration call site only" scoping as
   * paymentMethodId above. */
  stripeInvoiceId?: string;
}

export interface SubmitExternalFormsArgs {
  customerId: string;
  formResponses: { productId: string; responses: Record<string, unknown> }[];
}

export interface ExternalPaymentIntentResult {
  /** Both null (2026-10-14) when chargeRequired is false — a genuine $0
   * cycle-1 charge (free/test-priced plan, no setup fee) has no Stripe
   * Invoice/PaymentIntent to confirm against at all. */
  clientSecret: string | null;
  /** The real Stripe Invoice (2026-10-14) this PaymentIntent was generated
   * for — carried through to recordPayment()/updatePlanForExternalResume so
   * it can be persisted onto the Subscription row once payment confirms. */
  invoiceId: string | null;
  /** false when this charge is genuinely $0 — skip Elements/confirmPayment
   * entirely and proceed with no paymentMethodId/stripeInvoiceId. */
  chargeRequired: boolean;
  amount: number;
  currency: string;
  /** Same 3% card-processing surcharge the internal wizard's own Payment
   * step shows — OnboardingService.createPaymentIntent computes and
   * returns these generically, regardless of which actor calls it, so
   * nothing backend-side needed changing here, just surfacing them. */
  baseCents: number;
  setupFeeCents: number;
  surchargeCents: number;
}

export interface ExternalFormTemplateResult {
  productId: string;
  template: ReturnType<typeof toFrontendTemplateFromOnboarding> | null;
  error: boolean;
}

export type ResumeOnboardingStatus = 'DRAFT' | 'PENDING_PAYMENT' | 'PENDING_FORMS' | 'PENDING_ACTIVATION' | 'ACTIVE';

export interface ExternalResumeInfo {
  customerId: string;
  clientName: string;
  status: ResumeOnboardingStatus;
  backendProductIds: string[];
  /** Only what's needed to autofill the Forms step's tagged fields
   * (`ClientResumePage.tsx` builds `company`/`billing` from these) — same
   * data this person already typed in at Step 1. */
  companyName: string;
  clientEmail: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  billingEmail: string | null;
  /** True only for a DRAFT request with no Subscription yet — the
   * staging-resolution path (onboarding-staging-review.spec.md addendum)
   * creates the OnboardingRequest directly, before the client has ever
   * picked a package, unlike every other DRAFT producer which resolves out
   * of DRAFT before the client sees this page at all. Orthogonal to
   * `status`, not a new status value — check this flag ahead of the
   * `status` switch. */
  needsPackageSelection: boolean;
  /** True when a Main-package conflict got deferred for staff review
   * (`activateExternalOnboarding()`'s own hasConflict branch) — status is
   * already PENDING_FORMS. The backend resolves `backendProductIds` from
   * the deferred payload's own package in this state (not just `[]`), so
   * the Forms step still renders normally — this flag only drives a small
   * "still under review" banner shown ALONGSIDE the form on
   * `ClientResumePage.tsx`, never a replacement for it (explicit 2026-10-13
   * decision: the form must render regardless of the conflict's own
   * resolution status). */
  pendingSubscriptionConflict: boolean;
  /** Only meaningful with `needsPackageSelection`. True when this client was
   * already charged for the onboarding (a resolved staging row, or a guest
   * checkout whose follow-up save failed) — the page then skips Payment.
   * False: Package → Billing → Payment → Forms. */
  paymentCollected: boolean;
  /** The already-paid invoice to record against the new subscriptions when
   * `paymentCollected` is true; null otherwise. */
  paidInvoiceId: string | null;
  /** ATS Funnl "Add a facility": the package (or its category) and billing
   * the link pre-fills; payment is with a card the company already has on
   * file. Null for every other onboarding. */
  facility: ExternalFacilityPrefill | null;
}

export interface ExternalFacilityPrefill {
  /** The package's category — only it is offered; null when it has none. */
  packageCategoryId: number | null;
  /** Selected for the client. */
  packageId: string | null;
  /** The billing cycle it's saved with. */
  billingCycle: 'WEEKLY' | 'MONTHLY' | 'ANNUAL' | null;
  companyName: string | null;
  billingContact: string;
  billingEmail: string;
  billingNotes: string | null;
}

/** A card the company already has on Stripe. */
export interface FacilitySavedCard {
  id: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
}

/** The first payment on a saved card, before (or as) it's taken. */
export interface FacilityPaymentQuote {
  currency: string;
  paymentMethodType: 'card' | 'us_bank_account';
  packageSubtotalCents: number;
  setupFeeCents: number;
  cardFeeCents: number;
  subtotalCents: number;
  creditAvailableCents: number;
  creditAppliedCents: number;
  totalDueCents: number;
  remainingCreditCents: number;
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

    /** Package step — same as the internal wizard's own PackageStep.tsx:
     * every package with pricing, picked directly (no separate "pick
     * products first" screen — the chosen package's own bundled products
     * become the registration's product list). */
    getExternalPackageCatalog: build.query<Package[], void>({
      query: () => 'external/packages/catalog',
      transformResponse: (raw: BackendPageResult<BackendPackage> | BackendPackage[]) => {
        const list = Array.isArray(raw) ? raw : raw.data;
        return list.map(toFrontendPackage);
      },
    }),

    /** Package step's Main/Add-on segregation (2026-09-29, feature parity
     * with the internal wizard's own PackageStep.tsx) — every active
     * package category, unpaginated; a package's own category (isPrimary)
     * decides which section it renders under. */
    getExternalPackageCategoriesDropdown: build.query<PackageCategory[], void>({
      query: () => 'external/package-categories/dropdown',
      transformResponse: (raw: BackendPackageCategory[]) => raw.map(toFrontendPackageCategory),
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
            template: raw.length > 0 ? toFrontendTemplateFromOnboarding(raw[0]!, productId) : null,
            error: false,
          });
        }
        return { data: results };
      },
    }),

    /** Creates the customer record (DRAFT status) — called once a card charge
     * has already succeeded against a guest Stripe Customer (2026-09-15), not
     * at the top of the flow anymore. Returns the new customer ID — OR, when
     * the primary contact's email already belongs to a Client under a
     * DIFFERENT Company (`USER_COMPANY_MISMATCH`), a staged-for-review
     * response with `id: null` instead (onboarding-staging-review.spec.md
     * Addendum 2 — `stageExternalRegistrationConflict()`). The caller MUST
     * check `'staged' in result` before using `result.id` for anything —
     * passing `null` on to a later call (e.g. submitResumePlan) 404s/400s
     * with a literal "/external/null/..." URL. */
    createExternalCustomer: build.mutation<
      { id: string } | { id: null; staged: true; stagingRequestId: string },
      CreateExternalCustomerArgs
    >({
      query: (body) => ({ url: 'external/customers', method: 'POST', body }),
    }),

    /** Deferred-until-payment-succeeds checkout (2026-09-15) — same guest
     * Stripe Customer pattern as the internal wizard's own Card path: no
     * Client/OnboardingRequest row exists yet, so pricing/checkout happens
     * against Stripe + catalog data directly. */
    guestCreateExternalCustomer: build.mutation<GuestCustomerResult, { name: string; email: string }>({
      query: (body) => ({ url: 'external/guest/customer', method: 'POST', body }),
    }),

    guestCreateExternalPaymentIntent: build.mutation<ExternalPaymentIntentResult, GuestPaymentIntentArgs>({
      query: (body) => ({ url: 'external/guest/payment-intent', method: 'POST', body }),
    }),

    guestCreateExternalSetupIntent: build.mutation<{ clientSecret: string }, { stripeCustomerId: string }>({
      query: (body) => ({ url: 'external/guest/setup-intent', method: 'POST', body }),
    }),

    /** 2026-09-15 — replaced the old typeahead-list search: this is a
     * silent background check (no dropdown) for whether the company name
     * typed so far already matches an existing company once legal
     * suffixes/casing are normalized away. The same check runs
     * authoritatively again server-side at submit time — this is only a
     * live preview so the Company Details step can show an inline hint. */
    matchExternalCompany: build.query<CompanyOption | null, string>({
      query: (q) => ({ url: 'external/companies/match', params: { q } }),
    }),

    /** CompanyDetailsStep.tsx's draft-restore fallback — a saved localStorage
     * draft with only `companyId` (no `companyDisplayName` captured, e.g. one
     * saved before that field existed) has no name to show in the visible
     * Company box. Same backend route as matchExternalCompany above, just
     * its `companyId`-branch instead of the name-search one. */
    lookupExternalCompanyById: build.query<CompanyOption | null, number>({
      query: (companyId) => ({ url: 'external/companies/match', params: { companyId } }),
    }),

    /** Live email check backing the Company Details (primary contact) and
     * Add User (secondary) steps — see checkEmailStatus's own doc comment
     * (backend) for why this never returns a name. `companyId` is omitted
     * for the Company step's own "new company" mode — there's no company
     * yet to compare against, and the backend treats that as "any existing
     * assignment at all is a mismatch." */
    checkExternalEmailStatus: build.query<
      { status: EmailCheckStatus },
      { email: string; companyId?: number }
    >({
      query: ({ email, companyId }) => ({
        url: 'external/users/check-email',
        params: { email, ...(companyId !== undefined && { companyId }) },
      }),
    }),

    /** Company Details step's clientEmail field — is this prospective
     * Client's own email already taken? Unlike checkExternalEmailStatus
     * above, this has no companyId to scope against: a Client's email is
     * globally unique (see CheckClientEmailAvailableDto's doc comment on
     * the backend), so a duplicate always blocks regardless of company. */
    checkExternalClientEmailAvailable: build.query<{ available: boolean; message?: string }, string>({
      query: (clientEmail) => ({
        url: 'external/clients/email-available',
        params: { clientEmail },
      }),
    }),

    /** Step 3 — plan selection + billing cycle/email in one call. External
     * self-registration is single-package-select-only — always wraps its one
     * plan into a one-entry array, matching the shared backend `updatePlan`
     * endpoint's now-plural `subscriptions[]` (2026-09-28, for the internal
     * wizard's 0-1 Main + N Add-ons selection). */
    submitExternalPlan: build.mutation<unknown, SubmitExternalPlanArgs>({
      query: ({ customerId, subscriptions }) => ({
        url: `external/${customerId}/billing`,
        method: 'PUT',
        body: { subscriptions },
      }),
    }),

    /**
     * Counterpart to submitExternalPlan above, called by TWO different
     * flows (onboarding-staging-review.spec.md Addendum 3 + 4):
     * (a) ClientResumePage.tsx's `needsPackageSelection` branch — a staging
     *     row resolved onto an existing Client, card already charged once
     *     before staging; or
     * (b) ExternalRegistrationPage.tsx's own fresh Package/Billing submit —
     *     the backend's `create()` can map a fresh registration onto an
     *     EXISTING Client (its own "reuse instead of reject" email-match
     *     branch), which may independently already hold an active Main
     *     package. Found live: a self-registrant resubmitting the public
     *     wizard with the same email hit a raw 400 here with no handling at
     *     all, since this endpoint originally only covered case (a).
     * NEVER use the plain submitExternalPlan for either of these: that
     * endpoint leaves the request at PENDING_PAYMENT, expecting
     * PaymentStep.tsx to collect a NEW card next — both callers here have
     * already had their card charged (case (a) before staging, case (b)
     * moments earlier in the same submit handler), so that would be a
     * second real charge. This endpoint instead advances straight to
     * PENDING_FORMS on success (no new payment COLLECTED — `paymentMethodId`,
     * when given by caller (b), is only ever SAVED for future billing, via
     * the backend's own recordPayment()), or — if the mapped client already
     * has another active Main package — defers via the backend's existing
     * pendingSubscriptionConflict mechanism rather than a 400, surfaced here
     * as `pendingSubscriptionConflict: true` rather than throwing, so either
     * caller can show a "your request is being reviewed" message instead of
     * a raw error.
     */
    submitExternalResumePlan: build.mutation<
      { status: ResumeOnboardingStatus; pendingSubscriptionConflict: boolean },
      SubmitExternalPlanArgs
    >({
      query: ({ customerId, subscriptions, paymentMethodId, stripeInvoiceId }) => ({
        url: `external/${customerId}/resume-billing`,
        method: 'PUT',
        body: {
          subscriptions,
          ...(paymentMethodId !== undefined && { paymentMethodId }),
          ...(stripeInvoiceId !== undefined && { stripeInvoiceId }),
        },
      }),
      transformResponse: (raw: { status: ResumeOnboardingStatus; pendingSubscriptionConflict?: boolean }) => ({
        status: raw.status,
        pendingSubscriptionConflict: raw.pendingSubscriptionConflict ?? false,
      }),
    }),

    /** Step 4a — creates a Stripe PaymentIntent for card capture. */
    createExternalPaymentIntent: build.mutation<ExternalPaymentIntentResult, { customerId: string }>({
      query: ({ customerId }) => ({
        url: `external/${customerId}/payment-intent`,
        method: 'POST',
      }),
    }),

    /**
     * Step 4a (save-card) — creates a Stripe SetupIntent; confirming it
     * client-side saves a new card independent of any subsequent charge, so
     * a declined payment doesn't lose the card the registrant just entered.
     */
    createExternalSetupIntent: build.mutation<{ clientSecret: string }, { customerId: string }>({
      query: ({ customerId }) => ({
        url: `external/${customerId}/setup-intent`,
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

    /**
     * Step 5 — product-specific onboarding form answers. The backend may
     * auto-activate the request as part of this same call (self-registered/
     * external-admin-adopted requests have no staff standing by to click an
     * internal "Activate" button) — `status` in the response reflects
     * whichever actually happened (`PENDING_ACTIVATION` if auto-activation
     * failed or didn't apply, `ACTIVE` if it succeeded), so the caller can
     * show the right outcome instead of assuming "submitted = still pending".
     */
    submitExternalForms: build.mutation<{ status: ResumeOnboardingStatus }, SubmitExternalFormsArgs>({
      query: ({ customerId, formResponses }) => ({
        url: `external/${customerId}/forms`,
        method: 'PUT',
        body: { formResponses },
      }),
    }),

    /**
     * Resolves a client-facing "continue your onboarding" email link
     * (`/resume/:token`) into enough state to render the resume page — no
     * auth beyond the token itself. Returns `null` (via a 404) when the
     * token is invalid or expired.
     */
    getExternalResumeInfo: build.query<ExternalResumeInfo, string>({
      query: (token) => `external/resume/${token}`,
    }),

    // Add-a-facility link: pay with the company's saved card (token-gated).
    getFacilityPaymentMethods: build.query<FacilitySavedCard[], string>({
      query: (token) => `external/resume/${token}/payment-methods`,
    }),
    previewFacilityPayment: build.mutation<FacilityPaymentQuote, { token: string; paymentMethodId: string }>({
      query: ({ token, paymentMethodId }) => ({
        url: `external/resume/${token}/saved-method-preview`,
        method: 'POST',
        body: { paymentMethodId },
      }),
    }),
    chargeFacilityPayment: build.mutation<
      FacilityPaymentQuote & { status: 'paid' | 'processing'; invoiceId: string },
      { token: string; paymentMethodId: string }
    >({
      query: ({ token, paymentMethodId }) => ({
        url: `external/resume/${token}/saved-method-charge`,
        method: 'POST',
        body: { paymentMethodId },
      }),
    }),

  }),
});

export const {
  useGetExternalProductsQuery,
  useGetExternalPackageCatalogQuery,
  useGetExternalPackageCategoriesDropdownQuery,
  useGetExternalFormTemplatesByProductsQuery,
  useCreateExternalCustomerMutation,
  useSubmitExternalPlanMutation,
  useSubmitExternalResumePlanMutation,
  useCreateExternalPaymentIntentMutation,
  useCreateExternalSetupIntentMutation,
  useGuestCreateExternalCustomerMutation,
  useGuestCreateExternalPaymentIntentMutation,
  useGuestCreateExternalSetupIntentMutation,
  useRecordExternalPaymentMutation,
  useSubmitExternalFormsMutation,
  useGetExternalResumeInfoQuery,
  useGetFacilityPaymentMethodsQuery,
  usePreviewFacilityPaymentMutation,
  useChargeFacilityPaymentMutation,
  useLookupExternalCompanyByIdQuery,
  useMatchExternalCompanyQuery,
  useCheckExternalEmailStatusQuery,
  useCheckExternalClientEmailAvailableQuery,
} = externalRegistrationApi;
