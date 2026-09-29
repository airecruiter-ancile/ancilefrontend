import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  addSubscription,
  nextStripeSubscriptionId,
  nextSubscriptionId,
  pushActivity,
} from '@/lib/api/mockDb';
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
  Product,
  ProductId,
  RegistrationSource,
  Subscription,
  SubscriptionStatus,
  UsageRow,
} from '@/types/domain';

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
  // product" productId above) — list-endpoint only, same reason as above.
  productIds?: number[];
  // Resolved server-side from the raw createdBy staff-user id — list-endpoint
  // only (same reason as clientUserCount/productIds above). Null when the
  // creator can't be resolved (e.g. deactivated/deleted staff account).
  createdByName?: string | null;
  // The current subscription's price for its own billing cycle — list-endpoint
  // only. Null when there's no current subscription yet (e.g. still DRAFT).
  amount?: number | null;
  // True only once the current subscription's status is ACTIVE — list-endpoint only.
  paid?: boolean;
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
  // The parent OnboardingRequest's own `subscriptionId` FK (its Main
  // package's subscriptionId) — this row IS the Main package iff its own
  // `subscriptionId` above equals this. Absent on older/narrower includes.
  onboardingRequest?: { subscriptionId: number | null };
  productId: number;
  // Every product the subscribed package bundles (BUNDLED plans only —
  // absent/empty for an INDIVIDUAL plan, which has no products beyond its
  // own productId above).
  plan?: { packageProducts?: { productId: number }[] };
  planId: number;
  billingCycle: 'WEEKLY_ONLY' | 'MONTHLY_ONLY' | 'ANNUAL_ONLY' | 'BOTH';
  billingEmail: string;
  firstBillingDate: string;
  status: 'PENDING' | 'ACTIVE' | 'PAUSED' | 'SUSPENDED' | 'CANCELLED' | 'EXPIRED';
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
    : c.productIds && c.productIds.length > 0
      ? [...new Set(c.productIds)]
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
    name: (hasDetail ? c.client.company.companyName : c.companyName) ?? '',
    industry: 'Technology',
    contactName: contact?.clientUser.name ?? '',
    contactEmail: contact?.clientUser.email ?? '',
    contactPhone: contact?.clientUser.phone ?? undefined,
    status: ONBOARDING_STATUS_TO_CLIENT_STATUS[c.status] ?? 'draft',
    onboardingStatus: c.status,
    registrationSource: c.registrationSource,
    productIds,
    amount: c.amount ?? null,
    paid: c.paid ?? false,
    mrr: 0,
    clientUserCount: c.clientUserCount ?? (hasDetail ? c.client.userAssignments.length : 0),
    usagePct: 0,
    nextBillingDate: nextBillingDate ? nextBillingDate.slice(0, 10) : null,
    createdAt: c.createdAt.slice(0, 10),
    createdByName: c.createdByName ?? null,
    stripeCustomerId: (hasDetail ? c.client.stripeCustomerId : undefined) ?? undefined,
    clientEmail: (hasDetail ? c.client.email : undefined) ?? undefined,
    clientName: (hasDetail ? c.client.clientName : c.clientName) ?? undefined,
    clientCode: hasDetail ? c.client.clientCode : undefined,
    companyCode: hasDetail ? c.client.company.companyCode : undefined,
    companyStatus: hasDetail ? COMPANY_STATUS_MAP[c.client.company.status] : undefined,
    subscriptionSummary: c.subscriptionName ?? undefined,
  };
}

function toFrontendSubscription(s: BackendSubscription, clientId: string, clientName: string): Subscription {
  const productName = PRODUCT_NAME_MAP[s.productId] ?? String(s.productId);
  return {
    id: s.id,
    subscriptionId: s.subscriptionId,
    clientId,
    clientName,
    productOrPackage: productName,
    planName: '',
    amount: 0,
    billingCycle: BILLING_CYCLE_MAP[s.billingCycle],
    status: SUBSCRIPTION_STATUS_MAP[s.status] ?? 'pending',
    currentBillingDate: s.firstBillingDate ? s.firstBillingDate.slice(0, 10) : null,
    nextBillingDate: s.nextBillingDate ? s.nextBillingDate.slice(0, 10) : null,
    stripeSubscriptionId: s.stripeSubscriptionId ?? undefined,
    pauseReason: s.pauseReason ?? undefined,
    onboardingRequestId: s.onboardingRequestId,
    isMain: s.onboardingRequest ? s.onboardingRequest.subscriptionId === s.subscriptionId : undefined,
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

export interface OnboardingRequestsListFilters {
  search?: string;
  status?: OnboardingStatus | 'all';
  page?: number;
  pageSize?: number;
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
  clientId: string;
  /** Resolved by the caller from its own already-fetched real client data —
   * this mutation is still mock (no real create-subscription endpoint yet),
   * and the mock write only needs it for its own subscription record's
   * display name, not a lookup. */
  clientName: string;
  productId: ProductId;
  /** Resolved by the caller from real `/products` data — same reasoning as
   * `planName` below, no local product catalogue to look this up from. */
  productName: string;
  /** The selected Package's real backend UUID (`Package.id`) — not looked up locally; carried through for a future real create-subscription endpoint. */
  planId: string;
  /** Package name + billing cycle, resolved by the caller from real `/packages` data — no local plan catalogue to look this up from any more. */
  planName: string;
  amount: number;
  billingCycle: BillingCycle;
  startDate: string;
  notes?: string;
  actor: string;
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
    getOnboardingRequestsList: build.query<OnboardingRequestsPageResult, OnboardingRequestsListFilters | void>({
      query: (filters) => ({
        url: 'onboarding-requests',
        params: {
          limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE,
          page: filters?.page ?? 1,
          ...(filters?.search && { search: filters.search }),
          ...(filters?.status && filters.status !== 'all' && { status: filters.status }),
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

    getClientById: build.query<ClientDetailBundle, string>({
      query: (id) => `onboarding-requests/${id}`,
      transformResponse: (raw: BackendCustomerWithRelations) => {
        const client = toFrontendClient(raw, raw.subscriptions);
        const companyName = raw.client.company.companyName;
        return {
          client,
          products: deriveProducts(raw.subscriptions),
          subscriptions: raw.subscriptions.map((s) => toFrontendSubscription(s, raw.id, companyName)),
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
      queryFn: ({ clientId, clientName, productName, planName, amount, billingCycle, startDate, notes, actor }) => {
        const startDateObj = new Date(startDate);
        const nextBilling = new Date(startDateObj);
        if (billingCycle === 'annual') {
          nextBilling.setFullYear(nextBilling.getFullYear() + 1);
        } else {
          nextBilling.setMonth(nextBilling.getMonth() + 1);
        }
        const newSubId = nextSubscriptionId();
        const newSub: Subscription = {
          id: newSubId,
          subscriptionId: Number(newSubId.replace(/\D/g, '')),
          clientId,
          clientName,
          productOrPackage: productName,
          planName,
          amount,
          billingCycle,
          status: 'active',
          currentBillingDate: startDateObj.toISOString().split('T')[0],
          nextBillingDate: nextBilling.toISOString().split('T')[0],
          stripeSubscriptionId: nextStripeSubscriptionId(),
          pauseReason: notes,
          lifecycle: [],
        };
        addSubscription(newSub);
        pushActivity({
          id: `act-sub-${Date.now()}`,
          timestamp: new Date().toISOString(),
          actor,
          kind: 'subscription.resumed',
          targetClientId: clientId,
          targetClientName: clientName,
          note: `${planName} subscription added to ${clientName}`,
        });
        return withLatency(newSub);
      },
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
  useGetClientByIdQuery,
  useAddClientUserMutation,
  useCreateSubscriptionMutation,
  useUpdateFormResponseMutation,
} = clientsApi;
