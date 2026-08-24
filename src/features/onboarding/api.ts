import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  addClient,
  addSubscription,
  clients,
  nextClientId,
  nextStripeSubscriptionId,
  nextSubscriptionId,
  plans,
  products as productsSeed,
  pushActivity,
} from '@/lib/api/mockDb';
import type {
  BillingCycle,
  Client,
  Industry,
  ProductId,
  Subscription,
} from '@/types/domain';

/**
 * Onboarding-activate mutation. In Phase 2 this becomes a POST to
 * `/api/onboarding/activate` and the backend fans out to Stripe, ATS,
 * Funnel, and the notification service. Phase 1 does the equivalent
 * writes against the mock DB in-process so downstream screens
 * (dashboard, clients list, subscriptions) update on cache refetch.
 */

export interface ActivateOnboardingArgs {
  company: {
    name: string;
    registrationNumber?: string;
    contactName: string;
    jobTitle?: string;
    contactEmail: string;
    contactPhone?: string;
    address: string;
    industry: string;
    companySize: string;
  };
  productIds: ProductId[];
  planId: string;
  billing: {
    cycle: BillingCycle;
    billingEmail: string;
    firstBillingDate: string;
  };
  paymentMethod: 'stripe_link' | 'test_paid';
  productForm: Record<string, string | undefined>;
  users: { fullName: string; email: string; isPrimary: boolean }[];
  actor: string;
}

export interface ActivateOnboardingResult {
  clientId: string;
  subscriptionId: string;
}

const INDUSTRY_FALLBACK: Industry = 'Technology';

function coerceIndustry(value: string): Industry {
  const known: Industry[] = [
    'Logistics',
    'Retail',
    'Manufacturing',
    'Healthcare',
    'Services',
    'Technology',
  ];
  return known.includes(value as Industry) ? (value as Industry) : INDUSTRY_FALLBACK;
}

const onboardingApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    activateOnboarding: build.mutation<
      ActivateOnboardingResult,
      ActivateOnboardingArgs
    >({
      queryFn: (args) => {
        // Duplicate-email guard: if an existing client already uses this contact
        // email, refuse rather than silently creating a duplicate customer.
        if (
          clients.some(
            (c) =>
              c.contactEmail.toLowerCase() ===
              args.company.contactEmail.toLowerCase(),
          )
        ) {
          return Promise.resolve({
            error: {
              status: 409,
              message: `A customer with contact ${args.company.contactEmail} already exists.`,
            },
          });
        }

        const plan = plans.find((p) => p.id === args.planId);
        if (!plan) {
          return Promise.resolve({
            error: { status: 400, message: `Unknown plan: ${args.planId}` },
          });
        }

        const clientId = nextClientId();
        const subscriptionId = nextSubscriptionId();
        const stripeSubscriptionId = nextStripeSubscriptionId();
        const now = new Date().toISOString();
        const amount =
          args.billing.cycle === 'annual' ? plan.annualPrice : plan.monthlyPrice;

        const productNames = args.productIds
          .map((id) => productsSeed.find((p) => p.id === id)?.name ?? id)
          .join(' + ');

        const client: Client = {
          id: clientId,
          name: args.company.name,
          industry: coerceIndustry(args.company.industry),
          contactName: args.company.contactName,
          contactEmail: args.company.contactEmail,
          contactPhone: args.company.contactPhone,
          status: 'active',
          productIds: args.productIds,
          mrr: args.billing.cycle === 'annual' ? Math.round(amount / 12) : amount,
          clientUserCount: args.users.length,
          usagePct: 0,
          nextBillingDate: args.billing.firstBillingDate,
          createdAt: now.slice(0, 10),
        };

        const subscription: Subscription = {
          id: subscriptionId,
          clientId,
          clientName: client.name,
          productOrPackage: productNames,
          planName: plan.name,
          amount,
          billingCycle: args.billing.cycle,
          status: 'active',
          nextBillingDate: args.billing.firstBillingDate,
          stripeSubscriptionId,
          lifecycle: [
            {
              at: now,
              actor: args.actor,
              action: 'resumed',
              reason: 'Initial activation',
            },
          ],
        };

        addClient(client);
        addSubscription(subscription);
        pushActivity({
          id: crypto.randomUUID(),
          timestamp: now,
          actor: args.actor,
          kind: 'onboarding.completed',
          targetClientId: clientId,
          targetClientName: client.name,
          note: `Activated ${plan.name} · ${productNames} · ${args.users.length} user(s) invited`,
        });

        return withLatency({ clientId, subscriptionId }, 320);
      },
      invalidatesTags: [
        { type: 'Client', id: 'LIST' },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Activity', id: 'LIST' },
        { type: 'Dashboard', id: 'LIST' },
      ],
    }),
  }),
});

export const { useActivateOnboardingMutation } = onboardingApi;
