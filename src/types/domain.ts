import type { AuditStamp } from '@/lib/auditStamp';
/**
 * Shared domain types across BM features.
 * Mirrors BRD terminology (Customer/Tenant/Subscription/Entitlement).
 * When adding a new type: prefer discriminated unions over optional flags.
 */

// ------------------------------------------------------------ Client / Customer

export type ClientStatus =
  | 'active'
  | 'inactive'
  | 'paused'
  | 'payment_failed'
  | 'pending_activation'
  | 'suspended'
  | 'draft';

export type OnboardingStatus =
  | 'DRAFT'
  | 'PENDING_PAYMENT'
  | 'PENDING_FORMS'
  | 'PENDING_ACTIVATION'
  | 'ACTIVE';

/** How the customer record was created — a BM staff member walking them
 * through the internal onboarding wizard, the prospective client filling
 * out the public self-registration form themselves, or a partner/vendor
 * system calling external-admin/onboarding directly with an already-paid
 * Stripe subscription (REMOTE_ONBOARDING) — distinct from EXTERNAL since no
 * one filled out the public self-registration form for this one. */
export type RegistrationSource = 'INTERNAL' | 'EXTERNAL' | 'REMOTE_ONBOARDING';
/** Where a client / client user came from — a registration source, or ATS Funnl. */
export type RecordSource = RegistrationSource | 'ATS_FUNNL' | 'ATS_MIGRATION';

export type Industry =
  | 'Logistics'
  | 'Retail'
  | 'Manufacturing'
  | 'Healthcare'
  | 'Services'
  | 'Technology';

export type CompanySize =
  | '1-10'
  | '11-50'
  | '51-200'
  | '201-500'
  | '501-1000'
  | '1000+';

export interface Client {
  id: string;
  customerCode?: string;
  name: string;
  /** The numeric Company id this client's employer belongs to (`Client.companyId`
   * on the backend) — 2026-09-10: used to scope "map this person to another
   * client" pickers to the SAME company only (Bajaj Motors + Bajaj Finance
   * under Bajaj Ltd, never a Tata Ltd client). List-endpoint only. */
  companyId?: number;
  /** The client's own numeric id (`Client.clientId`, ATS Funnl's `client_id`) —
   * filters the logs to this client. Detail endpoint only. */
  clientNumericId?: number;
  industry: Industry;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  contactJobTitle?: string;
  /** The client's own email — distinct from `contactEmail` (the primary contact's). */
  clientEmail?: string;
  /** The Client row's own name (e.g. "xyz main tenant") — distinct from
   * `name` above, which is actually the Company name. */
  clientName?: string;
  /** The Client row's own slug code (`Client.clientCode`) — distinct from
   * `customerCode` above (which nothing currently populates). */
  clientCode?: string;
  status: ClientStatus;
  onboardingStatus?: OnboardingStatus;
  registrationSource: RegistrationSource;
  customerId?: number;
  /** The real `Client.id` (backend uuid) — distinct from this domain
   * object's own `id` above, which is actually the OnboardingRequest's
   * uuid (`ClientDetailPage.tsx`'s route param has always been that, not
   * the Client's). Detail-endpoint only — needed wherever an action must
   * target the Client row itself rather than one specific OnboardingRequest
   * (e.g. `AddSubscriptionDialog`'s create-subscription call). */
  realClientId?: string;
  productIds: ProductId[];
  /** Same order/length as `productIds` — each one's real display name,
   * resolved server-side. List-endpoint only; used by
   * OnboardingRequestsListPage's "Product selected" column instead of
   * re-deriving a name from `productIds` (those are internal frontend
   * slugs, not display names). */
  productNames?: string[];
  /** The current subscription's price for its own billing cycle — null when there's no current subscription yet (e.g. still DRAFT). List-endpoint only. */
  amount?: number | null;
  /** True only once the current subscription's status is ACTIVE. List-endpoint only. */
  paid?: boolean;
  mrr: number;
  clientUserCount: number;
  usagePct: number;
  nextBillingDate: string | null;
  createdAt: string;
  /** Full ISO timestamp (not date-only) so lists can order by it. */
  updatedAt?: string;
  /** Resolved server-side from the raw creating-staff-user id — null when unresolvable. Never render a raw uuid in the UI. */
  createdByName: string | null;
  /** Onboarding list: the request the ATS migration gave a migrated client — not a BM onboarding. */
  atsMigrated?: boolean;
  companyLegalName?: string;
  /** The parent Company's own slug code (`Company.companyCode`) — distinct
   * from `customerCode` above (which nothing currently populates). */
  companyCode?: string;
  /** The parent Company's own active/inactive status (`Company.status`) —
   * distinct from `status` above, which is this Client's own lifecycle
   * status. Detail-endpoint only. */
  companyStatus?: CompanyStatus;
  registrationNo?: string;
  companySize?: CompanySize;
  address?: string;
  tenantId?: string;
  tenantName?: string;
  tenantStatus?: 'active' | 'inactive';
  stripeCustomerId?: string;
  totalPaidLifetime?: number;
  funnelWebEnabled?: boolean;
  funnelMobileEnabled?: boolean;
  activeFunnelUsers?: number;
  subscriptionSummary?: string;
  /** Set by external-admin onboarding (activateExternalOnboarding) when the
   * mapped client already had an active Main package and the new package
   * also requested Main — company/client mapping and forms progression
   * still completed; only Subscription creation is deferred until a staff
   * member resolves it via the Onboarding Requests list's "Resolve
   * Conflict" action. Orthogonal to `onboardingStatus` (a wizard-step-
   * progress axis), so both can be shown together. List-endpoint only. */
  pendingSubscriptionConflict?: boolean;
  conflictReason?: string | null;
  /** Set when submitForms()'s auto-activation call threw, leaving this row
   * stuck at PENDING_ACTIVATION — orthogonal to `onboardingStatus`, same
   * reasoning as `pendingSubscriptionConflict`/`conflictReason` above. Null
   * on a row that's simply awaiting a normal manual Activate click (or
   * already ACTIVE) — cleared automatically the moment activation next
   * succeeds. List-endpoint only. */
  lastActivationError?: string | null;
  /** Derived server-side — a finer-grained read on exactly why a row is
   * stuck at PENDING_FORMS/PENDING_ACTIVATION, for OnboardingStatusBadge.
   * Null for every other status (DRAFT/PENDING_PAYMENT/ACTIVE). See the
   * backend's OnboardingRequestListDto.formStatus for the full priority-
   * order reasoning (FORM_SUBMISSION_FAILED > FORM_NOT_FOUND >
   * FORM_PENDING). List-endpoint only. */
  formStatus?: 'FORM_NOT_FOUND' | 'FORM_PENDING' | 'FORM_SUBMISSION_FAILED' | 'ACTIVATION_PENDING' | null;
  /** Not active yet, and the first payment failed or is an unpaid Payment
   * Link — the list offers "Send payment link". List-endpoint only. */
  canSendPaymentLink?: boolean;
  /** The first payment was submitted but then failed (returned bank debit,
   * unverified micro-deposits) — shown as Failed, not Paid. List-endpoint only. */
  paymentFailed?: boolean;
}

// ------------------------------------------------------------ Product / Plan / Package

// Real backend product UUID (or, on a handful of legacy display-only checks,
// one of the 4 original seed slugs below) — widened from a closed union since
// a dynamically-created product (e.g. a new one an admin registers) has
// neither a slug nor any fixed identity to add to a literal union.
export type ProductId = string;

export type UsageMetric = 'unlimited' | 'ai_credits' | 'video_sessions';

export interface Product extends AuditStamp {
  id: ProductId;
  backendId: string;
  numericId: number;
  name: string;
  productCode: string;
  description: string;
  productKey?: string;
  usageMetric: UsageMetric;
  executionSystem: 'ATS' | 'Funnel' | 'External';
  funnel: 'bundled' | 'not_applicable';
  status: 'active' | 'inactive' | 'archived';
  activeSubscriberCount: number;
  /** URL Business Suite POSTs subscription events to. Settable here or via
   * the machine-to-machine feature-sync webhook (POST /products/features) —
   * same underlying column either way. */
  syncEndpoint?: string;
  /** ancile_product_category.product_category_id — the category's numeric
   * surrogate id, not its UUID. Null/undefined = uncategorized. */
  productCategoryId?: number | null;
  /** The product's own MAIN/ADD_ON classification (its ProductCategory's
   * name/code) — distinct from PackageProduct.isRequired, which marks a
   * product as the Main Product within one specific package. */
  productCategoryName?: string | null;
  productCategoryCode?: string | null;
}

export interface ProductCategory {
  id: string;
  productCategoryId: number;
  name: string;
  code: string;
  isActive: boolean;
}

export interface PackageCategory extends AuditStamp {
  id: string;
  packageCategoryId: number;
  name: string;
  code: string;
  isPrimary: boolean;
  isActive: boolean;
}

export interface Feature {
  id: string;
  featureId: number;
  productId: string;
  name: string;
  description?: string;
}

export interface DataRequirement {
  id: string;
  dataRequirementId: number;
  productId: number;
  code: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export type PackageStatus = 'active' | 'inactive' | 'archived';

// ------------------------------------------------------------ Company / Client directory
// Separate from Client/ClientUser above (which model the Customer/onboarding
// domain) — a lightweight company/client directory backed by
// /api/v1/companies and /api/v1/clients.

export type CompanyStatus = 'active' | 'inactive';

export interface CompanyRow extends AuditStamp {
  id: string;
  /** The numeric company_id (Client Users filters on it). */
  companyId: number;
  companyCode: string;
  companyName: string;
  status: CompanyStatus;
  clientCount: number;
  /** Sum of every one of this company's clients' own client-user count —
   * there's no direct Company -> ClientUser relation, it's two hops via
   * Client. */
  clientUserCount: number;
  createdByName: string | null;
  createdAt: string;
}

/** `CompanyRow` plus the fields only the single-company detail endpoint
 * returns (`GET companies/:id`) — no `clientCount` (the detail page counts
 * its own client list instead). */
export interface CompanyDetail {
  id: string;
  companyId: number;
  companyCode: string;
  companyName: string;
  status: CompanyStatus;
  createdByName: string | null;
  createdAt: string;
}

export interface DirectoryClientRow extends AuditStamp {
  /** Where it came from — the list's Source column. */
  source?: RecordSource;
  id: string;
  clientCode: string;
  clientName: string;
  /** The client's own billing email — distinct from any ClientUser contact's
   * email. Nullable: optional at creation, so an older/never-set client may
   * have none on file. */
  email: string | null;
  companyId: number;
  companyName: string;
  status: CompanyStatus;
  /** Where onboarding stands: ACTIVE once activated, else the latest request's
   * status (e.g. PENDING_ACTIVATION); null when the client has none. */
  onboardingStatus: OnboardingStatus | null;
  userCount: number;
  createdByName: string | null;
  createdAt: string;
  /** The most recent OnboardingRequest for this client, if any — links this
   * row to the existing Customer detail page (`/clients/:onboardingRequestId`),
   * which is keyed by OnboardingRequest id, not this row's own `id`. */
  onboardingRequestId: string | null;
}

export interface PackageProduct {
  productId: string;   // backend UUID
  name: string;
  productCode: string;
  featureIds: string[];
  /** True = this package's Main Product, false = an Add-on. At most one
   * product per package may be true (Package Composition Rules). */
  isRequired: boolean;
}

export type PriceType = 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export type LimitRange = 'weekly' | 'monthly' | 'yearly';

export interface PackagePricing {
  priceType: PriceType;
  /** The ACH price for this tier — flat, no card-processing surcharge.
   * This is the one number staff type into the Package form; the Card
   * price below is always derived from it. */
  priceValue: number;
  /** Synced Stripe Price id for the ACH price (read-only, server-derived). */
  stripePriceId?: string | null;
  /** Synced Stripe Price id for the Card price (ACH price × 1.03) —
   * catalog visibility only, not what checkout actually charges against. */
  stripeCardPriceId?: string | null;
}

export interface Package extends AuditStamp {
  id: string;
  name: string;
  /** Auto-derived from name at creation; immutable thereafter. */
  code: string;
  description: string | null;
  products: PackageProduct[];
  pricing: PackagePricing[];
  chargeCycle: 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  // One-time fee (USD) charged alongside the recurring price on a client's
  // first billing cycle only — never repeated on renewal. Null = no fee.
  setupFee: number | null;
  status: PackageStatus;
  activeSubscriptions: number;
  metricName: string | null;
  limitMin: number | null;
  limitMax: number | null;
  limitRange: LimitRange | null;
  overagePolicy: string | null;
  /** ancile_package_category.package_category_id — the category's numeric
   * surrogate id, not its UUID. Null/undefined = uncategorized. */
  packageCategoryId?: number | null;
  /** Synced Stripe Product id for this package (read-only, server-derived). */
  stripeProductId?: string | null;
  createdAt: string;
}

// ------------------------------------------------------------ Subscription

export type SubscriptionStatus =
  | 'pending'
  | 'active'
  | 'paused'
  | 'suspended'
  | 'payment_failed'
  | 'cancelled'
  | 'expired';

export type BillingCycle = 'weekly' | 'monthly' | 'annual';

export const CANCEL_REASONS = [
  'client_request',
  'non_payment',
  'breach_of_terms',
  'other',
] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];

export const CANCEL_REASON_LABEL: Record<CancelReason, string> = {
  client_request: 'Client request',
  non_payment: 'Non-payment',
  breach_of_terms: 'Breach of terms',
  other: 'Other',
};

export interface SubscriptionLifecycleEntry {
  at: string;
  actor: string;
  action: 'paused' | 'resumed' | 'cancelled';
  reason?: string;
  cancelReason?: CancelReason;
}

/** A Stripe account mode — live, or test / sandbox. */
export type StripeMode = 'live' | 'test';
/** A list filter's Stripe mode — one mode, or every one. */
export type StripeModeFilter = StripeMode | 'all';

export interface Subscription {
  id: string;
  /** The internal numeric Subscription id (`ancile_subscription.subscription_id`) — distinct from `stripeSubscriptionId`, which is Stripe's own id for the recurring object. */
  subscriptionId: number;
  clientId: string;
  clientName: string;
  productOrPackage: string;
  planName: string;
  /** The plan's PackageCategory name (e.g. "AI Recruiting", "Add-ons") —
   * null for a plan with no category assigned. Optional because only
   * SubscriptionsListPage's own endpoint surfaces it today (matches
   * `onboardingRequestId`'s own precedent). */
  packageCategoryName?: string | null;
  /** The package's list price for its cycle (before any card fee). */
  amount: number;
  /** Which Stripe mode its Stripe subscription is in; null = not on Stripe. */
  stripeMode?: StripeMode | null;
  /** What the client is actually billed, matching Stripe — only from the
   * Subscriptions list endpoint. */
  amountBreakdown?: {
    packagePrice: number;
    cardFee: number;
    recurringTotal: number;
    cardFeePercent: number | null;
    setupFee: number;
    firstPaymentTotal: number;
    /** Billed in Stripe at its own price, not the package's (e.g. migrated
     * from ATS) — packagePrice / recurringTotal are Stripe's amount. */
    stripePrice?: boolean;
  };
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  /** When the current billing period started (the most recent charge) —
   * distinct from `nextBillingDate`, the upcoming renewal. */
  currentBillingDate: string | null;
  nextBillingDate: string | null;
  stripeSubscriptionId?: string;
  /** How renewals are paid — `card`: auto-charged by Stripe; `ach`: offline
   * ACH (`label` is the masked bank account); `other`: manual invoice /
   * payment link, or not paid yet. Only from the Subscriptions endpoints. */
  paymentMethod?: { type: 'card' | 'ach' | 'other'; label: string | null };
  /** The stored payment method doesn't exist in the connected Stripe account — collect it again. */
  paymentMethodMissing?: boolean;
  pauseReason?: string;
  /** The OnboardingRequest this package was selected under (2026-09-28) —
   * a client can hold several onboardings, and one onboarding can now hold
   * several packages (0-1 Main + N Add-ons), each its own Subscription row
   * with its own real Stripe recurring subscription. Rows sharing this id
   * came from the same package selection and are grouped together in the
   * UI, even though each still bills separately in Stripe — also the scope
   * a Main-package cancellation cascades to
   * (subscription-cascading-cancellation.spec.md). Still optional here only
   * for `isMain`'s sake (not every endpoint derives that), not this field —
   * both `ClientDetailPage`'s and `SubscriptionsListPage`'s own endpoints
   * surface it as of 2026-09-29. */
  onboardingRequestId?: number;
  /** `packageCategory.isPrimary === true` — real, backend-driven flag
   * (subscription-plan-upgrade-downgrade.spec.md), replacing an earlier
   * `isMain` heuristic ("is this the first subscription created under its
   * OnboardingRequest") that both `SubscriptionsListPage`'s and
   * `ClientDetailPage`'s own endpoints now populate correctly. Gates the
   * Edit/Upgrade-Downgrade action to Main packages only — false for an
   * Add-on or an uncategorized plan. Optional for the same reason
   * `onboardingRequestId` above is (not every endpoint surfaced it before
   * this revision, though both now do). */
  isMainPackage?: boolean;
  cancellation?: {
    reason: CancelReason;
    notes?: string;
    at: string;
  };
  /** Non-null while a cancellation is scheduled but not yet finalized —
   * requested within the 10-day notice window (subscription-cancellation-
   * notice-period.spec.md). `notice_deferred` (the "Yes"/no-charge choice)
   * finalizes `finalizeAt` days after `requestedAt`; `charged_with_credit`
   * (the "No" choice) lets the already-scheduled cycle bill normally and
   * finalizes 30 days after that. */
  pendingCancellation?: {
    requestedAt: string;
    finalizeAt: string;
    deferralType: 'notice_deferred' | 'charged_with_credit';
  };
  /** The client asked to cancel (ATS Funnl "Request cancellation") — open
   * until staff act on it with Cancel, or the client revokes it. */
  clientCancellationRequest?: { requestedAt: string };
  /** Non-null while a pause is scheduled but hasn't finalized yet (BRD
   * pause/resume deferred revision) — set once Pause is requested, cleared
   * once the daily reconciliation job actually pauses it. */
  pendingPause?: { requestedAt: string; finalizeAt: string };
  /** Non-null while a Main-package downgrade is scheduled but hasn't
   * released yet (subscription-plan-upgrade-downgrade.spec.md) — the new
   * (lower) plan takes effect automatically on `effectiveAt`, no charge
   * until then. */
  pendingPlanChange?: {
    planName: string;
    billingCycle: BillingCycle;
    effectiveAt: string;
  } | null;
  lifecycle?: SubscriptionLifecycleEntry[];
  /** Where it was created: BM, SELF_REGISTRATION, EXTERNAL, ATS_FUNNL … */
  source?: string;
  /** Its latest lifecycle change (e.g. SUBSCRIPTION_UPGRADED) and where that came from. */
  lastChange?: {
    event: string;
    source: string | null;
    author?: string | null;
    at: string | null;
  } | null;
}

// ------------------------------------------------------------ Usage

export interface UsageRow {
  clientId: string;
  clientName: string;
  productId: ProductId;
  productName: string;
  used: number | null;
  limit: number | 'unlimited';
  metric: UsageMetric;
}

// ------------------------------------------------------------ Billing (invoices + Stripe webhook events)

export type InvoiceStatus = 'paid' | 'open' | 'failed' | 'refunded' | 'void' | 'pending_ach';

export const REFUND_REASONS = [
  'duplicate',
  'service_not_delivered',
  'client_request',
  'error',
] as const;
export type RefundReason = (typeof REFUND_REASONS)[number];

export const REFUND_REASON_LABEL: Record<RefundReason, string> = {
  duplicate: 'Duplicate charge',
  service_not_delivered: 'Service not delivered',
  client_request: 'Client request',
  error: 'Error / correction',
};

export interface InvoiceRefund {
  amount: number;
  reason: RefundReason;
  notes?: string;
  at: string;
  actor: string;
}

export interface Invoice {
  id: string;
  /** As printed on the invoice PDF (`ANCILE-INV-000412`); absent from an older API. */
  number?: string;
  clientId: string;
  clientName: string;
  /** The invoice's package; null / absent when unknown. */
  planName?: string | null;
  amount: number;
  /** The one-time package setup fee already included in `amount` — only set
   * on a cycle-1 (first-charge) invoice; undefined on every later renewal. */
  setupFee?: number;
  /** The 3% card-processing surcharge already included in `amount` — only
   * set on a card-charged cycle-1 invoice; undefined otherwise (ACH/invoice
   * cycles never carry one, and neither does a later renewal). */
  surcharge?: number;
  currency: 'USD';
  periodStart: string;
  periodEnd: string;
  issuedAt: string;
  status: InvoiceStatus;
  stripePaymentIntentId?: string;
  refund?: InvoiceRefund;
}

export type WebhookDeliveryStatus = 'delivered' | 'failed' | 'retrying';

export interface WebhookEvent {
  id: string;
  /** Any Stripe event type the webhook endpoint received — not narrowed to
   * the handful this app has a processor branch for (StripeWebhookProcessor
   * still records and displays an event it has no handler for). */
  type: string;
  receivedAt: string;
  status: WebhookDeliveryStatus;
  attemptCount: number;
  relatedInvoiceId?: string;
  relatedClientName?: string;
  message?: string;
}

export interface BillingKpis {
  mrr: number;
  mrrDelta: number;
  paymentSuccessRate: number;
  failedPaymentsCount: number;
  upcomingRenewalsCount: number;
  upcomingRenewalsAmount: number;
}

// ------------------------------------------------------------ Activity / Audit (light — for dashboard)

export type ActivityKind =
  | 'subscription.paused'
  | 'subscription.resumed'
  | 'subscription.cancelled'
  | 'client.user.created'
  | 'client.user.invited'
  | 'client.user.deactivated'
  | 'payment.failed'
  | 'payment.succeeded'
  | 'payment.refunded'
  | 'plan.updated'
  | 'role.created'
  | 'onboarding.completed';

// ------------------------------------------------------------ Client Users (Funnel access)

export type ClientUserStatus = 'active' | 'invited' | 'inactive' | 'expired';

export type FunnelChannel = 'web' | 'mobile' | 'both' | 'pending' | 'none';

/** One (person, client) mapping — the shape the Client detail page's own
 * Users tab still uses (already scoped to one client). `id` is the
 * assignment id, not the person's — what resend/deactivate/reactivate act
 * on (2026-09-09: ClientUser split into a person + per-client assignment,
 * since role/status can now differ per client the person is mapped to). */
export interface ClientUser {
  id: string;
  /** The person (ClientUser) id — what person-level deactivate/reactivate act on; `id` above is this mapping's assignment id. */
  personId?: string;
  fullName: string;
  email: string;
  clientId: string;
  clientName: string;
  companyName: string;
  status: ClientUserStatus;
  invitedAt: string;
  activatedAt?: string;
  createdBy: string;
  /** The creating staff member's display name, resolved server-side — null when unresolvable (e.g. a deactivated/deleted staff account). Never render `createdBy` (a raw uuid) directly in the UI; use this instead. */
  createdByName: string | null;
  funnelAccess: FunnelChannel;
  isPrimary?: boolean;
  /** The user's role on this client (Admin for the primary user). */
  roleName?: string;
}

/** One of a person's (client, role/status) mappings — the Client Users
 * page's per-row detail, one entry per client they're mapped to. */
export interface ClientUserAssignment {
  assignmentId: string;
  clientId: string;
  clientName: string;
  companyName: string;
  status: ClientUserStatus;
  isPrimary: boolean;
  /** The user's role on this client (Admin for the primary user). */
  roleName: string;
  /** That role's id (`ClientRole.clientRoleId`); null if the role row is missing. */
  roleId?: number | null;
  invitedAt: string;
  activatedAt?: string;
}

/** The Client Users page's row shape — one person (one login/identity),
 * with every client they're mapped to. */
export interface ClientUserPerson extends AuditStamp {
  /** Where it came from — the list's Source column. */
  source?: RecordSource;
  id: string;
  fullName: string;
  email: string;
  createdBy: string;
  createdByName: string | null;
  createdAt: string;
  assignments: ClientUserAssignment[];
}

// ------------------------------------------------------------ Notifications (in-app log + trigger config)

export type NotificationCategory =
  | 'payment'
  | 'usage'
  | 'onboarding'
  | 'user'
  | 'subscription'
  | 'renewal'
  | 'admin';

export type NotificationSeverity = 'info' | 'success' | 'warning' | 'danger';

export interface NotificationEntry {
  id: string;
  title: string;
  detail: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  createdAt: string;
  isRead: boolean;
  clientId?: string;
  clientName?: string;
}

export type NotificationChannel = 'email' | 'inapp' | 'both';

export interface NotificationTrigger {
  id: string;
  event: string;
  description: string;
  roleIds: string[];
  roleNames: string[];
  channel: NotificationChannel;
  enabled: boolean;
  /** In-app bell/feed title template. {{variable}} placeholders are
   * substituted at fire time. Null/undefined falls back to the hardcoded
   * title the triggering code builds itself. */
  inAppTitleTemplate?: string | null;
  /** In-app bell/feed detail template — same substitution/fallback rule
   * as inAppTitleTemplate. */
  inAppDetailTemplate?: string | null;
  /** Email subject template, used when channel is Email or Both. Falls
   * back to the in-app title when not configured. */
  emailSubjectTemplate?: string | null;
  /** Email body template, used when channel is Email or Both. Falls back
   * to the in-app detail when not configured. */
  emailBodyTemplate?: string | null;
}

// ------------------------------------------------------------ Audit Log

export type AuditActionCode =
  | 'subscription.paused'
  | 'subscription.resumed'
  | 'subscription.cancelled'
  | 'customer.created'
  | 'customer.updated'
  | 'customer.suspended'
  | 'role.created'
  | 'role.updated'
  | 'role.deleted'
  | 'role.permission_changed'
  | 'staff.created'
  | 'staff.updated'
  | 'staff.suspended'
  | 'staff.reactivated'
  | 'user.created'
  | 'user.invited'
  | 'payment.received'
  | 'payment.failed'
  | 'payment.refunded'
  | 'login.success'
  | 'login.failure'
  | 'webhook.retried'
  | 'staff.role_changed'
  | 'staff.clients_changed'
  | 'sqs.message_received'
  | 'sqs.message_sent'
  | 'sqs.message_applied'
  | 'sqs.message_rejected'
  | 'sqs.message_skipped'
  | 'sqs.message_acknowledged'
  | 'sqs.message_dead_lettered';

export type AuditActorKind = 'staff' | 'system' | 'automated';

/** A single before -> after (or list add/remove) change line — computed
 * server-side (`ancilebackend`'s `AuditService.toView()`), not derived here.
 * `type: 'value'` uses before/after; `type: 'list'` uses added/removed. */
export interface AuditChangeEntry {
  field: string;
  type: 'value' | 'list';
  before?: string;
  after?: string;
  added?: string[];
  removed?: string[];
}

export interface AuditLogEntry {
  id: string;
  action: AuditActionCode;
  /** Plain-English action label, e.g. "Role Permission Changed" —
   * server-computed, render this rather than `action` in the UI. Optional:
   * the still-mock-backed audit echoes in `clients/api.ts`/
   * `registrations/api.ts`/`mockDb.ts` don't set it; only the real
   * `GET /audit-logs` response (`features/audit/api.ts`) always does. */
  actionLabel?: string;
  /** Plain-English before/after diff — server-computed, render this rather
   * than parsing `before`/`after` JSON. Optional, same reason as
   * `actionLabel` above. */
  changes?: AuditChangeEntry[];
  entity: string;
  entityId?: string;
  summary: string;
  actor: string;
  actorKind: AuditActorKind;
  /** The actor's role when they are internal staff ("Super Admin"). */
  actorRole?: string;
  ip?: string;
  clientId?: string;
  clientName?: string;
  /** Where the change came from (BM, ATS_FUNNL, SQS, STRIPE …); unset on older rows. */
  source?: string;
  before?: string;
  after?: string;
  occurredAt: string;
}

export interface ActivityEntry {
  id: string;
  timestamp: string;
  actor: string;
  kind: ActivityKind;
  targetClientId?: string;
  targetClientName?: string;
  note: string;
}

// ------------------------------------------------------------ Dashboard

export interface DashboardKpis {
  activeClients: number;
  activeClientsDelta: number;
  activeSubscriptions: number;
  activeSubscriptionsPaused: number;
  activeSubscriptionsPaymentFailed: number;
  mrr: number;
  mrrDelta: number;
  pendingActions: number;
  pendingRegistrations: number;
  pendingAccessRequests: number;
}

export type ActionItemTone = 'primary' | 'destructive' | 'warning' | 'neutral';

export interface ActionItem {
  id: string;
  title: string;
  tone: ActionItemTone;
  actionLabel: string;
  actionHref: string;
}

export type SystemHealthStatus = 'healthy' | 'degraded' | 'failed' | 'disconnected';

export interface SystemHealthEntry {
  id: string;
  name: string;
  status: SystemHealthStatus;
  note?: string;
}

export interface UsageHighlight {
  id: string;
  clientName: string;
  productName: string;
  used: number;
  limit: number | null;
  paused?: boolean;
}

// ------------------------------------------------------------ Internal Staff (BM users)

// 2026-10-12 — no longer includes 'pending'. That used to be a derived
// display state meaning "ACTIVE in the DB but not yet verified via Azure AD"
// — conflated real account status with SSO verification, showing the same
// signal twice (once here, once in the separate AzureAdVerification/"Azure
// AD" column) under different labels. Status now always reflects the real
// stored value; see StaffUser.azureAd for verification state instead.
export type StaffStatus = 'active' | 'suspended';

export type StaffDepartment =
  | 'Sales'
  | 'Finance'
  | 'Operations'
  | 'Product'
  | 'IT'
  | 'HR';

export type AzureAdVerification = 'verified' | 'pending' | 'not_linked';

export interface StaffUser extends AuditStamp {
  id: string;
  fullName: string;
  email: string;
  department: StaffDepartment;
  roles: string[];
  azureAd: AzureAdVerification;
  /** Backend-computed display label for `azureAd` — "Not Linked"/"Verified"/"Pending". */
  azureAdLabel: string;
  status: StaffStatus;
  lastLoginAt?: string;
  /** Real Client UUIDs this staff member is scoped to. Empty = unscoped (sees every client). */
  assignedClientIds: string[];
}

// ------------------------------------------------------------ Roles & Permissions

export type RoleType = 'system' | 'standard' | 'custom';

// Matches the backend's PermissionResource enum values exactly (rbac-admin.spec.md
// B2 taxonomy collapse, further split 2026-10-06 "per-tab permission split")
// — the frontend module key and the backend resource string are identical,
// so a matrix cell round-trips to a real `resource:action` permission with
// no translation table needed. One resource per sidebar tab: the former
// single `customer` module (which gated Companies, Clients, AND Onboarding
// Requests behind one checkbox) is now `companies`/`clients`/
// `onboarding-requests`; the former single `products` module (Products,
// Package Categories, Packages) is now `products`/`package-categories`/
// `packages`; the former single `staff` module (Internal Staff, Roles &
// Permissions) is now `staff`/`roles`. `tenant` removed the same day — a
// leftover placeholder resource with no sidebar tab or endpoint ever gated
// on it. Order here mirrors Sidebar.tsx's own group order (Clients /
// Commercial / Operations / Administration) so the Role editor's default
// row order reads the same as the nav.
export const PERMISSION_MODULE_KEYS = [
  'companies',
  'clients',
  'users',
  'onboarding-requests',
  'products',
  'package-categories',
  'packages',
  'subscriptions',
  'billing',
  'usage',
  'notifications',
  'forms',
  'staff',
  'roles',
  'audit-log',
  'reports',
  'settings',
] as const;

export type PermissionModuleKey = (typeof PERMISSION_MODULE_KEYS)[number];

export const PERMISSION_MODULE_LABEL: Record<PermissionModuleKey, string> = {
  companies: 'Companies',
  clients: 'Clients',
  'onboarding-requests': 'Onboarding Requests',
  subscriptions: 'Subscriptions',
  products: 'Products',
  'package-categories': 'Package Categories',
  packages: 'Packages',
  billing: 'Billing & Stripe',
  users: 'Client Users',
  staff: 'Internal Staff',
  roles: 'Roles & Permissions',
  forms: 'Form Builder',
  usage: 'Usage & Entitlements',
  'audit-log': 'Audit Log',
  notifications: 'Notifications',
  reports: 'Reports',
  settings: 'Settings',
};

export type RoleActionKey = 'view' | 'add' | 'edit' | 'delete';

export type RolePermissionMatrix = Record<
  PermissionModuleKey,
  Record<RoleActionKey, boolean>
>;

/**
 * Subscriptions-only granular actions (2026-10-05), replacing the single
 * bundled `subscriptions:edit` cell in the main matrix above for these 6
 * real mutating operations — a role can be granted e.g. Pause without also
 * getting Cancel. `view`/`add`/`delete` on `subscriptions` stay in
 * `RolePermissionMatrix` above unchanged; only `edit`'s replacement lives
 * here. Kept as its own field (not folded into `RolePermissionMatrix`,
 * which is a uniform 4-column grid shared by all 13 modules) because
 * `subscriptions` is the only module with action-level granularity beyond
 * the standard 4 — see RoleEditor.tsx's own doc comment on why this renders
 * as a separate section rather than extra matrix columns.
 */
export type SubscriptionActionKey =
  | 'change-billing-date'
  | 'upgrade'
  | 'downgrade'
  | 'pause'
  | 'resume'
  | 'cancel';

export const SUBSCRIPTION_ACTION_KEYS: readonly SubscriptionActionKey[] = [
  'change-billing-date',
  'upgrade',
  'downgrade',
  'pause',
  'resume',
  'cancel',
];

export const SUBSCRIPTION_ACTION_LABEL: Record<SubscriptionActionKey, string> = {
  'change-billing-date': 'Change Billing Date',
  upgrade: 'Upgrade Package',
  downgrade: 'Downgrade Package',
  pause: 'Pause Subscription',
  resume: 'Resume Subscription',
  cancel: 'Cancel Subscription',
};

export interface Role {
  id: string;
  name: string;
  description: string;
  type: RoleType;
  userCount: number;
  status: 'active' | 'inactive';
  permissions: RolePermissionMatrix;
  subscriptionActions: Record<SubscriptionActionKey, boolean>;
}

// ------------------------------------------------------------ Form Builder

export type FormFieldType =
  | 'text'
  | 'number'
  | 'email'
  | 'phone'
  | 'date'
  | 'dropdown'
  | 'multiselect'
  | 'checkbox'
  /** 2026-09-22 — the "tick as many as you want" list; renders identically to
   * how 'checkbox' used to behave with options before this type existed.
   * 'checkbox' with options is now single-choice only (radio buttons) — see
   * `FormField.options`'s own doc comment. */
  | 'multicheckbox'
  | 'textarea'
  | 'file'
  /** Drawable signature pad — captured value is a PNG data URL string
   * (see formBuilder/SignaturePad.tsx). Stored the same as any other field's
   * answer, in the OnboardingFormResponse JSON blob; no schema change. */
  | 'signature'
  /** One JPG/PNG per named document (`options`), uploaded to private
   * storage — the answer is a `FormImageAnswer[]` (formBuilder/formImages.ts).
   * See form-builder-field-enhancements.spec.md. */
  | 'image'
  /** Single choice — radio buttons, one stored value (fbe.AC10). Unlike a
   * Checkbox-with-options, a dedicated type with its own palette entry. */
  | 'radio'
  // Layout/display-only types (form-builder.spec.md) — presentational rows,
  // no captured value. See `getFieldKind`.
  | 'heading'
  | 'subheading'
  | 'paragraph';

/** Field types that render as static text on the canvas — no value captured, no validation. */
const DISPLAY_FIELD_TYPES: ReadonlySet<FormFieldType> = new Set(['heading', 'subheading', 'paragraph']);

/**
 * `kind` is derived from `type` alone, not a persisted backend column (see
 * form-builder.spec.md, Explicitly Out of Scope) — every existing input type
 * defaults to `'input'`, so this is additive and doesn't change behavior for
 * the 10 pre-existing field types (form-builder.AC4).
 */
export function getFieldKind(type: FormFieldType): 'input' | 'display' {
  return DISPLAY_FIELD_TYPES.has(type) ? 'display' : 'input';
}

export interface FormField {
  id: string;
  type: FormFieldType;
  /** Derived from `type` via `getFieldKind` — not sent by the backend. */
  kind: 'input' | 'display';
  label: string;
  placeholder?: string;
  helpText?: string;
  required: boolean;
  /** Configurable option values — Dropdown/Multi-select/Multi Checkbox's
   * picklist, or (when non-empty) a Checkbox rendered as radio buttons
   * (single choice only — see `FormFieldType`'s 'multicheckbox' member for
   * the "pick several" equivalent) instead of a single boolean toggle. */
  options?: string[];
  /** Per-option width (12-column grid, same scale as the field's own
   * `colSpan`) — parallel array, same length/order as `options`. Empty/
   * unset (every field before this feature) means every option renders at
   * full width, one per line. */
  optionColSpans?: number[];
  /** Conditional visibility ("show this field only when…") — both undefined/
   * null means always shown (every field before this feature, unchanged).
   * The referenced field is always another field on the same template whose
   * type is 'checkbox' with configured `options` (single-choice, so
   * `dependsOnValue` unambiguously names the one selected option) —
   * 'multicheckbox'/'multiselect'/'dropdown' fields can't be visibility
   * triggers. */
  dependsOnFieldId?: string | null;
  dependsOnValue?: string | null;
  /** 12-column grid width (1-12). Adjacent fields whose colSpan sums to <=12 render side by side. */
  colSpan: number;
  /** Numeric IDs of every data requirement this field is tagged with — [] when untagged. */
  dataRequirementIds?: number[];
  /** Codes of every data requirement this field is tagged with — same order as dataRequirementIds. */
  requirementCodes?: string[];
  /** Only meaningful on a 'heading'/'subheading' field: when true, this
   * field starts a new page in the fill-out flow (see `pageFlow.ts`'s
   * `buildFormPages`), with a progress bar tracking page-by-page progress.
   * false/unset for every field before this feature — a template with no
   * page breaks renders as one continuous page, unchanged. */
  pageBreak?: boolean;
  /** Heading/Sub heading text styling — unset/false on every field means
   * exactly today's look (left-aligned, the type's own default size, the
   * app's default font, no bold/italic/underline). Ignored for other types. */
  textAlign?: 'left' | 'center' | 'right' | null;
  fontSize?: 'sm' | 'md' | 'lg' | 'xl' | null;
  fontFamily?: 'sans' | 'serif' | 'mono' | null;
  fontBold?: boolean;
  fontItalic?: boolean;
  fontUnderline?: boolean;
  /** Which option is pre-selected by default — Checkbox-with-options
   * (radio-group) fields only. Unset means nothing pre-selected, matching
   * every field before this feature. */
  defaultOption?: string | null;
  /** Inclusive bounds a submitted value must fall within — Number fields
   * only. Independent of each other (either can be set alone). Unset means
   * unbounded, matching every field before this feature. */
  minValue?: number | null;
  maxValue?: number | null;
  /** Character-length bounds — Long text (textarea; maxLength only) and
   * Text input (both minLength/maxLength) fields. Independent of each
   * other. Unset means unbounded, matching every field before this
   * feature. */
  minLength?: number | null;
  maxLength?: number | null;
  /** Phone only — dialling code shown in front of the number and saved
   * with every answer (e.g. "+1"). Unset = none. On Phone fields
   * minLength/maxLength above are digit-count bounds (unset = 7–15). */
  countryCode?: string | null;
  /** Image upload only — example image per document, parallel to `options`
   * (the document names); "" = no example. */
  optionImageUrls?: string[];
  /** Dropdown only — stored value saved with each answer, parallel to
   * `options` (the labels shown). Unset/"" = the label is the value. */
  optionValues?: string[];
  /** Image upload only — maximum size per image in MB (unset = 5). */
  maxFileSizeMb?: number | null;
}

export type FormTemplateStatus = 'published' | 'draft' | 'archived';

export interface FormTemplate extends AuditStamp {
  id: string;
  name: string;
  productId: ProductId;
  productName: string;
  version: string;
  status: FormTemplateStatus;
  fields: FormField[];
  submissionCount: number;
  updatedAt: string;
  /** Rendered form width, in pixels. Unset = auto width (today's behavior). */
  widthPx?: number | null;
  /** Rendered form height, in pixels — the form scrolls internally past
   * this height. Unset = auto height, grows with content (unchanged). */
  heightPx?: number | null;
  /** Rendered form background color, hex. Unset = default background. */
  backgroundColor?: string | null;
  /** Rendered form border thickness preset. Unset = no border (unchanged). */
  borderWidth?: 'thin' | 'medium' | 'hard' | null;
  /** Whether a thank-you screen shows after this form is submitted. */
  thankYouEnabled?: boolean;
  thankYouHeading?: string | null;
  thankYouMessage?: string | null;
  /** Falls back to FormThankYouScreen's default accent when unset. */
  thankYouAccentColor?: string | null;
}

// ------------------------------------------------------------ System Settings

export interface AzureAdTenant {
  id: string;
  name: string;
  tenantId: string;
  domain: string;
  status: 'active' | 'inactive';
}

export interface StripeConfig {
  mode: 'live' | 'test';
  publishableKeyMasked: string;
  secretKeyMasked: string;
  webhookEndpoint: string;
  lastWebhookStatus: 'succeeded' | 'failed';
  lastWebhookAt: string;
}

export interface EmailConfig {
  provider: string;
  fromAddress: string;
  fromName: string;
  apiKeyMasked: string;
}

export type IntegrationSystem = 'ATS' | 'Funnel';

export interface IntegrationHealth {
  system: IntegrationSystem;
  endpoint: string;
  lastSyncAt: string;
  status: 'healthy' | 'degraded' | 'down';
}

export interface GeneralSettings {
  /** ISO 4217 code, e.g. USD. */
  defaultCurrency: string;
  abandonedOnboardingAlertHours: number;
  auditLogRetentionYears: number;
  usageAlertThresholdPct: number;
}

export interface SystemSettings {
  azureAdTenants: AzureAdTenant[];
  stripe: StripeConfig;
  email: EmailConfig;
  integrations: IntegrationHealth[];
  general: GeneralSettings;
}

// Backed by a real backend (ancilebackend/src/modules/settings), unlike the
// rest of SystemSettings above which is still mock-only — see
// features/settings/api.ts's getDateTimeFormat/updateDateTimeFormat.
export type DateFormat = 'MM_DD_YYYY' | 'DD_MM_YYYY' | 'YYYY_MM_DD';
/** OFF: dates only — no time of day anywhere in the app. */
export type TimeFormat = 'H12' | 'H24' | 'OFF';

export const DATE_FORMAT_LABEL: Record<DateFormat, string> = {
  MM_DD_YYYY: 'MM-DD-YYYY (10-05-2026)',
  DD_MM_YYYY: 'DD-MM-YYYY (05-10-2026)',
  YYYY_MM_DD: 'YYYY-MM-DD (2026-10-05)',
};

export const TIME_FORMAT_LABEL: Record<TimeFormat, string> = {
  H12: '12-hour (2:30 PM)',
  H24: '24-hour (14:30)',
  OFF: 'Off (dates only)',
};

export interface DateTimeFormatSettings {
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
}

/** GET settings/display — every staff screen's date/time format and which
 * optional pages are shown (no settings permission needed). */
export interface DisplaySettings extends DateTimeFormatSettings {
  showQueueLog: boolean;
}
