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
  AuditLogEntry,
  BillingKpis,
  Client,
  ClientUser,
  CompanySize,
  DashboardKpis,
  FormTemplate,
  Invoice,
  NotificationEntry,
  NotificationTrigger,
  Package,
  Plan,
  PermissionModuleKey,
  Product,
  RegistrationRequest,
  Role,
  RolePermissionMatrix,
  StaffUser,
  Subscription,
  SystemHealthEntry,
  SystemSettings,
  UsageHighlight,
  UsageRow,
  WebhookEvent,
} from '@/types/domain';
import { PERMISSION_MODULE_KEYS } from '@/types/domain';

// ---------------------------------------------------------------- Products

export const products: Product[] = [
  {
    id: 'manual-recruitment',
    backendId: 'a1b2c3d4-e5f6-4789-abcd-000000000001',
    name: 'Manual Recruitment',
    productCode: 'MANUAL_RECRUITMENT',
    description: 'Recruiter-managed hiring workflow',
    usageMetric: 'unlimited',
    executionSystem: 'ATS',
    funnel: 'bundled',
    status: 'active',
    activeSubscriberCount: 42,
  },
  {
    id: 'ai-recruitment',
    backendId: 'a1b2c3d4-e5f6-4789-abcd-000000000002',
    name: 'AI-Based Recruitment',
    productCode: 'AI_RECRUITMENT',
    description: 'AI-assisted candidate screening and shortlisting',
    usageMetric: 'ai_credits',
    executionSystem: 'ATS',
    funnel: 'bundled',
    status: 'active',
    activeSubscriberCount: 98,
  },
  {
    id: 'video-interview',
    backendId: 'a1b2c3d4-e5f6-4789-abcd-000000000003',
    name: 'Video Interview',
    productCode: 'VIDEO_INTERVIEW',
    description: 'Structured video interview platform',
    usageMetric: 'video_sessions',
    executionSystem: 'ATS',
    funnel: 'bundled',
    status: 'active',
    activeSubscriberCount: 54,
  },
  {
    id: 'complete-suite',
    backendId: 'a1b2c3d4-e5f6-4789-abcd-000000000004',
    name: 'Complete Suite',
    productCode: 'COMPLETE_SUITE',
    description: 'All three products bundled + Funnel',
    usageMetric: 'unlimited',
    executionSystem: 'ATS',
    funnel: 'bundled',
    status: 'active',
    activeSubscriberCount: 0,
  },
];

export function addProduct(product: Product): void {
  products.push(product);
}

export function mutateProduct(
  id: string,
  updater: (p: Product) => Product,
): Product | undefined {
  const idx = products.findIndex((p) => p.id === id);
  if (idx === -1) return undefined;
  products[idx] = updater(products[idx]);
  return products[idx];
}

export function nextProductId(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return products.some((p) => p.id === slug) ? `${slug}-${Date.now()}` : slug;
}

// ---------------------------------------------------------------- Plans

export const plans: Plan[] = [
  { id: 'plan-manual-standard-monthly', productId: 'manual-recruitment', name: 'Manual Standard', planType: 'monthly', price: 1_200, usageLimit: 'unlimited', status: 'active' },
  { id: 'plan-manual-standard-annual',  productId: 'manual-recruitment', name: 'Manual Standard', planType: 'annual',  price: 12_240, usageLimit: 'unlimited', status: 'active' },
  { id: 'plan-ai-starter-monthly',      productId: 'ai-recruitment',     name: 'AI Starter',     planType: 'monthly', price: 1_800, usageLimit: 1_000, status: 'active' },
  { id: 'plan-ai-starter-annual',       productId: 'ai-recruitment',     name: 'AI Starter',     planType: 'annual',  price: 18_360, usageLimit: 1_000, status: 'active' },
  { id: 'plan-ai-standard-monthly',     productId: 'ai-recruitment',     name: 'AI Standard',    planType: 'monthly', price: 2_400, usageLimit: 2_000, status: 'active' },
  { id: 'plan-ai-standard-annual',      productId: 'ai-recruitment',     name: 'AI Standard',    planType: 'annual',  price: 24_480, usageLimit: 2_000, status: 'active' },
  { id: 'plan-ai-professional-monthly', productId: 'ai-recruitment',     name: 'AI Professional',planType: 'monthly', price: 3_600, usageLimit: 5_000, status: 'active' },
  { id: 'plan-ai-professional-annual',  productId: 'ai-recruitment',     name: 'AI Professional',planType: 'annual',  price: 36_720, usageLimit: 5_000, status: 'active' },
  { id: 'plan-video-standard-monthly',  productId: 'video-interview',    name: 'Video Standard', planType: 'monthly', price: 1_800, usageLimit: 1_000, status: 'active' },
  { id: 'plan-video-standard-annual',   productId: 'video-interview',    name: 'Video Standard', planType: 'annual',  price: 18_360, usageLimit: 1_000, status: 'active' },
];

// ---------------------------------------------------------------- Packages

export const packages: Package[] = [
  {
    id: 'pkg-ai-video',
    name: 'AI + Video Bundle',
    productIds: ['ai-recruitment', 'video-interview'],
    monthlyPrice: 3_800,
  },
  {
    id: 'pkg-complete',
    name: 'Complete Recruitment Suite',
    productIds: ['manual-recruitment', 'ai-recruitment', 'video-interview'],
    monthlyPrice: 4_800,
  },
];

// ---------------------------------------------------------------- Clients

export const clients: Client[] = [
  {
    id: 'CL-00186',
    name: 'NovaHire Technologies',
    industry: 'Technology',
    contactName: 'Rahul Verma',
    contactJobTitle: 'HR Director',
    contactEmail: 'rahul@novahire.com',
    contactPhone: '+1 (415) 555-0192',
    status: 'active',
    registrationSource: 'INTERNAL',
    companySize: '201-500' as CompanySize,
    productIds: ['ai-recruitment'],
    mrr: 2_400,
    clientUserCount: 14,
    usagePct: 82,
    nextBillingDate: '2026-09-01',
    createdAt: '2026-08-01',
    createdByName: 'BM Admin',
    companyLegalName: 'NovaHire Technologies Pvt Ltd',
    registrationNo: 'U72200MH2019PTC328841',
    address: 'San Francisco, CA 94105, USA',
    tenantId: 'NH-TENANT-001',
    tenantName: 'NovaHire',
    tenantStatus: 'active',
    stripeCustomerId: 'cus_NX8291HF',
    totalPaidLifetime: 4_800,
    funnelWebEnabled: true,
    funnelMobileEnabled: true,
    activeFunnelUsers: 14,
    subscriptionSummary: '1 active',
  },
  {
    id: 'CL-00185',
    name: 'TalentBridge',
    industry: 'Services',
    contactName: 'Meera Iyer',
    contactEmail: 'meera@talentbridge.in',
    contactPhone: '+91 98111 22334',
    status: 'payment_failed',
    registrationSource: 'INTERNAL',
    productIds: ['video-interview'],
    mrr: 1_800,
    clientUserCount: 8,
    usagePct: 74,
    nextBillingDate: '2027-08-20',
    createdAt: '2026-08-20',
    createdByName: 'BM Admin',
    companyLegalName: 'TalentBridge Consulting Ltd',
    registrationNo: 'U74999KA2018PTC214432',
    address: 'Bangalore, KA 560001, India',
    tenantId: 'TB-TENANT-002',
    tenantName: 'TalentBridge',
    tenantStatus: 'active',
    stripeCustomerId: 'cus_TB4471MX',
    totalPaidLifetime: 21_600,
    funnelWebEnabled: true,
    funnelMobileEnabled: false,
    activeFunnelUsers: 8,
    subscriptionSummary: '1 active',
  },
  {
    id: 'CL-00182',
    name: 'Acme Corp',
    industry: 'Manufacturing',
    contactName: 'James Reid',
    contactEmail: 'james@acmecorp.com',
    contactPhone: '+1 (212) 555-0110',
    status: 'paused',
    registrationSource: 'INTERNAL',
    productIds: ['manual-recruitment', 'ai-recruitment', 'video-interview'],
    mrr: 4_800,
    clientUserCount: 31,
    usagePct: 0,
    nextBillingDate: null,
    createdAt: '2026-07-15',
    createdByName: 'BM Admin',
    companyLegalName: 'Acme Corporation Inc.',
    registrationNo: 'C2849201 (Delaware)',
    address: 'New York, NY 10001, USA',
    tenantId: 'AC-TENANT-003',
    tenantName: 'Acme',
    tenantStatus: 'active',
    stripeCustomerId: 'cus_AC8812NY',
    totalPaidLifetime: 14_400,
    funnelWebEnabled: true,
    funnelMobileEnabled: true,
    activeFunnelUsers: 31,
    subscriptionSummary: '3 paused',
  },
  {
    id: 'CL-00179',
    name: 'HireMax Solutions',
    industry: 'Technology',
    contactName: 'Anita Rao',
    contactEmail: 'anita@hiremax.com',
    contactPhone: '+91 98765 43210',
    status: 'active',
    registrationSource: 'INTERNAL',
    productIds: ['ai-recruitment'],
    mrr: 1_800,
    clientUserCount: 22,
    usagePct: 55,
    nextBillingDate: '2026-09-05',
    createdAt: '2026-08-05',
    createdByName: 'BM Admin',
    companyLegalName: 'HireMax Solutions Pvt Ltd',
    registrationNo: 'U72900MH2020PTC338812',
    address: 'Mumbai, MH 400001, India',
    tenantId: 'HM-TENANT-004',
    tenantName: 'HireMax',
    tenantStatus: 'active',
    stripeCustomerId: 'cus_HM2291MB',
    totalPaidLifetime: 7_200,
    funnelWebEnabled: true,
    funnelMobileEnabled: true,
    activeFunnelUsers: 22,
    subscriptionSummary: '1 active',
  },
  {
    id: 'CL-00174',
    name: 'Global Talent Co',
    industry: 'Services',
    contactName: 'Chris Wong',
    contactEmail: 'chris@globaltalent.io',
    contactPhone: '+1 (415) 555-0177',
    status: 'active',
    registrationSource: 'INTERNAL',
    productIds: ['manual-recruitment', 'ai-recruitment'],
    mrr: 3_600,
    clientUserCount: 17,
    usagePct: 88,
    nextBillingDate: '2026-09-12',
    createdAt: '2026-07-12',
    createdByName: 'BM Admin',
    companyLegalName: 'Global Talent Co LLC',
    registrationNo: 'LLC-20193847 (California)',
    address: 'San Francisco, CA 94107, USA',
    tenantId: 'GT-TENANT-005',
    tenantName: 'GlobalTalent',
    tenantStatus: 'active',
    stripeCustomerId: 'cus_GT3391SF',
    totalPaidLifetime: 43_200,
    funnelWebEnabled: true,
    funnelMobileEnabled: false,
    activeFunnelUsers: 17,
    subscriptionSummary: '2 active',
  },
];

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

// ---------------------------------------------------------------- Billing (invoices + webhook events)

export const invoices: Invoice[] = [
  {
    id: 'INV-10990',
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
    amount: 2_400,
    currency: 'USD',
    period: 'Aug 2026',
    issuedAt: '2026-08-01T12:00:00Z',
    status: 'paid',
    stripePaymentIntentId: 'pi_3Nvg7G',
  },
  {
    id: 'INV-10981',
    clientId: 'CL-00185',
    clientName: 'TalentBridge',
    amount: 1_530,
    currency: 'USD',
    period: 'Aug 2026',
    issuedAt: '2026-08-20T08:15:00Z',
    status: 'failed',
    stripePaymentIntentId: 'pi_3Nu4x1',
  },
  {
    id: 'INV-10970',
    clientId: 'CL-00179',
    clientName: 'HireMax Solutions',
    amount: 1_800,
    currency: 'USD',
    period: 'Aug 2026',
    issuedAt: '2026-08-05T09:22:00Z',
    status: 'paid',
    stripePaymentIntentId: 'pi_3NpKq8',
  },
  {
    id: 'INV-10962',
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
    amount: 2_400,
    currency: 'USD',
    period: 'Jul 2026',
    issuedAt: '2026-07-01T12:00:00Z',
    status: 'paid',
    stripePaymentIntentId: 'pi_3NkFyB',
  },
  {
    id: 'INV-10944',
    clientId: 'CL-00174',
    clientName: 'Global Talent Co',
    amount: 3_600,
    currency: 'USD',
    period: 'Aug 2026',
    issuedAt: '2026-08-12T11:00:00Z',
    status: 'paid',
    stripePaymentIntentId: 'pi_3Nc22Z',
  },
];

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

export function mutateInvoice(
  id: string,
  updater: (i: Invoice) => Invoice,
): Invoice | null {
  const idx = invoices.findIndex((i) => i.id === id);
  if (idx === -1) return null;
  invoices[idx] = updater(invoices[idx]);
  return invoices[idx];
}

export function mutateWebhookEvent(
  id: string,
  updater: (e: WebhookEvent) => WebhookEvent,
): WebhookEvent | null {
  const idx = webhookEvents.findIndex((e) => e.id === id);
  if (idx === -1) return null;
  webhookEvents[idx] = updater(webhookEvents[idx]);
  return webhookEvents[idx];
}

export function pushWebhookEvent(evt: WebhookEvent): void {
  webhookEvents.unshift(evt);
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

export function mutateClient(
  id: string,
  updater: (c: Client) => Client,
): Client | null {
  const idx = clients.findIndex((c) => c.id === id);
  if (idx === -1) return null;
  clients[idx] = updater(clients[idx]);
  return clients[idx];
}

export function pushClientUser(user: ClientUser): void {
  clientUsers.push(user);
}

// ---------------------------------------------------------------- Notifications

export const notifications: NotificationEntry[] = [
  {
    id: 'notif-1',
    title: 'Usage alert — NovaHire AI Recruitment',
    detail: 'Usage reached 82% of 2,000 credit limit. Operations team notified.',
    category: 'usage',
    severity: 'warning',
    occurredAt: '2026-08-22T09:41:00Z',
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
  },
  {
    id: 'notif-2',
    title: 'Payment failed — TalentBridge INV-10981',
    detail: '$1,530.00 invoice failed. Finance team notified. Dunning initiated.',
    category: 'payment',
    severity: 'danger',
    occurredAt: '2026-08-22T08:15:00Z',
    clientId: 'CL-00185',
    clientName: 'TalentBridge',
  },
  {
    id: 'notif-3',
    title: 'User invitation sent — Vikram Das',
    detail: 'Invitation email sent to vikram@novahire.com. Token expires in 72 hours.',
    category: 'user',
    severity: 'success',
    occurredAt: '2026-08-20T11:00:00Z',
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
  },
  {
    id: 'notif-4',
    title: 'NovaHire onboarding completed',
    detail: 'AI Recruitment activated. 2 users invited.',
    category: 'onboarding',
    severity: 'success',
    occurredAt: '2026-08-01T10:42:00Z',
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
  },
  {
    id: 'notif-5',
    title: 'Subscription expiring — HireMax (7 days)',
    detail: 'Monthly renewal due 05 Sep 2026 · $1,800. Renewal team notified.',
    category: 'renewal',
    severity: 'info',
    occurredAt: '2026-08-29T07:00:00Z',
    clientId: 'CL-00179',
    clientName: 'HireMax Solutions',
  },
  {
    id: 'notif-6',
    title: 'Acme Corp subscription paused',
    detail: 'Client requested pause for Q4 hiring freeze.',
    category: 'subscription',
    severity: 'warning',
    occurredAt: '2026-08-21T16:44:00Z',
    clientId: 'CL-00182',
    clientName: 'Acme Corp',
  },
];

export const notificationTriggers: NotificationTrigger[] = [
  {
    id: 'trg-1',
    event: 'user.invitation.sent',
    description: 'User invitation sent',
    recipients: 'Client user',
    channel: 'email',
    enabled: true,
  },
  {
    id: 'trg-2',
    event: 'payment.failed',
    description: 'Payment failed',
    recipients: 'Client + Finance team',
    channel: 'email',
    enabled: true,
  },
  {
    id: 'trg-3',
    event: 'subscription.expiring_7d',
    description: 'Subscription expiring (7 days)',
    recipients: 'Client + Renewal team',
    channel: 'email',
    enabled: true,
  },
  {
    id: 'trg-4',
    event: 'usage.threshold_80',
    description: 'Usage at 80% threshold',
    recipients: 'Ops team (internal)',
    channel: 'email',
    enabled: true,
  },
  {
    id: 'trg-5',
    event: 'registration.new',
    description: 'New self-service registration',
    recipients: 'Sales team',
    channel: 'email',
    enabled: true,
  },
  {
    id: 'trg-6',
    event: 'onboarding.abandoned',
    description: 'Abandoned onboarding (post-payment)',
    recipients: 'BM Admin',
    channel: 'email',
    enabled: true,
  },
];

export function mutateNotificationTrigger(
  id: string,
  updater: (t: NotificationTrigger) => NotificationTrigger,
): NotificationTrigger | null {
  const idx = notificationTriggers.findIndex((t) => t.id === id);
  if (idx === -1) return null;
  notificationTriggers[idx] = updater(notificationTriggers[idx]);
  return notificationTriggers[idx];
}

// ---------------------------------------------------------------- Audit Log

export const auditLog: AuditLogEntry[] = [
  {
    id: 'audit-1',
    action: 'subscription.paused',
    entity: 'SUB-503',
    summary: 'Acme Corp · AI Standard paused',
    actor: 'Arjun Mehta (Finance)',
    actorKind: 'staff',
    ip: '203.88.41.92',
    clientId: 'CL-00182',
    clientName: 'Acme Corp',
    before: 'active',
    after: 'paused',
    occurredAt: '2026-08-21T16:44:00Z',
  },
  {
    id: 'audit-2',
    action: 'customer.created',
    entity: 'CL-00186',
    summary: 'NovaHire Technologies created via onboarding wizard',
    actor: 'Priya Shah (Sales)',
    actorKind: 'staff',
    ip: '203.88.41.92',
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
    occurredAt: '2026-08-01T10:42:00Z',
  },
  {
    id: 'audit-3',
    action: 'user.created',
    entity: 'CU-1003',
    summary: 'Vikram Das added to NovaHire · invitation dispatched',
    actor: 'Super Admin',
    actorKind: 'staff',
    ip: '203.88.41.92',
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
    occurredAt: '2026-08-20T11:00:00Z',
  },
  {
    id: 'audit-4',
    action: 'payment.received',
    entity: 'INV-10990',
    summary: '$2,400.00 · Stripe pi_3Nvg7G',
    actor: 'Automated (Stripe webhook)',
    actorKind: 'automated',
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
    occurredAt: '2026-08-01T12:00:00Z',
  },
  {
    id: 'audit-4b',
    action: 'payment.received',
    entity: 'INV-10962',
    summary: '$2,400.00 · Stripe pi_3NkFyB',
    actor: 'Automated (Stripe webhook)',
    actorKind: 'automated',
    clientId: 'CL-00186',
    clientName: 'NovaHire Technologies',
    occurredAt: '2026-07-01T12:00:00Z',
  },
  {
    id: 'audit-5',
    action: 'payment.failed',
    entity: 'INV-10981',
    summary: '$1,530.00 · card_declined · dunning initiated',
    actor: 'Automated (Stripe webhook)',
    actorKind: 'automated',
    clientId: 'CL-00185',
    clientName: 'TalentBridge',
    occurredAt: '2026-08-20T08:15:00Z',
  },
  {
    id: 'audit-6',
    action: 'login.success',
    entity: 'admin@ancile.com',
    summary: 'Azure AD SSO · session started',
    actor: 'Super Admin',
    actorKind: 'staff',
    ip: '203.88.41.92',
    occurredAt: '2026-08-22T08:00:00Z',
  },
  {
    id: 'audit-7',
    action: 'webhook.retried',
    entity: 'evt_1O9ax2H1',
    summary: 'invoice.payment_failed webhook re-delivered manually',
    actor: 'Super Admin',
    actorKind: 'staff',
    ip: '203.88.41.92',
    clientId: 'CL-00185',
    clientName: 'TalentBridge',
    occurredAt: '2026-08-22T09:12:00Z',
  },
  {
    id: 'audit-8',
    action: 'subscription.cancelled',
    entity: 'SUB-410',
    summary: 'Prior client cancellation · reason: non_payment',
    actor: 'Arjun Mehta (Finance)',
    actorKind: 'staff',
    ip: '203.88.41.92',
    before: 'active',
    after: 'cancelled',
    occurredAt: '2026-08-10T11:22:00Z',
  },
];

export function pushAuditEntry(entry: AuditLogEntry): void {
  auditLog.unshift(entry);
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
export function nextClientId(): string {
  const numeric = clients
    .map((c) => Number(c.id.replace(/\D/g, '')))
    .filter((n) => Number.isFinite(n));
  const next = (numeric.length ? Math.max(...numeric) : 100) + 1;
  return `CL-${next.toString().padStart(5, '0')}`;
}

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

export function addClient(client: Client): void {
  clients.unshift(client);
}

export function addSubscription(subscription: Subscription): void {
  subscriptions.unshift(subscription);
}

// ---------------------------------------------------------------- Registration Requests

export const registrationRequests: RegistrationRequest[] = [
  {
    id: 'REG-0021',
    companyName: 'NovaHire',
    contactName: 'Rahul Verma',
    contactEmail: 'rahul@novahire.com',
    contactPhone: '+1 (415) 555-0192',
    address: 'San Francisco, CA, USA',
    productSelected: 'AI Recruitment + Funnel',
    planName: 'AI Standard',
    billingCycle: 'monthly',
    amount: 2_400,
    paymentStatus: 'paid',
    submittedAt: '2026-08-21T10:10:00Z',
    status: 'pending',
    formResponses: [
      { label: 'Expected Monthly Volume', value: '2,000 candidates/month' },
      { label: 'Operating Regions', value: 'United States, Canada, India' },
      { label: 'Industry', value: 'Technology' },
      { label: 'Current ATS', value: 'None' },
      {
        label: 'Primary Requirement',
        value: 'High-volume technical hiring across US and India offices',
      },
    ],
  },
  {
    id: 'REG-0020',
    companyName: 'TalentBridge',
    contactName: 'Meera Iyer',
    contactEmail: 'meera@talentbridge.in',
    contactPhone: '+91 98111 22334',
    productSelected: 'Video Interview + Funnel',
    planName: 'Video Standard',
    billingCycle: 'annual',
    amount: 1_530,
    paymentStatus: 'pending',
    submittedAt: '2026-08-20T16:30:00Z',
    status: 'pending',
    formResponses: [
      { label: 'Expected Interviews/Month', value: '750' },
      { label: 'Operating Regions', value: 'India, UAE' },
    ],
  },
  {
    id: 'REG-0019',
    companyName: 'Apex Staffing',
    contactName: 'Lisa Chen',
    contactEmail: 'lisa@apexstaff.com',
    productSelected: 'Complete Suite',
    planName: 'Complete Bundle',
    billingCycle: 'monthly',
    amount: 4_800,
    paymentStatus: 'paid',
    submittedAt: '2026-08-20T09:00:00Z',
    status: 'pending',
    formResponses: [
      { label: 'Expected Monthly Volume', value: '5,000+ candidates' },
      { label: 'Operating Regions', value: 'North America, EMEA' },
      { label: 'Industry', value: 'Staffing' },
    ],
  },
  {
    id: 'REG-0018',
    companyName: 'Northwind HR',
    contactName: 'David Park',
    contactEmail: 'david@northwindhr.io',
    productSelected: 'Manual Recruitment + Funnel',
    planName: 'Manual Standard',
    billingCycle: 'monthly',
    amount: 1_200,
    paymentStatus: 'paid',
    submittedAt: '2026-08-19T15:12:00Z',
    status: 'pending',
    formResponses: [
      { label: 'Team Size', value: '12 recruiters' },
      { label: 'Operating Regions', value: 'Australia, New Zealand' },
    ],
  },
  {
    id: 'REG-0017',
    companyName: 'Bright Talent',
    contactName: 'Emma Ryan',
    contactEmail: 'emma@brighttalent.co',
    productSelected: 'AI Recruitment + Funnel',
    planName: 'AI Starter',
    billingCycle: 'monthly',
    amount: 1_800,
    paymentStatus: 'paid',
    submittedAt: '2026-08-19T11:45:00Z',
    status: 'pending',
    formResponses: [
      { label: 'Expected Monthly Volume', value: '1,000 candidates' },
      { label: 'Industry', value: 'Retail' },
    ],
  },
  {
    id: 'REG-0016',
    companyName: 'Peak Recruiters',
    contactName: 'Jose Alvarez',
    contactEmail: 'jose@peakrec.com',
    productSelected: 'Video Interview + Funnel',
    planName: 'Video Standard',
    billingCycle: 'monthly',
    amount: 1_800,
    paymentStatus: 'paid',
    submittedAt: '2026-08-18T14:20:00Z',
    status: 'pending',
    formResponses: [
      { label: 'Expected Interviews/Month', value: '500' },
    ],
  },
  {
    id: 'REG-0015',
    companyName: 'Summit HR Group',
    contactName: 'Rachel Ng',
    contactEmail: 'rachel@summithr.sg',
    productSelected: 'AI Recruitment + Funnel',
    planName: 'AI Professional',
    billingCycle: 'annual',
    amount: 36_720,
    paymentStatus: 'pending',
    submittedAt: '2026-08-18T09:05:00Z',
    status: 'pending',
    formResponses: [
      { label: 'Expected Monthly Volume', value: '4,500 candidates' },
      { label: 'Operating Regions', value: 'APAC' },
    ],
  },
  {
    id: 'REG-0014',
    companyName: 'Vertex Hire',
    contactName: 'Oliver Bennett',
    contactEmail: 'oliver@vertexhire.uk',
    productSelected: 'Manual Recruitment + Funnel',
    planName: 'Manual Standard',
    billingCycle: 'monthly',
    amount: 1_200,
    paymentStatus: 'paid',
    submittedAt: '2026-08-17T16:00:00Z',
    status: 'pending',
    formResponses: [{ label: 'Team Size', value: '20 recruiters' }],
  },
];

export function mutateRegistrationRequest(
  id: string,
  updater: (r: RegistrationRequest) => RegistrationRequest,
): RegistrationRequest | null {
  const idx = registrationRequests.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  registrationRequests[idx] = updater(registrationRequests[idx]);
  return registrationRequests[idx];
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
    status: 'active',
    lastLoginAt: '2026-08-22T08:00:00Z',
  },
  {
    id: 'STF-0002',
    fullName: 'Priya Shah',
    email: 'priya.shah@ancile.com',
    department: 'Sales',
    roles: ['Sales', 'Renewal Manager'],
    azureAd: 'verified',
    status: 'active',
    lastLoginAt: '2026-08-22T09:12:00Z',
  },
  {
    id: 'STF-0003',
    fullName: 'Arjun Mehta',
    email: 'arjun.mehta@ancile.com',
    department: 'Finance',
    roles: ['Finance'],
    azureAd: 'verified',
    status: 'active',
    lastLoginAt: '2026-08-22T08:41:00Z',
  },
  {
    id: 'STF-0004',
    fullName: 'Riya Sen',
    email: 'riya.sen@ancile.com',
    department: 'Operations',
    roles: ['Operations'],
    azureAd: 'pending',
    status: 'suspended',
    lastLoginAt: '2026-08-18T14:22:00Z',
  },
  {
    id: 'STF-0005',
    fullName: 'Daniel Kim',
    email: 'daniel.kim@ancile.com',
    department: 'Product',
    roles: ['Product Manager'],
    azureAd: 'verified',
    status: 'active',
    lastLoginAt: '2026-08-21T15:10:00Z',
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

// ---------------------------------------------------------------- Roles

/** Helper: build a full permission matrix from a "modules × actions" record. */
function buildMatrix(
  input: Partial<Record<PermissionModuleKey, ('view' | 'add' | 'edit' | 'delete')[]>>,
): RolePermissionMatrix {
  const out = {} as RolePermissionMatrix;
  for (const module of PERMISSION_MODULE_KEYS) {
    const enabled = input[module] ?? [];
    out[module] = {
      view: enabled.includes('view'),
      add: enabled.includes('add'),
      edit: enabled.includes('edit'),
      delete: enabled.includes('delete'),
    };
  }
  return out;
}

/** All actions across all modules — used for the Super Admin system role. */
function allPermissions(): RolePermissionMatrix {
  const out = {} as RolePermissionMatrix;
  for (const module of PERMISSION_MODULE_KEYS) {
    out[module] = { view: true, add: true, edit: true, delete: true };
  }
  return out;
}

export const roles: Role[] = [
  {
    id: 'ROLE-SUPER-ADMIN',
    name: 'Super Admin',
    description: 'Full platform access — all modules and actions',
    type: 'system',
    userCount: 1,
    status: 'active',
    permissions: allPermissions(),
  },
  {
    id: 'ROLE-SALES',
    name: 'Sales',
    description: 'Client onboarding and account management',
    type: 'standard',
    userCount: 12,
    status: 'active',
    permissions: buildMatrix({
      customer_management: ['view', 'add', 'edit'],
      registration_requests: ['view', 'edit'],
      onboarding_wizard: ['view', 'add', 'edit'],
      products_plans: ['view'],
      packages: ['view'],
      subscriptions: ['view'],
      usage_entitlements: ['view'],
      client_user_management: ['view', 'add', 'edit'],
      notifications: ['view'],
    }),
  },
  {
    id: 'ROLE-FINANCE',
    name: 'Finance',
    description: 'Billing, payments and Stripe management',
    type: 'standard',
    userCount: 7,
    status: 'active',
    permissions: buildMatrix({
      customer_management: ['view'],
      subscriptions: ['view', 'edit'],
      billing_payments: ['view', 'add', 'edit'],
      usage_entitlements: ['view'],
      notifications: ['view'],
      audit_log: ['view'],
    }),
  },
  {
    id: 'ROLE-OPERATIONS',
    name: 'Operations',
    description: 'Client monitoring, usage and entitlements',
    type: 'standard',
    userCount: 9,
    status: 'active',
    permissions: buildMatrix({
      customer_management: ['view'],
      subscriptions: ['view'],
      usage_entitlements: ['view', 'edit'],
      client_user_management: ['view'],
      notifications: ['view'],
      audit_log: ['view'],
    }),
  },
  {
    id: 'ROLE-RENEWAL',
    name: 'Renewal Manager',
    description: 'Subscription follow-up and renewal management',
    type: 'standard',
    userCount: 5,
    status: 'active',
    permissions: buildMatrix({
      customer_management: ['view'],
      subscriptions: ['view', 'edit'],
      billing_payments: ['view'],
      notifications: ['view'],
    }),
  },
  {
    id: 'ROLE-PRODUCT',
    name: 'Product Manager',
    description: 'Products, plans, packages and form builder',
    type: 'standard',
    userCount: 4,
    status: 'active',
    permissions: buildMatrix({
      products_plans: ['view', 'add', 'edit'],
      packages: ['view', 'add', 'edit'],
      form_builder: ['view', 'add', 'edit'],
    }),
  },
  {
    id: 'ROLE-REGIONAL-SALES',
    name: 'Regional Sales Manager',
    description: 'Sales access with regional reporting',
    type: 'custom',
    userCount: 4,
    status: 'active',
    permissions: buildMatrix({
      customer_management: ['view', 'add', 'edit'],
      registration_requests: ['view', 'edit'],
      onboarding_wizard: ['view', 'add', 'edit'],
      products_plans: ['view'],
      packages: ['view'],
      subscriptions: ['view'],
      usage_entitlements: ['view'],
      client_user_management: ['view', 'add', 'edit'],
    }),
  },
];

export function mutateRole(
  id: string,
  updater: (r: Role) => Role,
): Role | null {
  const idx = roles.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  roles[idx] = updater(roles[idx]);
  return roles[idx];
}

export function addRole(role: Role): void {
  roles.push(role);
}

export function removeRole(id: string): boolean {
  const idx = roles.findIndex((r) => r.id === id);
  if (idx === -1) return false;
  roles.splice(idx, 1);
  return true;
}

export function nextRoleId(name: string): string {
  const slug = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `ROLE-${slug || Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

// ---------------------------------------------------------------- Form Templates

export const formTemplates: FormTemplate[] = [
  {
    id: 'FORM-AI-ONB',
    name: 'AI Recruitment Onboarding',
    productId: 'ai-recruitment',
    productName: 'AI Recruitment',
    version: 'v1.2',
    status: 'published',
    submissionCount: 142,
    updatedAt: '2026-08-15T11:00:00Z',
    fields: [
      {
        id: 'fld-1',
        type: 'text',
        kind: 'input',
        colSpan: 12,
        label: 'Expected Monthly Recruitment Volume',
        placeholder: 'e.g. 2,000 candidates/month',
        required: true,
      },
      {
        id: 'fld-2',
        type: 'text',
        kind: 'input',
        colSpan: 12,
        label: 'Operating Regions',
        placeholder: 'e.g. US, Canada, India',
        required: true,
      },
      {
        id: 'fld-3',
        type: 'dropdown',
        kind: 'input',
        colSpan: 12,
        label: 'Industry / Sector',
        required: false,
        options: [
          'Technology',
          'Healthcare',
          'Financial Services',
          'Retail',
          'Manufacturing',
          'Other',
        ],
      },
      {
        id: 'fld-4',
        type: 'text',
        kind: 'input',
        colSpan: 12,
        label: 'Current ATS System',
        placeholder: 'e.g. Workday, None',
        required: false,
      },
      {
        id: 'fld-5',
        type: 'textarea',
        kind: 'input',
        colSpan: 12,
        label: 'AI Recruitment Use Case',
        placeholder: 'Describe the primary hiring use case',
        required: true,
      },
      {
        id: 'fld-6',
        type: 'number',
        kind: 'input',
        colSpan: 12,
        label: 'Hiring Team Size',
        required: false,
      },
      {
        id: 'fld-7',
        type: 'date',
        kind: 'input',
        colSpan: 12,
        label: 'Go-Live Target Date',
        required: false,
      },
    ],
  },
  {
    id: 'FORM-VIDEO-SETUP',
    name: 'Video Interview Setup',
    productId: 'video-interview',
    productName: 'Video Interview',
    version: 'v1.0',
    status: 'published',
    submissionCount: 54,
    updatedAt: '2026-07-30T09:20:00Z',
    fields: [
      {
        id: 'fld-1',
        type: 'number',
        kind: 'input',
        colSpan: 12,
        label: 'Expected Interviews per Month',
        required: true,
      },
      {
        id: 'fld-2',
        type: 'multiselect',
        kind: 'input',
        colSpan: 12,
        label: 'Interview Types',
        required: true,
        options: ['One-way', 'Live panel', 'Coding pairing'],
      },
      {
        id: 'fld-3',
        type: 'text',
        kind: 'input',
        colSpan: 12,
        label: 'Preferred Recording Retention (days)',
        required: false,
      },
      {
        id: 'fld-4',
        type: 'textarea',
        kind: 'input',
        colSpan: 12,
        label: 'Custom Question Bank',
        required: false,
      },
      {
        id: 'fld-5',
        type: 'text',
        kind: 'input',
        colSpan: 12,
        label: 'Operating Regions',
        required: true,
      },
    ],
  },
  {
    id: 'FORM-MANUAL-CONFIG',
    name: 'Manual Recruitment Config',
    productId: 'manual-recruitment',
    productName: 'Manual Recruitment',
    version: 'v1.1',
    status: 'draft',
    submissionCount: 18,
    updatedAt: '2026-08-18T15:45:00Z',
    fields: [
      {
        id: 'fld-1',
        type: 'number',
        kind: 'input',
        colSpan: 12,
        label: 'Recruiter Team Size',
        required: true,
      },
      {
        id: 'fld-2',
        type: 'text',
        kind: 'input',
        colSpan: 12,
        label: 'Operating Regions',
        required: true,
      },
      {
        id: 'fld-3',
        type: 'dropdown',
        kind: 'input',
        colSpan: 12,
        label: 'Preferred ATS Integration',
        required: false,
        options: ['Native', 'Workday', 'Greenhouse', 'Other'],
      },
      {
        id: 'fld-4',
        type: 'textarea',
        kind: 'input',
        colSpan: 12,
        label: 'Workflow Notes',
        required: false,
      },
    ],
  },
];

export function mutateFormTemplate(
  id: string,
  updater: (f: FormTemplate) => FormTemplate,
): FormTemplate | null {
  const idx = formTemplates.findIndex((f) => f.id === id);
  if (idx === -1) return null;
  formTemplates[idx] = updater(formTemplates[idx]);
  return formTemplates[idx];
}

export function addFormTemplate(form: FormTemplate): void {
  formTemplates.push(form);
}

export function nextFormTemplateId(name: string): string {
  const slug = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  return `FORM-${slug || Math.random().toString(36).slice(2, 8).toUpperCase()}`;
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
