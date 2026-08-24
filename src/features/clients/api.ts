import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  activity,
  addSubscription,
  auditLog,
  clientUsers,
  clients,
  invoices,
  mutateClient,
  nextStripeSubscriptionId,
  nextSubscriptionId,
  plans,
  products,
  pushActivity,
  pushAuditEntry,
  pushClientUser,
  registrationRequests,
  subscriptions,
  usageRows,
} from '@/lib/api/mockDb';
import type {
  ActivityEntry,
  AuditLogEntry,
  BillingCycle,
  Client,
  ClientUser,
  CompanySize,
  Industry,
  Invoice,
  Product,
  ProductId,
  Subscription,
  UsageRow,
} from '@/types/domain';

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

const clientsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getClients: build.query<Client[], ClientListFilters | void>({
      queryFn: (filters) => {
        const search = filters?.search?.trim().toLowerCase() ?? '';
        const rows = search
          ? clients.filter(
              (c) =>
                c.name.toLowerCase().includes(search) ||
                c.id.toLowerCase().includes(search) ||
                c.contactEmail.toLowerCase().includes(search),
            )
          : clients;
        return withLatency(rows);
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
      queryFn: (clientId) => {
        const client = clients.find((c) => c.id === clientId);
        if (!client) {
          return Promise.resolve({
            error: { status: 404, message: `Client ${clientId} not found` },
          });
        }
        const reg = registrationRequests.find(
          (r) => r.contactEmail.toLowerCase() === client.contactEmail.toLowerCase(),
        );
        const bundle: ClientDetailBundle = {
          client,
          products: products.filter((p) => client.productIds.includes(p.id)),
          subscriptions: subscriptions.filter((s) => s.clientId === clientId),
          activity: activity.filter((a) => a.targetClientId === clientId),
          usageRows: usageRows.filter((u) => u.clientId === clientId),
          clientUsers: clientUsers.filter((u) => u.clientId === clientId),
          invoices: invoices.filter((i) => i.clientId === clientId),
          auditLog: auditLog.filter((e) => e.clientId === clientId),
          formResponses: reg?.formResponses ?? [],
        };
        return withLatency(bundle);
      },
      providesTags: (_result, _error, clientId) => [
        { type: 'Client', id: clientId },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
      ],
    }),

    updateClient: build.mutation<Client, UpdateClientPayload>({
      queryFn: ({ id, actor, ...patch }) => {
        const updated = mutateClient(id, (c) => ({ ...c, ...patch }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, message: `Client ${id} not found` },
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
            error: { status: 404, message: `Client ${clientId} not found` },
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
            error: { status: 404, message: 'Client, plan, or product not found' },
          });
        }
        const amount = billingCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice;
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
