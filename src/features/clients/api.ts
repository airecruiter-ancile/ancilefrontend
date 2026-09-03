import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  addSubscription,
  clients,
  mutateClient,
  nextStripeSubscriptionId,
  nextSubscriptionId,
  plans,
  products,
  pushActivity,
  pushAuditEntry,
  pushClientUser,
} from '@/lib/api/mockDb';
import type {
  ActivityEntry,
  AuditLogEntry,
  BillingCycle,
  Client,
  ClientStatus,
  ClientUser,
  ClientUserStatus,
  CompanySize,
  Industry,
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

interface BackendCustomer {
  id: string;
  customerId: number;
  customerCode: string;
  name: string;
  registrationNumber: string | null;
  primaryContactName: string;
  jobTitle: string | null;
  primaryEmail: string;
  phone: string | null;
  address: string | null;
  industry: string | null;
  companySize: string | null;
  status: 'DRAFT' | 'ACTIVE' | 'INACTIVE';
  onboardingStatus: OnboardingStatus;
  registrationSource: RegistrationSource;
  stripeCustomerId: string | null;
  productId: number | null;
  subscriptionId: number | null;
  // Only present on the list endpoint (/customers) — the detail endpoint
  // (/customers/:id) returns the full clientUsers/subscriptions arrays instead.
  clientUserCount?: number;
  subscriptionName?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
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
  customerId: number;
  productId: number;
  planId: number;
  billingCycle: 'MONTHLY' | 'ANNUAL';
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

interface BackendClientUser {
  id: string;
  clientUserId: number;
  customerId: number;
  tenantId: number | null;
  email: string;
  name: string;
  status: 'INVITED' | 'ACTIVE' | 'INACTIVE';
  isPrimary: boolean;
  invitedAt: string | null;
  activatedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface BackendTenant {
  id: string;
  tenantId: number;
  customerId: number;
  name: string;
  status: 'ACTIVE' | 'INACTIVE';
}

interface BackendCustomerWithRelations extends BackendCustomer {
  tenant: BackendTenant | null;
  subscriptions: BackendSubscription[];
  clientUsers: BackendClientUser[];
}

// ---- Mapping helpers --------------------------------------------------------

const CUSTOMER_STATUS_MAP: Record<BackendCustomer['status'], ClientStatus> = {
  DRAFT: 'draft',
  ACTIVE: 'active',
  INACTIVE: 'suspended',
};

const SUBSCRIPTION_STATUS_MAP: Record<BackendSubscription['status'], SubscriptionStatus> = {
  PENDING: 'pending',
  ACTIVE: 'active',
  PAUSED: 'paused',
  SUSPENDED: 'suspended',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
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

const NUMERIC_PRODUCT_UUID_MAP: Record<number, string> = {
  1: 'a1b2c3d4-e5f6-4789-abcd-000000000001',
  2: 'a1b2c3d4-e5f6-4789-abcd-000000000002',
  3: 'a1b2c3d4-e5f6-4789-abcd-000000000003',
};

function toFrontendClient(c: BackendCustomer, subs: BackendSubscription[] = [], users: BackendClientUser[] = []): Client {
  const productIds = subs.length > 0
    ? [...new Set(subs.map((s) => FRONTEND_PRODUCT_ID_MAP[s.productId]).filter(Boolean) as ProductId[])]
    : (c.productId !== null && FRONTEND_PRODUCT_ID_MAP[c.productId] ? [FRONTEND_PRODUCT_ID_MAP[c.productId]] : []);
  const nextBillingDate = subs.find((s) => s.nextBillingDate)?.nextBillingDate ?? null;

  return {
    id: c.id,
    customerId: c.customerId,
    customerCode: c.customerCode,
    name: c.name,
    industry: (c.industry as Industry | null) ?? 'Technology',
    contactName: c.primaryContactName,
    contactJobTitle: c.jobTitle ?? undefined,
    contactEmail: c.primaryEmail,
    contactPhone: c.phone ?? undefined,
    status: CUSTOMER_STATUS_MAP[c.status] ?? 'draft',
    onboardingStatus: c.onboardingStatus,
    registrationSource: c.registrationSource,
    productIds,
    mrr: 0,
    clientUserCount: c.clientUserCount ?? users.length,
    usagePct: 0,
    nextBillingDate: nextBillingDate ? nextBillingDate.slice(0, 10) : null,
    createdAt: c.createdAt.slice(0, 10),
    registrationNo: c.registrationNumber ?? undefined,
    companySize: c.companySize as CompanySize | undefined,
    address: c.address ?? undefined,
    stripeCustomerId: c.stripeCustomerId ?? undefined,
    subscriptionSummary: c.subscriptionName ?? undefined,
  };
}

function toFrontendSubscription(s: BackendSubscription, clientId: string, clientName: string): Subscription {
  const productName = PRODUCT_NAME_MAP[s.productId] ?? String(s.productId);
  return {
    id: s.id,
    clientId,
    clientName,
    productOrPackage: productName,
    planName: '',
    amount: 0,
    billingCycle: s.billingCycle === 'MONTHLY' ? 'monthly' : 'annual',
    status: SUBSCRIPTION_STATUS_MAP[s.status] ?? 'pending',
    nextBillingDate: s.nextBillingDate ? s.nextBillingDate.slice(0, 10) : null,
    stripeSubscriptionId: s.stripeSubscriptionId ?? undefined,
    pauseReason: s.pauseReason ?? undefined,
  };
}

function toFrontendClientUser(u: BackendClientUser, clientId: string, clientName: string): ClientUser {
  return {
    id: u.id,
    fullName: u.name,
    email: u.email,
    clientId,
    clientName,
    status: u.status.toLowerCase() as ClientUserStatus,
    invitedAt: u.invitedAt ?? u.createdAt,
    activatedAt: u.activatedAt ?? undefined,
    createdBy: u.createdBy,
    funnelAccess: 'pending',
  };
}

function deriveProducts(subs: BackendSubscription[]): Product[] {
  const seen = new Set<number>();
  const result: Product[] = [];
  for (const sub of subs) {
    if (seen.has(sub.productId)) continue;
    seen.add(sub.productId);
    const frontendId = FRONTEND_PRODUCT_ID_MAP[sub.productId];
    const backendId = NUMERIC_PRODUCT_UUID_MAP[sub.productId] ?? '';
    if (frontendId) {
      result.push({
        id: frontendId,
        backendId,
        name: PRODUCT_NAME_MAP[sub.productId] ?? String(sub.productId),
        productCode: '',
        productType: 'STARTER',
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

interface ClientDetailBundle {
  client: Client;
  products: Product[];
  subscriptions: Subscription[];
  activity: ActivityEntry[];
  usageRows: UsageRow[];
  clientUsers: ClientUser[];
  invoices: Invoice[];
  auditLog: AuditLogEntry[];
  formResponses: { label: string; value: string }[];
}

export interface UpdateClientPayload {
  id: string;
  actor: string;
  companyLegalName: string;
  registrationNo?: string;
  industry: Industry;
  companySize?: CompanySize;
  address?: string;
  contactName: string;
  contactJobTitle?: string;
  contactEmail: string;
  contactPhone?: string;
}

export interface AddClientUserPayload {
  clientId: string;
  fullName: string;
  email: string;
  actor: string;
}

export interface CreateSubscriptionPayload {
  clientId: string;
  productId: ProductId;
  planId: string;
  billingCycle: BillingCycle;
  startDate: string;
  notes?: string;
  actor: string;
}

// ---- API slice --------------------------------------------------------------

const clientsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getClients: build.query<Client[], ClientListFilters | void>({
      query: () => 'customers?limit=100',
      transformResponse: (raw: PaginatedResponse<BackendCustomer>, _meta, filters) => {
        const search = (filters as ClientListFilters | void)?.search?.trim().toLowerCase() ?? '';
        const mapped = raw.data.map((c) => toFrontendClient(c));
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

    getClientById: build.query<ClientDetailBundle, string>({
      query: (id) => `customers/${id}`,
      transformResponse: (raw: BackendCustomerWithRelations) => {
        const client = toFrontendClient(raw, raw.subscriptions, raw.clientUsers);
        return {
          client,
          products: deriveProducts(raw.subscriptions),
          subscriptions: raw.subscriptions.map((s) => toFrontendSubscription(s, raw.id, raw.name)),
          clientUsers: raw.clientUsers.map((u) => toFrontendClientUser(u, raw.id, raw.name)),
          activity: [],
          usageRows: [],
          invoices: [],
          auditLog: [],
          formResponses: [],
        };
      },
      providesTags: (_result, _error, clientId) => [
        { type: 'Client', id: clientId },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    // ---- Write mutations (still mock — no backend update endpoints yet) ----

    updateClient: build.mutation<Client, UpdateClientPayload>({
      queryFn: ({ id, actor, ...patch }) => {
        const updated = mutateClient(id, (c) => ({ ...c, ...patch }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Client ${id} not found` } },
          });
        }
        pushAuditEntry({
          id: `audit-upd-${Date.now()}`,
          action: 'customer.updated',
          entity: id,
          summary: `${updated.name} — customer details updated`,
          actor,
          actorKind: 'staff',
          clientId: id,
          clientName: updated.name,
          occurredAt: new Date().toISOString(),
        });
        pushActivity({
          id: `act-upd-${Date.now()}`,
          timestamp: new Date().toISOString(),
          actor,
          kind: 'plan.updated',
          targetClientId: id,
          targetClientName: updated.name,
          note: `${updated.name} customer details updated`,
        });
        return withLatency(updated);
      },
      invalidatesTags: (_result, _error, { id }) => [
        { type: 'Client', id },
        { type: 'Client', id: 'LIST' },
      ],
    }),

    addClientUser: build.mutation<ClientUser, AddClientUserPayload>({
      queryFn: ({ clientId, fullName, email, actor }) => {
        const client = clients.find((c) => c.id === clientId);
        if (!client) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Client ${clientId} not found` } },
          });
        }
        const newUser: ClientUser = {
          id: `CU-${Date.now()}`,
          fullName,
          email,
          clientId,
          clientName: client.name,
          status: 'invited',
          invitedAt: new Date().toISOString(),
          createdBy: actor,
          funnelAccess: 'pending',
        };
        pushClientUser(newUser);
        pushAuditEntry({
          id: `audit-usr-${Date.now()}`,
          action: 'user.invited',
          entity: newUser.id,
          summary: `${fullName} invited to ${client.name}`,
          actor,
          actorKind: 'staff',
          clientId,
          clientName: client.name,
          occurredAt: new Date().toISOString(),
        });
        pushActivity({
          id: `act-usr-${Date.now()}`,
          timestamp: new Date().toISOString(),
          actor,
          kind: 'client.user.invited',
          targetClientId: clientId,
          targetClientName: client.name,
          note: `${fullName} invited to ${client.name}`,
        });
        return withLatency(newUser);
      },
      invalidatesTags: (_result, _error, { clientId }) => [
        { type: 'Client', id: clientId },
      ],
    }),

    createSubscription: build.mutation<Subscription, CreateSubscriptionPayload>({
      queryFn: ({ clientId, productId, planId, billingCycle, startDate, notes, actor }) => {
        const client = clients.find((c) => c.id === clientId);
        const plan = plans.find((p) => p.id === planId);
        const product = products.find((p) => p.id === productId);
        if (!client || !plan || !product) {
          return Promise.resolve({
            error: { status: 404, data: { message: 'Client, plan, or product not found' } },
          });
        }
        const amount = plan.price;
        const startDateObj = new Date(startDate);
        const nextBilling = new Date(startDateObj);
        if (billingCycle === 'annual') {
          nextBilling.setFullYear(nextBilling.getFullYear() + 1);
        } else {
          nextBilling.setMonth(nextBilling.getMonth() + 1);
        }
        const newSub: Subscription = {
          id: nextSubscriptionId(),
          clientId,
          clientName: client.name,
          productOrPackage: product.name,
          planName: plan.name,
          amount,
          billingCycle,
          status: 'active',
          nextBillingDate: nextBilling.toISOString().split('T')[0],
          stripeSubscriptionId: nextStripeSubscriptionId(),
          pauseReason: notes,
          lifecycle: [],
        };
        addSubscription(newSub);
        pushAuditEntry({
          id: `audit-sub-${Date.now()}`,
          action: 'subscription.resumed',
          entity: newSub.id,
          summary: `${plan.name} subscription created for ${client.name}`,
          actor,
          actorKind: 'staff',
          clientId,
          clientName: client.name,
          occurredAt: new Date().toISOString(),
        });
        pushActivity({
          id: `act-sub-${Date.now()}`,
          timestamp: new Date().toISOString(),
          actor,
          kind: 'subscription.resumed',
          targetClientId: clientId,
          targetClientName: client.name,
          note: `${plan.name} subscription added to ${client.name}`,
        });
        return withLatency(newSub);
      },
      invalidatesTags: (_result, _error, { clientId }) => [
        { type: 'Client', id: clientId },
        { type: 'Subscription', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useGetClientsQuery,
  useGetClientByIdQuery,
  useUpdateClientMutation,
  useAddClientUserMutation,
  useCreateSubscriptionMutation,
} = clientsApi;
