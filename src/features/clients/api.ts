import type { FilterOption } from '@/components/OptionsFilterSelect';
import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import type {
  ActivityEntry,
  AuditLogEntry,
  BillingCycle,
  Client,
  ClientStatus,
  ClientUser,
  ClientUserStatus,
  CompanyStatus,
  Invoice,
  OnboardingStatus,
  PriceType,
  Product,
  ProductId,
  RegistrationSource,
  Subscription,
  SubscriptionStatus,
  UsageRow,
} from '@/types/domain';
import type { ListSort } from '@/components/SortSelect';

// ---- Backend response shapes -----------------------------------------------
// The onboarding request record (`ancile_onboarding_request`, formerly
// `ancile_customer`) is a slim workflow/link row now — company name, client
// name, and primary-contact name/email/phone all moved to
// Company/Client/ClientUser. `BackendOnboardingRequest` only carries what's
// actually on that table; identity fields below come from the nested
// `client` relation instead.

/** One (person, this client) mapping — 2026-09-09: ClientUser split into a
 * person + assignment, so the person's own fields (name/email/phone) now
 * nest under `clientUser`, while status/isPrimary/invitedAt are the
 * assignment's own (per-client) fields. `id` here is the assignment id —
 * what resend/deactivate/reactivate actually act on. */
interface BackendClientUserAssignmentRow {
  id: string;
  assignmentId: number;
  status: 'INVITED' | 'ACTIVE' | 'INACTIVE';
  isPrimary: boolean;
  /** Resolved server-side: Admin for the client's primary user. */
  role?: { id: number | null; name: string };
  invitedAt: string | null;
  activatedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  clientUser: {
    id: string;
    clientUserId: number;
    email: string;
    name: string;
    phone: string | null;
  };
}

interface BackendClientRow {
  id: string;
  clientId: number;
  clientName: string;
  clientCode: string;
  companyId: number;
  phone: string | null;
  email: string | null;
  stripeCustomerId: string | null;
  /** Staff deactivated the client (Clients → Deactivate) when false. */
  isActive: boolean;
  company: {
    id: string;
    companyId: number;
    companyName: string;
    companyCode: string;
    status: 'ACTIVE' | 'INACTIVE';
  };
  userAssignments: BackendClientUserAssignmentRow[];
}

interface BackendCustomer {
  id: string;
  onboardingRequestId: number;
  status: OnboardingStatus;
  registrationSource: RegistrationSource;
  productId: number | null;
  subscriptionId: number | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  // List endpoint (`getAllPaginated`) only — flat, since it's built by
  // spreading `{ ...request, clientName, companyName, clientUserCount }`
  // rather than nesting the full Client relation the detail endpoint does.
  clientName?: string;
  companyId?: number;
  companyName?: string;
  clientUserCount?: number;
  subscriptionName?: string | null;
  // Every product the current subscription's package actually bundles (all
  // of a BUNDLED plan's PackageProduct rows, not just the single "primary
  // product" productId above), each with its real display name resolved
  // server-side (2026-09-30) — list-endpoint only, same reason as above.
  products?: { productId: number; name: string }[];
  // Resolved server-side from the raw createdBy staff-user id — list-endpoint
  // only (same reason as clientUserCount/productIds above). Null when the
  // creator can't be resolved (e.g. deactivated/deleted staff account).
  createdByName?: string | null;
  /** The ATS tenants import's request for a migrated client (list endpoint). */
  atsMigrated?: boolean;
  // The current subscription's price for its own billing cycle — list-endpoint
  // only. Null when there's no current subscription yet (e.g. still DRAFT).
  amount?: number | null;
  // True only once the current subscription's status is ACTIVE — list-endpoint only.
  paid?: boolean;
  // Set by external-admin onboarding (activateExternalOnboarding) when the
  // mapped client already had an active Main package and the new package
  // also requested Main — company/client mapping and forms progression
  // still completed; only Subscription creation is deferred until a staff
  // member resolves it via the Onboarding Requests list's "Resolve
  // Conflict" action. Orthogonal to `status` (a wizard-step-progress axis),
  // so both can be shown together.
  pendingSubscriptionConflict?: boolean;
  conflictReason?: string | null;
  // Set when submitForms()'s auto-activation call threw, leaving this row
  // stuck at PENDING_ACTIVATION — orthogonal to `status`, same reasoning as
  // pendingSubscriptionConflict/conflictReason above. Null on a row simply
  // awaiting a normal manual Activate click (or already ACTIVE).
  lastActivationError?: string | null;
  // Derived server-side (OnboardingRequestListDto.formStatus) — see
  // Client.formStatus's own doc comment in types/domain.ts.
  formStatus?: 'FORM_NOT_FOUND' | 'FORM_PENDING' | 'FORM_SUBMISSION_FAILED' | 'ACTIVATION_PENDING' | null;
  // Derived server-side (OnboardingRequestListDto.canSendPaymentLink / paymentFailed).
  canSendPaymentLink?: boolean;
  paymentFailed?: boolean;
}

/** One product's submitted Forms-step answers — `responses` is keyed by that
 * product's published-form-template field ids (opaque UUIDs, not labels);
 * resolving them to readable labels needs that same template, fetched
 * separately client-side (see ClientDetailPage.tsx's Form Data tab). */
interface BackendOnboardingFormResponse {
  responses: Record<string, unknown>;
  product: { id: string; name: string };
}

/** Detail endpoint (`getById`) only — the full nested Client relation, including its ClientUsers. */
interface BackendCustomerDetail extends BackendCustomer {
  client: BackendClientRow;
  onboardingFormResponses: BackendOnboardingFormResponse[];
}

/** The primary ClientUser's assignment on this client — the contact identity
 * now lives here, not on the request row. */
function primaryContact(client: BackendClientRow): BackendClientUserAssignmentRow | undefined {
  return client.userAssignments.find((a) => a.isPrimary) ?? client.userAssignments[0];
}

interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface BackendSubscription {
  id: string;
  subscriptionId: number;
  onboardingRequestId: number;
  productId: number;
  // Every product the subscribed package bundles (BUNDLED plans only —
  // absent/empty for an INDIVIDUAL plan, which has no products beyond its
  // own productId above). `name`/`pricing`/`packageCategory` added
  // (subscription-plan-upgrade-downgrade.spec.md) — previously only
  // `packageProducts` was read here, leaving `planName`/`amount` hardcoded
  // blank/zero and Main/Add-on undetectable for a standalone (non-bundle)
  // subscription.
  plan?: {
    packageProducts?: { productId: number }[];
    name?: string;
    pricing?: { priceType: PriceType; priceValue: number }[];
    packageCategory?: { name: string; isPrimary: boolean } | null;
  };
  planId: number;
  billingCycle: 'WEEKLY_ONLY' | 'MONTHLY_ONLY' | 'ANNUAL_ONLY' | 'BOTH';
  billingEmail: string;
  firstBillingDate: string;
  status: 'PENDING' | 'ACTIVE' | 'PAST_DUE' | 'PAUSED' | 'SUSPENDED' | 'CANCELLED' | 'EXPIRED';
  planNotes: string | null;
  billingNotes: string | null;
  stripeSubscriptionId: string | null;
  startDate: string | null;
  nextBillingDate: string | null;
  pauseReason: string | null;
  createdAt: string;
  updatedAt: string;
}

interface BackendCustomerWithRelations extends BackendCustomerDetail {
  subscriptions: BackendSubscription[];
}

// ---- Mapping helpers --------------------------------------------------------

const ONBOARDING_STATUS_TO_CLIENT_STATUS: Record<BackendCustomer['status'], ClientStatus> = {
  DRAFT: 'draft',
  PENDING_PAYMENT: 'pending_activation',
  PENDING_FORMS: 'pending_activation',
  PENDING_ACTIVATION: 'pending_activation',
  ACTIVE: 'active',
};

const COMPANY_STATUS_MAP: Record<'ACTIVE' | 'INACTIVE', CompanyStatus> = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
};

const SUBSCRIPTION_STATUS_MAP: Record<BackendSubscription['status'], SubscriptionStatus> = {
  PENDING: 'pending',
  ACTIVE: 'active',
  PAST_DUE: 'payment_failed',
  PAUSED: 'paused',
  SUSPENDED: 'suspended',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
};

// 2026-09-28 fix — was comparing against the bare 'MONTHLY'/'ANNUAL' strings,
// but the real backend enum is always '_ONLY'-suffixed (or 'BOTH'), so that
// comparison was always false and every subscription showed "Annual"
// regardless of its real cycle. Mirrors subscriptions/api.ts's own
// BILLING_CYCLE_MAP — no dedicated frontend "weekly" bucket yet, so
// WEEKLY_ONLY/BOTH collapse to 'monthly' for this coarse cycle badge; the
// real cadence is still visible via amount/nextBillingDate.
const BILLING_CYCLE_MAP: Record<BackendSubscription['billingCycle'], BillingCycle> = {
  WEEKLY_ONLY: 'monthly',
  MONTHLY_ONLY: 'monthly',
  ANNUAL_ONLY: 'annual',
  BOTH: 'monthly',
};

/** `AddSubscriptionDialog`'s own cycle picker works in terms of the chosen
 * Plan's specific priced tier (`PriceType`), not the coarser 'monthly'/
 * 'annual' bucket above — this maps that tier directly onto the raw
 * backend `BillingCycle` enum `POST subscriptions` expects, with no lossy
 * round-trip through the bucket type. */
const PRICE_TYPE_TO_BACKEND_CYCLE: Record<PriceType, BackendSubscription['billingCycle']> = {
  WEEKLY: 'WEEKLY_ONLY',
  MONTHLY: 'MONTHLY_ONLY',
  YEARLY: 'ANNUAL_ONLY',
};

/** Inverse of the above — which of a Plan's own priced tiers backs a given
 * subscription row's `billingCycle`, so `toFrontendSubscription` below can
 * resolve a real `amount` from `plan.pricing` instead of hardcoding 0.
 * Mirrors the backend's own `CYCLE_TO_PRICE_TYPE` (duplicated per-service
 * there too — same small, deliberate duplication here). */
const CYCLE_TO_PRICE_TYPE: Record<BackendSubscription['billingCycle'], PriceType> = {
  WEEKLY_ONLY: 'WEEKLY',
  MONTHLY_ONLY: 'MONTHLY',
  ANNUAL_ONLY: 'YEARLY',
  BOTH: 'MONTHLY',
};

/** The flat shape `POST subscriptions` (SubscriptionController.create,
 * subscriptions module) returns — distinct from `BackendSubscription`
 * above (the nested-under-onboarding-request shape every other
 * subscription on this page comes from), since this hits a different
 * controller. `clientId` here is the OnboardingRequest uuid the new
 * subscription's own fresh bundle got minted with, matching every other
 * `SubscriptionDto.clientId`'s established meaning (never the real
 * `Client.id`). */
interface BackendCreatedSubscriptionDto {
  id: string;
  subscriptionId: number;
  clientId: string;
  clientName: string;
  productOrPackage: string;
  planName: string;
  amount: number;
  billingCycle: BackendSubscription['billingCycle'];
  status: BackendSubscription['status'];
  currentBillingDate: string | null;
  nextBillingDate: string | null;
  stripeSubscriptionId: string | null;
  pauseReason: string | null;
}

// Keyed by numeric product_id SERIAL (1/2/3 in seed order).
const PRODUCT_NAME_MAP: Record<number, string> = {
  1: 'Manual Recruitment',
  2: 'AI-Based Recruitment',
  3: 'Video Interview',
};

const FRONTEND_PRODUCT_ID_MAP: Record<number, ProductId> = {
  1: 'manual-recruitment',
  2: 'ai-recruitment',
  3: 'video-interview',
};

/** Every numeric product id a subscription's package actually includes — its
 * bundle (BUNDLED plan) if any, else just its own productId (INDIVIDUAL plan). */
function subscriptionProductIds(sub: BackendSubscription): number[] {
  const bundled = sub.plan?.packageProducts;
  return bundled && bundled.length > 0 ? bundled.map((pp) => pp.productId) : [sub.productId];
}

function toFrontendClient(c: BackendCustomer | BackendCustomerDetail, subs: BackendSubscription[] = []): Client {
  const numericIds = subs.length > 0
    ? [...new Set(subs.flatMap(subscriptionProductIds))]
    : c.products && c.products.length > 0
      ? [...new Set(c.products.map((p) => p.productId))]
      : c.productId !== null ? [c.productId] : [];
  const productIds = [...new Set(numericIds.map((id) => FRONTEND_PRODUCT_ID_MAP[id]).filter(Boolean) as ProductId[])];
  const nextBillingDate = subs.find((s) => s.nextBillingDate)?.nextBillingDate ?? null;
  // Only the detail endpoint nests the full `client` relation (with its
  // ClientUsers) — the list endpoint returns flat `companyName`/`clientName`
  // and no contact info at all.
  const hasDetail = 'client' in c;
  const contact = hasDetail ? primaryContact(c.client) : undefined;

  return {
    id: c.id,
    customerId: c.onboardingRequestId,
    companyId: hasDetail ? c.client.companyId : c.companyId,
    ...(hasDetail && { clientNumericId: c.client.clientId }),
    name: (hasDetail ? c.client.company.companyName : c.companyName) ?? '',
    industry: 'Technology',
    contactName: contact?.clientUser.name ?? '',
    contactEmail: contact?.clientUser.email ?? '',
    contactPhone: contact?.clientUser.phone ?? undefined,
    // The Clients list's rule: still onboarding → its stage; onboarding done
    // → Active, or Inactive when the client is switched off (Deactivate).
    status:
      c.status === 'ACTIVE' && hasDetail && c.client.isActive === false
        ? 'inactive'
        : (ONBOARDING_STATUS_TO_CLIENT_STATUS[c.status] ?? 'draft'),
    onboardingStatus: c.status,
    registrationSource: c.registrationSource,
    ...(hasDetail && { realClientId: c.client.id }),
    productIds,
    ...(c.products && { productNames: c.products.map((p) => p.name) }),
    amount: c.amount ?? null,
    paid: c.paid ?? false,
    mrr: 0,
    clientUserCount: c.clientUserCount ?? (hasDetail ? c.client.userAssignments.length : 0),
    usagePct: 0,
    nextBillingDate: nextBillingDate ? nextBillingDate.slice(0, 10) : null,
    // Full timestamp — Created on shows its time (Settings → Date/Time format).
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    createdByName: c.createdByName ?? null,
    atsMigrated: c.atsMigrated ?? false,
    stripeCustomerId: (hasDetail ? c.client.stripeCustomerId : undefined) ?? undefined,
    clientEmail: (hasDetail ? c.client.email : undefined) ?? undefined,
    clientName: (hasDetail ? c.client.clientName : c.clientName) ?? undefined,
    clientCode: hasDetail ? c.client.clientCode : undefined,
    companyCode: hasDetail ? c.client.company.companyCode : undefined,
    companyStatus: hasDetail ? COMPANY_STATUS_MAP[c.client.company.status] : undefined,
    subscriptionSummary: c.subscriptionName ?? undefined,
    pendingSubscriptionConflict: c.pendingSubscriptionConflict ?? false,
    conflictReason: c.conflictReason ?? null,
    lastActivationError: c.lastActivationError ?? null,
    formStatus: c.formStatus ?? null,
    canSendPaymentLink: c.canSendPaymentLink ?? false,
    paymentFailed: c.paymentFailed ?? false,
  };
}

function toFrontendSubscription(s: BackendSubscription, clientId: string, clientName: string): Subscription {
  const productName = PRODUCT_NAME_MAP[s.productId] ?? String(s.productId);
  const priceType = CYCLE_TO_PRICE_TYPE[s.billingCycle];
  const pricingRow = s.plan?.pricing?.find((p) => p.priceType === priceType);
  return {
    id: s.id,
    subscriptionId: s.subscriptionId,
    clientId,
    clientName,
    productOrPackage: productName,
    planName: s.plan?.name ?? '',
    packageCategoryName: s.plan?.packageCategory?.name ?? null,
    isMainPackage: s.plan?.packageCategory?.isPrimary === true,
    amount: pricingRow?.priceValue ?? 0,
    billingCycle: BILLING_CYCLE_MAP[s.billingCycle],
    status: SUBSCRIPTION_STATUS_MAP[s.status] ?? 'pending',
    currentBillingDate: s.firstBillingDate ? s.firstBillingDate.slice(0, 10) : null,
    nextBillingDate: s.nextBillingDate ? s.nextBillingDate.slice(0, 10) : null,
    stripeSubscriptionId: s.stripeSubscriptionId ?? undefined,
    pauseReason: s.pauseReason ?? undefined,
    onboardingRequestId: s.onboardingRequestId,
  };
}

function toFrontendClientUser(
  a: BackendClientUserAssignmentRow,
  clientId: string,
  clientName: string,
  companyName: string,
): ClientUser {
  return {
    // The assignment id — matches what resend/deactivate/reactivate act on,
    // not the person's own id (one person, several clients, several
    // assignment ids now).
    id: a.id,
    personId: a.clientUser.id,
    fullName: a.clientUser.name,
    email: a.clientUser.email,
    clientId,
    clientName,
    companyName,
    status: a.status.toLowerCase() as ClientUserStatus,
    invitedAt: a.invitedAt ?? a.createdAt,
    activatedAt: a.activatedAt ?? undefined,
    createdBy: a.createdBy,
    createdByName: null,
    isPrimary: a.isPrimary,
    roleName: a.role?.name,
    funnelAccess: 'pending',
  };
}

/**
 * `backendId` is deliberately left empty here — this endpoint's own payload
 * (`BackendSubscription.plan.packageProducts`) only ever carries the numeric
 * product id, never the real backend UUID, and this is a pure
 * `transformResponse` helper with no hook access to cross-reference the real
 * products list. The one real consumer that needs the actual UUID
 * (`OnboardingWizardPage.tsx`'s resume flow) resolves it itself via
 * `useGetProductsQuery()` instead of trusting this field — see there.
 */
function deriveProducts(subs: BackendSubscription[]): Product[] {
  const seen = new Set<number>();
  const result: Product[] = [];
  for (const numericId of subs.flatMap(subscriptionProductIds)) {
    if (seen.has(numericId)) continue;
    seen.add(numericId);
    const frontendId = FRONTEND_PRODUCT_ID_MAP[numericId];
    if (frontendId) {
      result.push({
        id: frontendId,
        backendId: '',
        numericId,
        name: PRODUCT_NAME_MAP[numericId] ?? String(numericId),
        productCode: '',
        description: '',
        usageMetric: 'unlimited',
        executionSystem: 'ATS',
        funnel: 'bundled',
        status: 'active',
        activeSubscriberCount: 0,
      });
    }
  }
  return result;
}

// ---- Public payload types ---------------------------------------------------

export interface ClientListFilters {
  search?: string;
}

/** The onboarding list's Source filter values — a registration source, or an ATS migration. */
export type OnboardingSource = RegistrationSource | 'ATS_MIGRATION';

export interface OnboardingRequestsListFilters {
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  search?: string;
  status?: OnboardingStatus | 'all';
  source?: OnboardingSource;
  page?: number;
  pageSize?: number;
}

/** The Onboarding Requests list's filter choices (GET onboarding-requests/filter-options). */
export interface OnboardingFilterOptions {
  statuses: FilterOption<OnboardingStatus>[];
  sources: FilterOption<OnboardingSource>[];
}

export interface OnboardingRequestsPageResult {
  rows: Client[];
  page: number;
  totalPages: number;
  total: number;
}

/** One product's raw submitted Forms-step answers, as returned by the
 * backend — field-id-keyed, not yet resolved to readable labels. See
 * ClientDetailPage.tsx's Form Data tab, which combines this with that
 * product's own form template (fetched separately) to resolve labels. */
export interface FormResponseGroup {
  productId: string;
  productName: string;
  responses: Record<string, unknown>;
}

interface ClientDetailBundle {
  client: Client;
  products: Product[];
  subscriptions: Subscription[];
  activity: ActivityEntry[];
  usageRows: UsageRow[];
  clientUsers: ClientUser[];
  invoices: Invoice[];
  auditLog: AuditLogEntry[];
  formResponseGroups: FormResponseGroup[];
}

export interface AddClientUserPayload {
  clientId: string;
  fullName: string;
  email: string;
  actor: string;
}

export interface CreateSubscriptionPayload {
  /** The OnboardingRequest uuid `ClientDetailPage.tsx` is routed on —
   * used only for this mutation's own cache-invalidation tag, not sent to
   * the backend (which keys off `realClientId` below). */
  clientId: string;
  /** The real `Client.id` — what the new subscription is actually created
   * against server-side. */
  realClientId: string;
  clientName: string;
  /** The selected Package's real backend UUID (`Package.id`). */
  planId: string;
  /** Which of the Plan's own priced tiers to bill on — translated to the
   * raw backend `BillingCycle` enum by this mutation's own `query()`. */
  priceType: PriceType;
  notes?: string;
}

export interface UpdateFormResponsePayload {
  /** The onboarding request's own uuid — same id `ClientDetailPage.tsx` is
   * routed on (`/clients/:onboardingRequestId`). */
  onboardingRequestId: string;
  /** The real backend Product uuid — `FormResponseGroup.productId`. */
  productId: string;
  responses: Record<string, unknown>;
}

// ---- API slice --------------------------------------------------------------

/** One credit from a Credit and Cancel cancellation. */
export interface ClientCredit {
  id: string;
  amountCents: number;
  currency: string;
  /** AVAILABLE — can still be spent; APPLIED — used on a later charge. */
  status: 'AVAILABLE' | 'APPLIED' | 'VOIDED';
  source: string;
  createdAt: string;
  appliedAt: string | null;
}

/** A client's credit balance (Credit and Cancel). */
export interface ClientCredits {
  availableCents: number;
  appliedCents: number;
  currency: string;
  credits: ClientCredit[];
}

const clientsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getClients: build.query<Client[], ClientListFilters | void>({
      // Real unpaginated backend route (`GET onboarding-requests/dropdown`,
      // 2026-09-22), not a padded `limit=100` on the paginated one — every
      // list page here fetches one batch and filters/searches client-side.
      query: () => 'onboarding-requests/dropdown',
      transformResponse: (raw: BackendCustomer[], _meta, filters) => {
        const search = (filters as ClientListFilters | void)?.search?.trim().toLowerCase() ?? '';
        const mapped = raw.map((c) => toFrontendClient(c));
        return search
          ? mapped.filter(
              (c) =>
                c.name.toLowerCase().includes(search) ||
                c.id.toLowerCase().includes(search) ||
                c.contactEmail.toLowerCase().includes(search),
            )
          : mapped;
      },
      providesTags: (result) =>
        result
          ? [
              ...result.map((c) => ({ type: 'Client' as const, id: c.id })),
              { type: 'Client' as const, id: 'LIST' },
            ]
          : [{ type: 'Client' as const, id: 'LIST' }],
    }),

    /**
     * Real, server-side paginated committed onboarding requests, for
     * OnboardingRequestsListPage's "Onboarding Requests" table — deliberately
     * separate from `getClients` (kept unpaginated for its own picker
     * consumers: ClientUsersPage's client filter, AddClientUserDialog's
     * client picker), same reasoning as getCompaniesDropdown. Drafts
     * (`getOnboardingDraftsQuery`) are merged in client-side by the list page
     * and stay unpaginated by design — there's no server-side draft count to
     * page against without conflating two independently-paginated sources.
     */
    getOnboardingFilterOptions: build.query<OnboardingFilterOptions, void>({
      query: () => 'onboarding-requests/filter-options',
    }),

    getOnboardingRequestsList: build.query<OnboardingRequestsPageResult, OnboardingRequestsListFilters | void>({
      query: (filters) => ({
        url: 'onboarding-requests',
        params: {
          limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE,
          page: filters?.page ?? 1,
          ...(filters?.sort && { sort: filters.sort }),
          ...(filters?.search && { search: filters.search }),
          ...(filters?.status && filters.status !== 'all' && { status: filters.status }),
          ...(filters?.source && { source: filters.source }),
        },
      }),
      transformResponse: (raw: PaginatedResponse<BackendCustomer>): OnboardingRequestsPageResult => ({
        rows: raw.data.map((c) => toFrontendClient(c)),
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((c) => ({ type: 'Client' as const, id: c.id })),
              { type: 'Client' as const, id: 'LIST' },
            ]
          : [{ type: 'Client' as const, id: 'LIST' }],
    }),

    // By the Client's own UUID (`client.realClientId`), not the onboarding
    // request id the client page is keyed on. Refreshed with the
    // subscription list, since a Credit and Cancel creates the credit.
    getClientCredits: build.query<ClientCredits, string>({
      query: (clientUuid) => `billing/clients/${clientUuid}/credits`,
      providesTags: [{ type: 'Subscription', id: 'LIST' }],
    }),

    getClientById: build.query<ClientDetailBundle, string>({
      query: (id) => `onboarding-requests/${id}`,
      transformResponse: (raw: BackendCustomerWithRelations) => {
        const client = toFrontendClient(raw, raw.subscriptions);
        const companyName = raw.client.company.companyName;
        return {
          client,
          products: deriveProducts(raw.subscriptions),
          // The Client's own name, NOT the parent Company's — a Company can
          // hold several Clients, so these can legitimately differ (see
          // toFrontendClient's own clientName/name split above). Every
          // Pause/Cancel dialog and toast opened from this page's
          // Subscriptions tab renders subscription.clientName directly, so
          // passing companyName here mislabeled every row with the wrong
          // name whenever the two differed.
          subscriptions: raw.subscriptions.map((s) =>
            toFrontendSubscription(s, raw.id, raw.client.clientName),
          ),
          clientUsers: raw.client.userAssignments.map((a) =>
            toFrontendClientUser(a, raw.id, raw.client.clientName, companyName),
          ),
          activity: [],
          usageRows: [],
          invoices: [],
          auditLog: [],
          formResponseGroups: raw.onboardingFormResponses.map((fr) => ({
            productId: fr.product.id,
            productName: fr.product.name,
            responses: fr.responses,
          })),
        };
      },
      providesTags: (_result, _error, clientId) => [
        { type: 'Client', id: clientId },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
        // So resend/deactivate/reactivate on this client's own Users tab
        // (all invalidate this tag) refetch this query too, not just the
        // separate global Client Users page's own list.
        { type: 'ClientUser', id: 'LIST' },
      ],
    }),

    /** Onboarding Requests list's "Continue" action for a self-registered
     * (DRAFT/PENDING_FORMS, no staff wizard click-through) row — re-sends
     * that client's own resume-link email on demand and returns the URL
     * too, so staff can copy/share it directly without relying on the
     * email arriving. See `OnboardingRequestService.resendClientResumeLink`'s
     * own doc comment (backend) for why this exists instead of a plain
     * `Continue` link into the internal wizard. */
    resendOnboardingResumeLink: build.mutation<{ resumeUrl: string; sentTo: string | null }, string>({
      query: (onboardingRequestId) => ({
        url: `onboarding-requests/${onboardingRequestId}/resend-resume-link`,
        method: 'POST',
      }),
    }),

    /** Onboarding Requests list's "Send payment link" — collects a first
     * payment again: e-mails the open invoice after a failed (returned /
     * unverified) payment, or has Stripe re-send an unpaid Payment Link. */
    sendFirstPaymentLink: build.mutation<{ hostedInvoiceUrl: string | null; sentTo: string | null }, string>({
      query: (onboardingRequestId) => ({
        url: `onboarding/${onboardingRequestId}/first-payment-link`,
        method: 'POST',
      }),
    }),

    // ---- Write mutations (still mock — no backend update endpoints yet) ----

    // Real backend call — POST onboarding-requests/:onboarding_request_id/users
    // (OnboardingRequestService.addSingleUser). Returns only { id }, not a full
    // ClientUser row; invalidating both tags below refetches the request detail
    // (which carries client.users) and the Client Users page's own list, so
    // both pick up the real new row.
    addClientUser: build.mutation<{ id: string }, AddClientUserPayload>({
      query: ({ clientId, fullName, email }) => ({
        url: `onboarding-requests/${clientId}/users`,
        method: 'POST',
        body: { name: fullName, email },
      }),
      invalidatesTags: (_result, _error, { clientId }) => [
        { type: 'Client', id: clientId },
        { type: 'ClientUser', id: 'LIST' },
      ],
    }),

    createSubscription: build.mutation<Subscription, CreateSubscriptionPayload>({
      query: ({ realClientId, planId, priceType, notes }) => ({
        url: 'subscriptions',
        method: 'POST',
        body: {
          clientId: realClientId,
          planId,
          billingCycle: PRICE_TYPE_TO_BACKEND_CYCLE[priceType],
          ...(notes && { notes }),
        },
      }),
      transformResponse: (raw: BackendCreatedSubscriptionDto): Subscription => ({
        id: raw.id,
        subscriptionId: raw.subscriptionId,
        clientId: raw.clientId,
        clientName: raw.clientName,
        productOrPackage: raw.productOrPackage,
        planName: raw.planName,
        amount: raw.amount,
        billingCycle: BILLING_CYCLE_MAP[raw.billingCycle],
        status: SUBSCRIPTION_STATUS_MAP[raw.status] ?? 'pending',
        currentBillingDate: raw.currentBillingDate ? raw.currentBillingDate.slice(0, 10) : null,
        nextBillingDate: raw.nextBillingDate ? raw.nextBillingDate.slice(0, 10) : null,
        stripeSubscriptionId: raw.stripeSubscriptionId ?? undefined,
        pauseReason: raw.pauseReason ?? undefined,
      }),
      invalidatesTags: (_result, _error, { clientId }) => [
        { type: 'Client', id: clientId },
        { type: 'Subscription', id: 'LIST' },
      ],
    }),

    // Real backend call — PATCH onboarding/:id/form-responses/:productId
    // (OnboardingService.updateFormResponse). Staff correction of one
    // product's already-submitted onboarding form answers, from the Client
    // Detail page's Forms tab "Edit" button — distinct from the wizard's own
    // bulk PUT .../forms step, and never changes the request's status.
    updateFormResponse: build.mutation<void, UpdateFormResponsePayload>({
      query: ({ onboardingRequestId, productId, responses }) => ({
        url: `onboarding/${onboardingRequestId}/form-responses/${productId}`,
        method: 'PATCH',
        body: { responses },
      }),
      invalidatesTags: (_result, _error, { onboardingRequestId }) => [
        { type: 'Client', id: onboardingRequestId },
      ],
    }),
  }),
});

export const {
  useGetClientsQuery,
  useGetOnboardingRequestsListQuery,
  useGetOnboardingFilterOptionsQuery,
  useResendOnboardingResumeLinkMutation,
  useSendFirstPaymentLinkMutation,
  useGetClientByIdQuery,
  useGetClientCreditsQuery,
  useAddClientUserMutation,
  useCreateSubscriptionMutation,
  useUpdateFormResponseMutation,
} = clientsApi;
