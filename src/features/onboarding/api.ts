import { baseApi } from '@/lib/api/baseApi';
import type { OnboardingDraft, SavedPaymentMethod, WizardStepKey } from './types';

// ---- Arg types for each onboarding step ------------------------------------

export interface CreateCustomerArgs {
  primaryContactName: string;
  primaryEmail: string;
  clientName?: string;
  clientEmail?: string;
  phone?: string;
  companyId?: number;
  newCompanyName?: string;
  /** Card-only: an already-charged guest Stripe Customer to attach to this new Client, instead of leaving it unset for later lazy creation. */
  stripeCustomerId?: string;
}

export interface CheckCompanyNameAvailableArgs {
  newCompanyName: string;
}

export interface CompanyNameAvailability {
  available: boolean;
  message?: string;
}

export interface CheckClientEmailAvailableArgs {
  clientEmail: string;
}

/** A client's name may repeat; its email may not — this is the live
 * availability check for that email, mirroring CompanyNameAvailability. */
export interface ClientEmailAvailability {
  available: boolean;
  message?: string;
}

export interface GuestCustomerResult {
  stripeCustomerId: string;
}

/** Each selected package keeps its own independent billing cycle
 * (2026-09-28) — no shared-cycle requirement, so pricing is resolved per
 * plan against its own entry's cycle before summing into one combined
 * cycle-1 charge. */
export interface GuestPaymentIntentArgs {
  stripeCustomerId: string;
  selections: { planId: string; billingCycle: 'WEEKLY' | 'MONTHLY' | 'ANNUAL' }[];
}

/** One selected package — 0-1 entry across the array may set `isMain: true`
 * (the Main Packages section's single pick); any number may be Add-ons.
 * Every entry must share one `billingCycle` (see `assertSharedBillingCycle`
 * on the backend), enforced client-side by `packageSchema`'s `superRefine`. */
export interface CommitOnboardingSubscriptionArgs {
  planId: string;
  billingCycle: 'WEEKLY' | 'MONTHLY' | 'ANNUAL';
  billingEmail: string;
  planNotes?: string;
  billingNotes?: string;
  isMain?: boolean;
}

/**
 * The Step 5 "commit everything" payload for the deferred Card/ACH default
 * path (2026-09-07) — assembled by OnboardingWizardPage from the whole
 * accumulated `OnboardingDraft` right before calling `commitOnboarding`.
 */
export interface CommitOnboardingArgs {
  company: {
    companyId?: number;
    newCompanyName?: string;
    clientName?: string;
    clientEmail?: string;
    primaryContactName: string;
    primaryEmail: string;
    phone?: string;
  };
  subscriptions: CommitOnboardingSubscriptionArgs[];
  payment:
    | { method: 'card'; stripeCustomerId: string; paymentMethodId: string }
    | { method: 'ach'; accountHolderName: string; routingNumber: string; accountNumber: string; accountType: 'checking' | 'savings' };
  formResponses: { productId: string; responses: Record<string, unknown> }[];
  draftId?: string;
}

export interface UpsertOnboardingDraftArgs {
  id?: string;
  currentStep: WizardStepKey;
  payload: OnboardingDraft;
}

export interface OnboardingDraftResult {
  id: string;
  currentStep: WizardStepKey;
  payload: OnboardingDraft;
}

/** The Onboarding Requests list's draft rows — every non-deleted draft. */
export interface OnboardingDraftListItem {
  id: string;
  name: string;
  currentStep: WizardStepKey;
  createdBy: string;
  createdByName: string | null;
  createdAt: string;
}

export interface SubmitPlanArgs {
  customerId: string;
  subscriptions: CommitOnboardingSubscriptionArgs[];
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
  /** amount already includes the setup fee (if any) plus a 3% card processing surcharge — baseCents/setupFeeCents/surchargeCents split it out for display. */
  baseCents: number;
  /** One-time fee from the selected package, charged on this cycle only — 0 when the package has no fee configured. */
  setupFeeCents: number;
  surchargeCents: number;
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
  /** true for a "Save Draft" click — responses are still persisted, but the
   * request stays at PENDING_FORMS instead of advancing to PENDING_ACTIVATION. */
  isDraft?: boolean;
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
    /** Step 1 — create the customer record (DRAFT status). Returns the new customer ID.
     * Only reached now via the Payment-Link/Manual-Invoice carve-out — the
     * Card/ACH default path defers this all the way to `commitOnboarding`. */
    createOnboardingCustomer: build.mutation<{ id: string }, CreateCustomerArgs>({
      query: (body) => ({ url: 'onboarding/request', method: 'POST', body }),
    }),

    /**
     * Company step's "Use an existing client" path (2026-09-21) — opens a
     * new subscription/onboarding request against an ALREADY-REAL Client
     * (a Client can hold any number of Subscriptions), instead of
     * `createOnboardingCustomer`'s always-a-brand-new-Client. Created
     * eagerly, not deferred — there's no "abandoned wizard leaves an
     * orphan Client" risk to defer against when no new Client is created.
     */
    createOnboardingForExistingClient: build.mutation<{ id: string }, { clientId: string }>({
      query: (body) => ({ url: 'onboarding/request/existing-client', method: 'POST', body }),
    }),

    /** Step 1 pre-check — is this company/client name available? Read-only,
     * creates nothing. Replaces the immediate duplicate-check that used to
     * come for free from createOnboardingCustomer firing at Step 1. */
    checkCompanyNameAvailable: build.query<CompanyNameAvailability, CheckCompanyNameAvailableArgs>({
      query: (params) => ({ url: 'onboarding/company-name-available', params }),
    }),

    /** Step 1 pre-check — is this client email available? A client's name
     * may repeat; its email may not (see the backend's Client.email doc
     * comment). Read-only, creates nothing. */
    checkClientEmailAvailable: build.query<
      ClientEmailAvailability,
      CheckClientEmailAvailableArgs
    >({
      query: (params) => ({ url: 'onboarding/client-email-available', params }),
    }),

    /** Deferred-commit Card checkout — creates a Stripe Customer with no DB record behind it yet. */
    guestCreateCustomer: build.mutation<GuestCustomerResult, { name: string; email: string }>({
      query: (body) => ({ url: 'onboarding/guest/customer', method: 'POST', body }),
    }),

    /** Deferred-commit Card checkout — PaymentIntent priced from catalog data (no Subscription exists yet). */
    guestCreatePaymentIntent: build.mutation<PaymentIntentResult, GuestPaymentIntentArgs>({
      query: (body) => ({ url: 'onboarding/guest/payment-intent', method: 'POST', body }),
    }),

    /** Deferred-commit Card checkout — SetupIntent to save the card. */
    guestCreateSetupIntent: build.mutation<{ clientSecret: string }, { stripeCustomerId: string }>({
      query: (body) => ({ url: 'onboarding/guest/setup-intent', method: 'POST', body }),
    }),

    /** Step 5 commit — creates and activates the full onboarding request in
     * one shot (Card/ACH default path only; Link/Invoice never call this). */
    commitOnboarding: build.mutation<{ id: string }, CommitOnboardingArgs>({
      query: (body) => ({ url: 'onboarding/commit', method: 'POST', body }),
      invalidatesTags: [
        { type: 'Client', id: 'LIST' },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
        { type: 'Dashboard', id: 'LIST' },
      ],
    }),

    /** Save Draft's real backend target for the Card/ACH default path — a
     * plain JSON-blob snapshot, not a real Client/OnboardingRequest.
     * Invalidates the specific draft's own cache entry (not just the LIST) —
     * without this, a `getOnboardingDraft(id)` query already subscribed
     * elsewhere in the same SPA session (RTK Query's cache survives client-
     * side navigation, only a full page reload clears it) would keep serving
     * whatever it fetched first, silently missing every later Save Draft. */
    upsertOnboardingDraft: build.mutation<{ id: string }, UpsertOnboardingDraftArgs>({
      query: (body) => ({ url: 'onboarding/draft', method: 'POST', body }),
      invalidatesTags: (result, _error, arg) => [
        { type: 'OnboardingDraft', id: result?.id ?? arg.id ?? 'LIST' },
        { type: 'OnboardingDraft', id: 'LIST' },
      ],
    }),

    /** Resolves a saved draft — used by the wizard's `?draftId=` resume link. */
    getOnboardingDraft: build.query<OnboardingDraftResult, string>({
      query: (id) => `onboarding/draft/${id}`,
      providesTags: (_result, _error, id) => [{ type: 'OnboardingDraft', id }],
    }),

    /** The Onboarding Requests list's draft rows — every non-deleted draft, newest first. */
    getOnboardingDrafts: build.query<OnboardingDraftListItem[], void>({
      query: () => 'onboarding/draft',
      providesTags: [{ type: 'OnboardingDraft', id: 'LIST' }],
    }),

    /** Payment-Link/Manual-Invoice carve-out's "Save Draft" — the record
     * already exists by this point, so this just sends the resume emails. */
    sendResumeEmailForDraft: build.mutation<unknown, { customerId: string }>({
      query: ({ customerId }) => ({ url: `onboarding/${customerId}/save-draft`, method: 'POST' }),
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
    recordOnboardingPayment: build.mutation<
      unknown,
      { customerId: string; paymentMethodId?: string; stripeCustomerId?: string }
    >({
      query: ({ customerId, paymentMethodId, stripeCustomerId }) => ({
        url: `onboarding/${customerId}/payment`,
        method: 'PUT',
        body: {
          ...(paymentMethodId !== undefined && { paymentMethodId }),
          ...(stripeCustomerId !== undefined && { stripeCustomerId }),
        },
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

    /**
     * Step 5 (brand-new, not-yet-committed client) — looks Stripe up
     * directly by email, since there's no `customerId` yet to check
     * `getSavedPaymentMethods` against. `null` if Stripe has no customer
     * for this email.
     */
    lookupPaymentMethodsByEmail: build.query<
      { stripeCustomerId: string; methods: SavedPaymentMethod[] } | null,
      { email: string }
    >({
      query: ({ email }) => `onboarding/lookup-payment-methods?email=${encodeURIComponent(email)}`,
    }),

    /**
     * Forms step "does this client already have answers for these
     * products" check (2026-09-21) — the "add a subscription for an
     * existing client" path's counterpart to the existing-card check:
     * this client's most recent saved answers for the given products, from
     * any of their OTHER onboarding requests. Empty for a brand-new client.
     */
    getPriorFormResponses: build.query<
      { productId: string; responses: Record<string, unknown> }[],
      { customerId: string; productIds: string[] }
    >({
      query: ({ customerId, productIds }) =>
        `onboarding/${customerId}/prior-form-responses?productIds=${productIds.map(encodeURIComponent).join(',')}`,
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
      query: ({ customerId, formResponses, isDraft }) => ({
        url: `onboarding/${customerId}/forms`,
        method: 'PUT',
        body: { formResponses, ...(isDraft !== undefined && { isDraft }) },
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
      invalidatesTags: (_result, _error, { customerId }) => [
        { type: 'Client', id: 'LIST' },
        { type: 'Client', id: customerId },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
        { type: 'Dashboard', id: 'LIST' },
      ],
    }),

    /** Staff resolves a Main-package conflict deferred by external-admin
     * onboarding (activateExternalOnboarding) — see
     * OnboardingRequestsListPage's "Resolve Conflict" action. Same
     * invalidation shape as activateOnboardingCustomer above — a resolved
     * row's badge/button disappear on refetch. */
    resolveSubscriptionConflict: build.mutation<unknown, { customerId: string; isMain: boolean }>({
      query: ({ customerId, isMain }) => ({
        url: `onboarding/${customerId}/resolve-subscription-conflict`,
        method: 'POST',
        body: { isMain },
      }),
      invalidatesTags: (_result, _error, { customerId }) => [
        { type: 'Client', id: 'LIST' },
        { type: 'Client', id: customerId },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
        { type: 'Dashboard', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useCreateOnboardingCustomerMutation,
  useCreateOnboardingForExistingClientMutation,
  useCheckCompanyNameAvailableQuery,
  useLazyCheckCompanyNameAvailableQuery,
  useCheckClientEmailAvailableQuery,
  useLazyCheckClientEmailAvailableQuery,
  useGuestCreateCustomerMutation,
  useGuestCreatePaymentIntentMutation,
  useGuestCreateSetupIntentMutation,
  useCommitOnboardingMutation,
  useUpsertOnboardingDraftMutation,
  useGetOnboardingDraftQuery,
  useGetOnboardingDraftsQuery,
  useSendResumeEmailForDraftMutation,
  useSubmitOnboardingPlanMutation,
  useSubmitOnboardingBillingMutation,
  useRecordOnboardingPaymentMutation,
  useSubmitOnboardingFormsMutation,
  useSubmitOnboardingUsersMutation,
  useAddOnboardingUserMutation,
  useActivateOnboardingCustomerMutation,
  useResolveSubscriptionConflictMutation,
  useCreatePaymentIntentMutation,
  useCreateSetupIntentMutation,
  useSendPaymentLinkMutation,
  useGetSavedPaymentMethodsQuery,
  useLookupPaymentMethodsByEmailQuery,
  useGetPriorFormResponsesQuery,
} = onboardingApi;
