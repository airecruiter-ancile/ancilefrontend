/**
 * Phase 1 in-memory data source. Consumed by baseApi's fakeBaseQuery.
 * Swap for real fetchBaseQuery in Phase 2 — endpoints keep their signatures.
 *
 * Seed values track the V2 clickable prototype (Ancile_BM_Prototype_V2.html)
 * so screens render the same customers, prices, and states as the BRD examples.
 * Prices are USD (BRD §17 — multi-currency deferred).
 *
 * Mutable exports: `subscriptions` and `activity` are updated in place by
 * mutation endpoints so cache-invalidation-driven refetches return fresh data.
 * Do not treat them as frozen — read the current array, don't cache it.
 */

import type {
  ActionItem,
  ActivityEntry,
  BillingKpis,
  ClientUser,
  DashboardKpis,
  StaffUser,
  Subscription,
  SystemHealthEntry,
  SystemSettings,
  UsageHighlight,
  UsageRow,
  WebhookEvent,
} from '@/types/domain';

// ---------------------------------------------------------------- Subscriptions

export const subscriptions: Subscription[] = [
  {
    id: 'SUB-501',
    subscriptionId: 501,
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
    productOrPackage: 'AI Recruitment',
    planName: 'AI Standard',
    amount: 2_400,
    billingCycle: 'monthly',
    status: 'active',
    currentBillingDate: '2026-09-01',
    nextBillingDate: '2026-09-01',
    stripeSubscriptionId: 'sub_1N8X2H',
    lifecycle: [],
  },
  {
    id: 'SUB-502',
    subscriptionId: 502,
    clientId: 'CL-00185',
    clientName: 'TalentBridge',
    productOrPackage: 'Video Interview',
    planName: 'Video Standard',
    amount: 1_800,
    billingCycle: 'annual',
    status: 'payment_failed',
    currentBillingDate: '2027-08-20',
    nextBillingDate: '2027-08-20',
    stripeSubscriptionId: 'sub_2A9Y3K',
    lifecycle: [],
  },
  {
    id: 'SUB-503',
    subscriptionId: 503,
    clientId: 'CL-00182',
    clientName: 'Acme Corp',
    productOrPackage: 'AI Recruitment',
    planName: 'AI Standard',
    amount: 2_400,
    billingCycle: 'monthly',
    status: 'paused',
    currentBillingDate: null,
    nextBillingDate: null,
    stripeSubscriptionId: 'sub_3B0Z4L',
    pauseReason: 'Client requested pause for Q4 hiring freeze',
    lifecycle: [
      {
        at: '2026-08-21T16:44:00Z',
        actor: 'Arjun Mehta (Finance)',
        action: 'paused',
        reason: 'Client requested pause for Q4 hiring freeze',
      },
    ],
  },
  {
    id: 'SUB-504',
    subscriptionId: 504,
    clientId: 'CL-00179',
    clientName: 'HireMax Solutions',
    productOrPackage: 'AI Recruitment',
    planName: 'AI Starter',
    amount: 1_800,
    billingCycle: 'monthly',
    status: 'active',
    currentBillingDate: '2026-09-05',
    nextBillingDate: '2026-09-05',
    stripeSubscriptionId: 'sub_4C1A5M',
    lifecycle: [],
  },
  {
    id: 'SUB-505',
    subscriptionId: 505,
    clientId: 'CL-00174',
    clientName: 'Global Talent Co',
    productOrPackage: 'AI Recruitment',
    planName: 'AI Professional',
    amount: 3_600,
    billingCycle: 'monthly',
    status: 'active',
    currentBillingDate: '2026-09-12',
    nextBillingDate: '2026-09-12',
    stripeSubscriptionId: 'sub_5D2B6N',
    lifecycle: [],
  },
  {
    id: 'SUB-506',
    subscriptionId: 506,
    clientId: 'CL-00170',
    clientName: 'PeakRecruit Ltd',
    productOrPackage: 'Video Interview',
    planName: 'Video Starter',
    amount: 1_200,
    billingCycle: 'monthly',
    status: 'active',
    currentBillingDate: '2026-09-18',
    nextBillingDate: '2026-09-18',
    stripeSubscriptionId: 'sub_6E3C7P',
    lifecycle: [],
  },
  {
    id: 'SUB-507',
    subscriptionId: 507,
    clientId: 'CL-00168',
    clientName: 'Synergy Staffing',
    productOrPackage: 'AI Recruitment',
    planName: 'AI Standard',
    amount: 2_400,
    billingCycle: 'annual',
    status: 'cancelled',
    currentBillingDate: null,
    nextBillingDate: null,
    stripeSubscriptionId: 'sub_7F4D8Q',
    lifecycle: [],
  },
  {
    id: 'SUB-508',
    subscriptionId: 508,
    clientId: 'CL-00165',
    clientName: 'BrightPath HR',
    productOrPackage: 'AI Recruitment',
    planName: 'AI Enterprise',
    amount: 5_800,
    billingCycle: 'annual',
    status: 'active',
    currentBillingDate: '2027-01-10',
    nextBillingDate: '2027-01-10',
    stripeSubscriptionId: 'sub_8G5E9R',
    lifecycle: [],
  },
  {
    id: 'SUB-509',
    subscriptionId: 509,
    clientId: 'CL-00161',
    clientName: 'TalentFlow Inc',
    productOrPackage: 'Video Interview',
    planName: 'Video Professional',
    amount: 2_900,
    billingCycle: 'monthly',
    status: 'paused',
    currentBillingDate: null,
    nextBillingDate: null,
    stripeSubscriptionId: 'sub_9H6F0S',
    pauseReason: 'Budget review in progress',
    lifecycle: [],
  },
  {
    id: 'SUB-510',
    subscriptionId: 510,
    clientId: 'CL-00158',
    clientName: 'RecruitEdge',
    productOrPackage: 'AI Recruitment',
    planName: 'AI Starter',
    amount: 1_800,
    billingCycle: 'monthly',
    status: 'active',
    currentBillingDate: '2026-09-22',
    nextBillingDate: '2026-09-22',
    stripeSubscriptionId: 'sub_0I7G1T',
    lifecycle: [],
  },
  {
    id: 'SUB-511',
    subscriptionId: 511,
    clientId: 'CL-00154',
    clientName: 'Apex Talent Group',
    productOrPackage: 'AI Recruitment',
    planName: 'AI Professional',
    amount: 3_600,
    billingCycle: 'monthly',
    status: 'payment_failed',
    currentBillingDate: '2026-08-28',
    nextBillingDate: '2026-08-28',
    stripeSubscriptionId: 'sub_1J8H2U',
    lifecycle: [],
  },
  {
    id: 'SUB-512',
    subscriptionId: 512,
    clientId: 'CL-00150',
    clientName: 'NextGen Hiring Co',
    productOrPackage: 'Video Interview',
    planName: 'Video Standard',
    amount: 1_800,
    billingCycle: 'annual',
    status: 'active',
    currentBillingDate: '2027-03-15',
    nextBillingDate: '2027-03-15',
    stripeSubscriptionId: 'sub_2K9I3V',
    lifecycle: [],
  },
  {
    id: 'SUB-513',
    subscriptionId: 513,
    clientId: 'CL-00146',
    clientName: 'HireSmart Solutions',
    productOrPackage: 'AI Recruitment',
    planName: 'AI Standard',
    amount: 2_400,
    billingCycle: 'monthly',
    status: 'active',
    currentBillingDate: '2026-09-30',
    nextBillingDate: '2026-09-30',
    stripeSubscriptionId: 'sub_3L0J4W',
    lifecycle: [],
  },
  {
    id: 'SUB-514',
    subscriptionId: 514,
    clientId: 'CL-00142',
    clientName: 'WorkForce Pro',
    productOrPackage: 'AI Recruitment',
    planName: 'AI Enterprise',
    amount: 5_800,
    billingCycle: 'annual',
    status: 'suspended',
    currentBillingDate: null,
    nextBillingDate: null,
    stripeSubscriptionId: 'sub_4M1K5X',
    lifecycle: [],
  },
  {
    id: 'SUB-515',
    subscriptionId: 515,
    clientId: 'CL-00139',
    clientName: 'TalentSpark',
    productOrPackage: 'Video Interview',
    planName: 'Video Enterprise',
    amount: 4_500,
    billingCycle: 'monthly',
    status: 'active',
    currentBillingDate: '2026-10-05',
    nextBillingDate: '2026-10-05',
    stripeSubscriptionId: 'sub_5N2L6Y',
    lifecycle: [],
  },
];

// ---------------------------------------------------------------- Usage

export const usageRows: UsageRow[] = [
  {
    clientId: 'CL-00174',
    clientName: 'Global Talent Co',
    productId: 'ai-recruitment',
    productName: 'AI Recruitment',
    used: 1_760,
    limit: 2_000,
    metric: 'ai_credits',
  },
  {
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
    productId: 'ai-recruitment',
    productName: 'AI Recruitment',
    used: 1_640,
    limit: 2_000,
    metric: 'ai_credits',
  },
  {
    clientId: 'CL-00179',
    clientName: 'HireMax Solutions',
    productId: 'ai-recruitment',
    productName: 'AI Recruitment',
    used: 550,
    limit: 1_000,
    metric: 'ai_credits',
  },
  {
    clientId: 'CL-00185',
    clientName: 'TalentBridge',
    productId: 'video-interview',
    productName: 'Video Interview',
    used: 742,
    limit: 1_000,
    metric: 'video_sessions',
  },
  {
    clientId: 'CL-00182',
    clientName: 'Acme Corp',
    productId: 'manual-recruitment',
    productName: 'Manual Recruitment',
    used: null,
    limit: 'unlimited',
    metric: 'unlimited',
  },
];

// ---------------------------------------------------------------- Activity

export const activity: ActivityEntry[] = [
  {
    id: 'act-01',
    timestamp: '2026-08-23T10:42:00Z',
    actor: 'Priya Shah (Sales)',
    kind: 'onboarding.completed',
    targetClientId: 'CL-00186',
    targetClientName: 'NovaHire Technologies',
    note: 'NovaHire onboarded successfully',
  },
  {
    id: 'act-02',
    timestamp: '2026-08-23T09:15:00Z',
    actor: 'Automated',
    kind: 'payment.failed',
    targetClientId: 'CL-00185',
    targetClientName: 'TalentBridge',
    note: 'Stripe payment failed — TalentBridge INV-10981',
  },
  {
    id: 'act-03',
    timestamp: '2026-08-23T08:32:00Z',
    actor: 'Super Admin',
    kind: 'role.created',
    note: 'Role created: Regional Sales Manager',
  },
  {
    id: 'act-04',
    timestamp: '2026-08-22T16:44:00Z',
    actor: 'Arjun Mehta',
    kind: 'subscription.paused',
    targetClientId: 'CL-00182',
    targetClientName: 'Acme Corp',
    note: 'Acme Corp subscription paused',
  },
  {
    id: 'act-05',
    timestamp: '2026-08-19T12:00:00Z',
    actor: 'Product Team',
    kind: 'plan.updated',
    targetClientName: 'AI Standard',
    note: 'Plan updated: AI Standard → $2,400/mo',
  },
];

// ---------------------------------------------------------------- Dashboard aggregates

export const dashboardKpis: DashboardKpis = {
  activeClients: 186,
  activeClientsDelta: 3,
  activeSubscriptions: 214,
  activeSubscriptionsPaused: 6,
  activeSubscriptionsPaymentFailed: 2,
  mrr: 182_400,
  mrrDelta: 0.042,
  pendingActions: 13,
  pendingRegistrations: 8,
  pendingAccessRequests: 5,
};

export const actionItems: ActionItem[] = [
  {
    id: 'act-req-2',
    title: 'Payment failed — TalentBridge',
    tone: 'destructive',
    actionLabel: 'View',
    actionHref: '/billing',
  },
  {
    id: 'act-req-3',
    title: 'Acme Corp subscription paused',
    tone: 'neutral',
    actionLabel: 'View',
    actionHref: '/subscriptions',
  },
  {
    id: 'act-req-4',
    title: 'Usage alert: NovaHire at 82%',
    tone: 'warning',
    actionLabel: 'View',
    actionHref: '/usage',
  },
  {
    id: 'act-req-5',
    title: '2 role changes awaiting review',
    tone: 'neutral',
    actionLabel: 'Review',
    actionHref: '/roles',
  },
];

export const systemHealth: SystemHealthEntry[] = [
  { id: 'sys-1', name: 'ATS API', status: 'healthy' },
  { id: 'sys-2', name: 'Funnel API', status: 'healthy' },
  { id: 'sys-3', name: 'Stripe Webhooks', status: 'failed', note: '1 failed' },
  { id: 'sys-4', name: 'Email Notifications', status: 'healthy' },
  {
    id: 'sys-5',
    name: 'First Advantage (ATS only)',
    status: 'disconnected',
    note: 'Not connected to BM',
  },
];

export const usageHighlights: UsageHighlight[] = [
  {
    id: 'uh-1',
    clientName: 'NovaHire',
    productName: 'AI',
    used: 1640,
    limit: 2000,
  },
  {
    id: 'uh-2',
    clientName: 'TalentBridge',
    productName: 'Video',
    used: 742,
    limit: 1000,
  },
  {
    id: 'uh-3',
    clientName: 'HireMax',
    productName: 'AI',
    used: 550,
    limit: 1000,
  },
  {
    id: 'uh-4',
    clientName: 'Acme Corp',
    productName: 'Manual',
    used: 0,
    limit: null,
    paused: true,
  },
];

// ---------------------------------------------------------------- Billing (webhook events)

/**
 * Recent Stripe webhook deliveries. Populated by the mock Stripe webhook
 * receiver in Phase 2; hand-authored here so the health panel and event log
 * render meaningful state.
 */
export const webhookEvents: WebhookEvent[] = [
  {
    id: 'evt_1O9ax2H1',
    type: 'invoice.payment_failed',
    receivedAt: '2026-08-20T08:15:00Z',
    status: 'failed',
    attemptCount: 3,
    relatedInvoiceId: 'INV-10981',
    relatedClientName: 'TalentBridge',
    message: 'Client signature validation returned 5xx on our webhook endpoint.',
  },
  {
    id: 'evt_1O9au9F0',
    type: 'invoice.payment_succeeded',
    receivedAt: '2026-08-12T11:00:14Z',
    status: 'delivered',
    attemptCount: 1,
    relatedInvoiceId: 'INV-10944',
    relatedClientName: 'Global Talent Co',
  },
  {
    id: 'evt_1O9ao1B2',
    type: 'invoice.payment_succeeded',
    receivedAt: '2026-08-05T09:22:19Z',
    status: 'delivered',
    attemptCount: 1,
    relatedInvoiceId: 'INV-10970',
    relatedClientName: 'HireMax Solutions',
  },
  {
    id: 'evt_1O9aip3G',
    type: 'invoice.payment_succeeded',
    receivedAt: '2026-08-01T12:00:11Z',
    status: 'delivered',
    attemptCount: 1,
    relatedInvoiceId: 'INV-10990',
    relatedClientName: 'NovaHire Technologies',
  },
  {
    id: 'evt_1O99zN4L',
    type: 'customer.subscription.updated',
    receivedAt: '2026-07-30T18:41:02Z',
    status: 'delivered',
    attemptCount: 1,
    relatedClientName: 'HireMax Solutions',
  },
];

export const billingKpis: BillingKpis = {
  mrr: 182_400,
  mrrDelta: 0.042,
  paymentSuccessRate: 0.978,
  failedPaymentsCount: 2,
  upcomingRenewalsCount: 14,
  upcomingRenewalsAmount: 24_800,
};

// ---------------------------------------------------------------- Billing mutation helpers

export function mutateWebhookEvent(
  id: string,
  updater: (e: WebhookEvent) => WebhookEvent,
): WebhookEvent | null {
  const idx = webhookEvents.findIndex((e) => e.id === id);
  if (idx === -1) return null;
  webhookEvents[idx] = updater(webhookEvents[idx]);
  return webhookEvents[idx];
}

// ---------------------------------------------------------------- Client Users

export const clientUsers: ClientUser[] = [
  {
    id: 'CU-1001',
    fullName: 'Rahul Verma',
    email: 'rahul@novahire.com',
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
    companyName: 'NovaHire Technologies',
    status: 'active',
    invitedAt: '2026-08-01T10:42:00Z',
    activatedAt: '2026-08-01T11:10:00Z',
    createdBy: 'System (Onboarding)',
    createdByName: 'System (Onboarding)',
    funnelAccess: 'both',
    isPrimary: true,
  },
  {
    id: 'CU-1002',
    fullName: 'Sunita Agarwal',
    email: 'sunita@novahire.com',
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
    companyName: 'NovaHire Technologies',
    status: 'active',
    invitedAt: '2026-08-02T09:00:00Z',
    activatedAt: '2026-08-03T14:22:00Z',
    createdBy: 'BM Admin',
    createdByName: 'BM Admin',
    funnelAccess: 'both',
  },
  {
    id: 'CU-1003',
    fullName: 'Vikram Das',
    email: 'vikram@novahire.com',
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
    companyName: 'NovaHire Technologies',
    status: 'invited',
    invitedAt: '2026-08-20T11:00:00Z',
    createdBy: 'BM Admin',
    createdByName: 'BM Admin',
    funnelAccess: 'pending',
  },
  {
    id: 'CU-1004',
    fullName: 'Meera Iyer',
    email: 'meera@talentbridge.in',
    clientId: 'CL-00185',
    clientName: 'TalentBridge',
    companyName: 'TalentBridge',
    status: 'active',
    invitedAt: '2026-08-20T13:15:00Z',
    activatedAt: '2026-08-21T08:40:00Z',
    createdBy: 'System (Onboarding)',
    createdByName: 'System (Onboarding)',
    funnelAccess: 'both',
    isPrimary: true,
  },
  {
    id: 'CU-1005',
    fullName: 'James Reid',
    email: 'james@acmecorp.com',
    clientId: 'CL-00182',
    clientName: 'Acme Corp',
    companyName: 'Acme Corp',
    status: 'inactive',
    invitedAt: '2026-07-15T10:00:00Z',
    activatedAt: '2026-07-16T09:20:00Z',
    createdBy: 'System (Onboarding)',
    createdByName: 'System (Onboarding)',
    funnelAccess: 'none',
    isPrimary: true,
  },
  {
    id: 'CU-1006',
    fullName: 'Anita Rao',
    email: 'anita@hiremax.com',
    clientId: 'CL-00179',
    clientName: 'HireMax Solutions',
    companyName: 'HireMax Solutions',
    status: 'active',
    invitedAt: '2026-08-05T09:22:00Z',
    activatedAt: '2026-08-05T11:00:00Z',
    createdBy: 'System (Onboarding)',
    createdByName: 'System (Onboarding)',
    funnelAccess: 'web',
    isPrimary: true,
  },
  {
    id: 'CU-1007',
    fullName: 'Chris Wong',
    email: 'chris@globaltalent.io',
    clientId: 'CL-00174',
    clientName: 'Global Talent Co',
    companyName: 'Global Talent Co',
    status: 'active',
    invitedAt: '2026-07-12T14:00:00Z',
    activatedAt: '2026-07-12T15:41:00Z',
    createdBy: 'System (Onboarding)',
    createdByName: 'System (Onboarding)',
    funnelAccess: 'both',
    isPrimary: true,
  },
];

export function mutateClientUser(
  id: string,
  updater: (u: ClientUser) => ClientUser,
): ClientUser | null {
  const idx = clientUsers.findIndex((u) => u.id === id);
  if (idx === -1) return null;
  clientUsers[idx] = updater(clientUsers[idx]);
  return clientUsers[idx];
}

export function pushClientUser(user: ClientUser): void {
  clientUsers.push(user);
}

// ---------------------------------------------------------------- Mutation helpers

/**
 * Called by the subscriptions mutation endpoints. Kept here so all writes
 * to the mock data go through a single choke-point — makes it obvious what
 * needs to move to the backend in Phase 2.
 */
export function mutateSubscription(
  id: string,
  updater: (s: Subscription) => Subscription,
): Subscription | null {
  const idx = subscriptions.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  subscriptions[idx] = updater(subscriptions[idx]);
  return subscriptions[idx];
}

export function pushActivity(entry: ActivityEntry): void {
  activity.unshift(entry);
}

/**
 * Next-available IDs for freshly-created records. Keeps the mock DB looking
 * plausible without hand-picking IDs from feature code.
 */
export function nextSubscriptionId(): string {
  const numeric = subscriptions
    .map((s) => Number(s.id.replace(/\D/g, '')))
    .filter((n) => Number.isFinite(n));
  const next = (numeric.length ? Math.max(...numeric) : 500) + 1;
  return `SUB-${next}`;
}

export function nextStripeSubscriptionId(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = 'sub_';
  for (let i = 0; i < 12; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function addSubscription(subscription: Subscription): void {
  subscriptions.unshift(subscription);
}

// ---------------------------------------------------------------- Internal Staff

export const staffUsers: StaffUser[] = [
  {
    id: 'STF-0001',
    fullName: 'Super Admin',
    email: 'admin@ancile.com',
    department: 'IT',
    roles: ['Super Admin'],
    azureAd: 'verified',
    azureAdLabel: 'Verified',
    status: 'active',
    lastLoginAt: '2026-08-22T08:00:00Z',
    assignedClientIds: [],
  },
  {
    id: 'STF-0002',
    fullName: 'Priya Shah',
    email: 'priya.shah@ancile.com',
    department: 'Sales',
    roles: ['Sales', 'Renewal Manager'],
    azureAd: 'verified',
    azureAdLabel: 'Verified',
    status: 'active',
    lastLoginAt: '2026-08-22T09:12:00Z',
    assignedClientIds: [],
  },
  {
    id: 'STF-0003',
    fullName: 'Arjun Mehta',
    email: 'arjun.mehta@ancile.com',
    department: 'Finance',
    roles: ['Finance'],
    azureAd: 'verified',
    azureAdLabel: 'Verified',
    status: 'active',
    lastLoginAt: '2026-08-22T08:41:00Z',
    assignedClientIds: [],
  },
  {
    id: 'STF-0004',
    fullName: 'Riya Sen',
    email: 'riya.sen@ancile.com',
    department: 'Operations',
    roles: ['Operations'],
    azureAd: 'pending',
    azureAdLabel: 'Pending',
    status: 'suspended',
    lastLoginAt: '2026-08-18T14:22:00Z',
    assignedClientIds: [],
  },
  {
    id: 'STF-0005',
    fullName: 'Daniel Kim',
    email: 'daniel.kim@ancile.com',
    department: 'Product',
    roles: ['Product Manager'],
    azureAd: 'verified',
    azureAdLabel: 'Verified',
    status: 'active',
    lastLoginAt: '2026-08-21T15:10:00Z',
    assignedClientIds: [],
  },
];

export function mutateStaffUser(
  id: string,
  updater: (s: StaffUser) => StaffUser,
): StaffUser | null {
  const idx = staffUsers.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  staffUsers[idx] = updater(staffUsers[idx]);
  return staffUsers[idx];
}

export function addStaffUser(staff: StaffUser): void {
  staffUsers.push(staff);
}

export function nextStaffId(): string {
  const numeric = staffUsers
    .map((s) => Number(s.id.replace(/\D/g, '')))
    .filter((n) => Number.isFinite(n));
  const next = (numeric.length ? Math.max(...numeric) : 0) + 1;
  return `STF-${next.toString().padStart(4, '0')}`;
}

// ---------------------------------------------------------------- System Settings

export const systemSettings: SystemSettings = {
  azureAdTenants: [
    {
      id: 'AAD-1',
      name: 'Ancile Core',
      tenantId: 'a1b2c3d4-e5f6-7890-abcd-ef0123456789',
      domain: 'ancile.com',
      status: 'active',
    },
    {
      id: 'AAD-2',
      name: 'Ancile Contractors',
      tenantId: 'e5f6g7h8-1234-5678-90ab-cdef01234567',
      domain: 'contractors.ancile.com',
      status: 'active',
    },
  ],
  stripe: {
    mode: 'live',
    publishableKeyMasked: 'pk_live_51N••••••••',
    secretKeyMasked: 'sk_live_•••••••••',
    webhookEndpoint: '/api/webhooks/stripe',
    lastWebhookStatus: 'failed',
    lastWebhookAt: '2026-08-20T08:15:00Z',
  },
  email: {
    provider: 'Resend',
    fromAddress: 'noreply@ancile.com',
    fromName: 'Ancile Business Manager',
    apiKeyMasked: 're_•••••••••',
  },
  integrations: [
    {
      system: 'ATS',
      endpoint: 'https://ats.ancile.com/api',
      lastSyncAt: '2026-08-22T09:58:00Z',
      status: 'healthy',
    },
    {
      system: 'Funnel',
      endpoint: 'https://funnel.ancile.com/api',
      lastSyncAt: '2026-08-22T09:58:00Z',
      status: 'healthy',
    },
  ],
  general: {
    defaultCurrency: 'USD',
    abandonedOnboardingAlertHours: 48,
    auditLogRetentionYears: 2,
    usageAlertThresholdPct: 80,
  },
};

export function mutateSystemSettings(
  updater: (s: SystemSettings) => SystemSettings,
): SystemSettings {
  Object.assign(systemSettings, updater(systemSettings));
  return systemSettings;
}

export function addAzureAdTenant(tenant: SystemSettings['azureAdTenants'][number]): void {
  systemSettings.azureAdTenants.push(tenant);
}
