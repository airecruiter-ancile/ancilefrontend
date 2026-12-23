import { AlertTriangle } from 'lucide-react';

import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { formatDate } from '@/lib/format';
import type {
  ClientStatus,
  ClientUserStatus,
  CompanyStatus,
  FormTemplateStatus,
  InvoiceStatus,
  OnboardingStatus,
  PackageStatus,
  RecordSource,
  RegistrationSource,
  StaffStatus,
  SubscriptionStatus,
  WebhookDeliveryStatus,
} from '@/types/domain';

type StatusVariant = NonNullable<BadgeProps['variant']>;

/**
 * Maps domain statuses to Badge variants. Keeping the mapping centralised
 * (constitution: no colour-only status indication + consistent lifecycle vocab).
 */

const CLIENT_STATUS: Record<ClientStatus, { label: string; variant: StatusVariant }> = {
  active: { label: 'Active', variant: 'success' },
  // Deactivated by staff (Client.isActive false) — as the Clients list shows it.
  inactive: { label: 'Inactive', variant: 'destructive' },
  paused: { label: 'Paused', variant: 'purple' },
  payment_failed: { label: 'Payment failed', variant: 'destructive' },
  pending_activation: { label: 'Pending activation', variant: 'warning' },
  suspended: { label: 'Suspended', variant: 'destructive' },
  draft: { label: 'Draft', variant: 'muted' },
};

const SUBSCRIPTION_STATUS: Record<
  SubscriptionStatus,
  { label: string; variant: StatusVariant }
> = {
  pending: { label: 'Pending', variant: 'warning' },
  active: { label: 'Active', variant: 'success' },
  paused: { label: 'Paused', variant: 'purple' },
  payment_failed: { label: 'Payment failed', variant: 'destructive' },
  suspended: { label: 'Suspended', variant: 'destructive' },
  cancelled: { label: 'Cancelled', variant: 'muted' },
  expired: { label: 'Expired', variant: 'muted' },
};

/** Just the label half of SUBSCRIPTION_STATUS, for the rare non-badge call
 * site (e.g. an inline tooltip sentence) that needs the same wording without
 * pulling in a full Badge. */
export const SUBSCRIPTION_STATUS_LABEL: Record<SubscriptionStatus, string> = Object.fromEntries(
  Object.entries(SUBSCRIPTION_STATUS).map(([status, { label }]) => [status, label]),
) as Record<SubscriptionStatus, string>;

export function ClientStatusBadge({ status }: { status: ClientStatus }) {
  const { label, variant } = CLIENT_STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}

/** A subscription with a cancellation scheduled but not yet finalized
 * (subscription-cancellation-notice-period.spec.md) can otherwise still be
 * showing any lifecycle status underneath — commonly `pending` for a row
 * still awaiting its first charge — which reads as unrelated to the
 * cancellation in progress. Passing `pendingCancellation` overrides the
 * badge to surface that instead, since it's the more actionable fact. */
export function SubscriptionStatusBadge({
  status,
  pendingCancellation,
  clientCancellationRequest,
}: {
  status: SubscriptionStatus;
  pendingCancellation?: { finalizeAt: string };
  /** The client's own request (ATS Funnl) — shown until staff act on it with Cancel. */
  clientCancellationRequest?: { requestedAt: string };
}) {
  if (pendingCancellation) {
    return (
      <div className="space-y-1">
        <Badge variant="warning" className="whitespace-normal text-center leading-tight">
          Scheduled for cancellation
        </Badge>
        <div className="text-xs text-red-600">
          Cancels on {formatDate(pendingCancellation.finalizeAt)}
        </div>
        {clientCancellationRequest ? (
          <div className="text-xs text-muted-foreground">Requested by the client</div>
        ) : null}
      </div>
    );
  }
  const { label, variant } = SUBSCRIPTION_STATUS[status];
  if (clientCancellationRequest) {
    return (
      <div className="space-y-1">
        <Badge variant={variant}>{label}</Badge>
        <div
          className="text-xs font-medium text-amber-700 dark:text-amber-400"
          title="The client asked to cancel from ATS Funnl — use Cancel Subscription to act on it."
        >
          Cancellation requested · {formatDate(clientCancellationRequest.requestedAt)}
        </div>
      </div>
    );
  }
  return <Badge variant={variant}>{label}</Badge>;
}

const INVOICE_STATUS: Record<
  InvoiceStatus,
  { label: string; variant: StatusVariant }
> = {
  paid: { label: 'Paid', variant: 'success' },
  open: { label: 'Open', variant: 'info' },
  failed: { label: 'Failed', variant: 'destructive' },
  refunded: { label: 'Refunded', variant: 'purple' },
  void: { label: 'Void', variant: 'muted' },
  // ACH bank debit started, settling (3-5 business days).
  pending_ach: { label: 'ACH processing', variant: 'warning' },
};

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const { label, variant } = INVOICE_STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}

const WEBHOOK_STATUS: Record<
  WebhookDeliveryStatus,
  { label: string; variant: StatusVariant }
> = {
  delivered: { label: 'Delivered', variant: 'success' },
  retrying: { label: 'Retrying', variant: 'warning' },
  failed: { label: 'Failed', variant: 'destructive' },
};

export function WebhookStatusBadge({ status }: { status: WebhookDeliveryStatus }) {
  const { label, variant } = WEBHOOK_STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}

const ONBOARDING_STATUS: Record<
  OnboardingStatus,
  { label: string; variant: StatusVariant }
> = {
  DRAFT: { label: 'Draft', variant: 'muted' },
  PENDING_PAYMENT: { label: 'Pending payment', variant: 'warning' },
  PENDING_FORMS: { label: 'Pending forms', variant: 'warning' },
  PENDING_ACTIVATION: { label: 'Pending activation', variant: 'warning' },
  ACTIVE: { label: 'Active', variant: 'success' },
};

const FORM_STATUS: Record<
  'FORM_NOT_FOUND' | 'FORM_PENDING' | 'FORM_SUBMISSION_FAILED' | 'ACTIVATION_PENDING',
  { label: string; variant: StatusVariant }
> = {
  FORM_NOT_FOUND: { label: 'Form Not Found', variant: 'muted' },
  FORM_PENDING: { label: 'Form Pending', variant: 'warning' },
  // The form WAS submitted — what failed is the activation that follows it.
  FORM_SUBMISSION_FAILED: { label: 'Activation Failed', variant: 'destructive' },
  // Paid by a bank account entered by hand: waiting for the client to
  // confirm Stripe's micro-deposits — becomes Active, or Activation Failed.
  ACTIVATION_PENDING: { label: 'Activation Pending', variant: 'warning' },
};

/**
 * `formStatus` (OnboardingRequestListDto.formStatus, derived server-side —
 * see that field's own doc comment, backend) is only ever non-null on a
 * PENDING_FORMS/PENDING_ACTIVATION row, so this only ever changes those two
 * statuses' own rendering, every other status is unaffected. Replaces the
 * plain "Pending forms"/"Pending activation" label with the finer-grained
 * reason staff actually need: 'FORM_NOT_FOUND' (no published template for
 * this product — nothing to click, a Form Builder config gap),
 * 'FORM_PENDING' (template exists, client hasn't filled it — pair with the
 * existing "Resend Form Email" action), or 'FORM_SUBMISSION_FAILED' (form
 * WAS filled, the downstream auto-activation step afterward threw — same
 * `destructive`-vs-`warning` split StagingRequestBadge below already
 * establishes for "already tried, didn't work" vs. "needs a first look";
 * the hover tooltip surfaces `errorDetail`, OnboardingRequest.lastActivation
 * Error, and pairs with the existing "Retry Activation" action — nothing
 * wrong with what the client submitted, the backend step just failed).
 */
export function OnboardingStatusBadge({
  status,
  formStatus,
  errorDetail,
}: {
  status: OnboardingStatus;
  formStatus?: 'FORM_NOT_FOUND' | 'FORM_PENDING' | 'FORM_SUBMISSION_FAILED' | 'ACTIVATION_PENDING' | null;
  errorDetail?: string | null;
}) {
  const { label, variant } = formStatus ? FORM_STATUS[formStatus] : ONBOARDING_STATUS[status];
  if (formStatus === 'FORM_SUBMISSION_FAILED' && errorDetail) {
    return (
      <TooltipProvider delayDuration={300}>
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="inline-flex cursor-default items-center gap-1">
              <Badge variant="destructive">{label}</Badge>
              <AlertTriangle className="h-3.5 w-3.5 text-destructive" aria-hidden />
              <span className="sr-only">Auto-activation failed</span>
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs whitespace-normal">{errorDetail}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }
  if (formStatus === 'ACTIVATION_PENDING') {
    return (
      <TooltipProvider delayDuration={300}>
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="inline-flex cursor-default">
              <Badge variant={variant}>{label}</Badge>
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs whitespace-normal">
            Waiting for bank account verification. Stripe sends two small deposits (1–2 business
            days); once the client confirms them, this activates automatically.
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }
  return <Badge variant={variant}>{label}</Badge>;
}

/** Orthogonal to OnboardingStatusBadge above (a wizard-step-progress axis)
 * — flags a request external-admin onboarding deferred because the mapped
 * client already had an active Main package. Both badges render together
 * on a flagged row; see OnboardingRequestsListPage.tsx. */
export function SubscriptionConflictBadge() {
  return <Badge variant="destructive">Needs Attention</Badge>;
}

/** A second, distinct deferred-row type (onboarding-staging-review.spec.md)
 * — the submitted primary-contact email already belonged to a Client under
 * a DIFFERENT Company. `PENDING` (not yet reviewed) reads differently from
 * `ERROR` (a resolve attempt itself failed — see errorNotes), so staff can
 * tell "needs a first look" from "already tried, didn't work" at a glance. */
export function StagingRequestBadge({ status }: { status: 'PENDING' | 'ERROR' }) {
  return status === 'ERROR' ? (
    <Badge variant="destructive">Retry Failed</Badge>
  ) : (
    <Badge variant="warning">Needs Mapping</Badge>
  );
}

// One palette for every "Source" column (onboarding requests, clients,
// client users). ATS Funnl is purple app-wide (SourceBadge), so Internal
// is the neutral one.
const RECORD_SOURCE: Record<RecordSource, { label: string; variant: StatusVariant }> = {
  INTERNAL: { label: 'Internal', variant: 'secondary' },
  EXTERNAL: { label: 'Self-Registered', variant: 'info' },
  REMOTE_ONBOARDING: { label: 'Remote Onboarding', variant: 'warning' },
  ATS_FUNNL: { label: 'ATS Funnl', variant: 'purple' },
  ATS_MIGRATION: { label: 'ATS Migration', variant: 'muted' },
};

export function RegistrationSourceBadge({ source }: { source: RegistrationSource }) {
  return <RecordSourceBadge source={source} />;
}

/** Where a client / client user came from; nothing when unknown. */
export function RecordSourceBadge({ source }: { source: RecordSource | null | undefined }) {
  if (!source) return null;
  const { label, variant } = RECORD_SOURCE[source];
  return <Badge variant={variant}>{label}</Badge>;
}

// "Invited" reads as another flavour of pending (waiting on the user, not on
// BM) so it shares the app-wide pending→warning colour; "expired" matches
// SUBSCRIPTION_STATUS's expired→muted rather than reading as an active error.
// "active"/"inactive" use the app-wide green/red pair — same rule as
// COMPANY_STATUS below — since those two are the ones read as a direct
// on/off toggle, unlike "invited"/"expired" which are lifecycle states.
const CLIENT_USER_STATUS: Record<
  ClientUserStatus,
  { label: string; variant: StatusVariant }
> = {
  active: { label: 'Active', variant: 'success' },
  invited: { label: 'Invited', variant: 'warning' },
  inactive: { label: 'Inactive', variant: 'destructive' },
  expired: { label: 'Expired', variant: 'muted' },
};

export function ClientUserStatusBadge({ status }: { status: ClientUserStatus }) {
  const { label, variant } = CLIENT_USER_STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}

const STAFF_STATUS: Record<StaffStatus, { label: string; variant: StatusVariant }> = {
  active: { label: 'Active', variant: 'success' },
  suspended: { label: 'Suspended', variant: 'destructive' },
};

export function StaffStatusBadge({ status }: { status: StaffStatus }) {
  const { label, variant } = STAFF_STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}

// "archived" reads the same everywhere it appears (form templates, packages):
// retired/no-longer-active, same bucket as cancelled/expired/void/draft —
// muted, not the success or destructive extremes it had drifted to per-page.
const PACKAGE_STATUS: Record<PackageStatus, { label: string; variant: StatusVariant }> = {
  active: { label: 'Active', variant: 'success' },
  inactive: { label: 'Inactive', variant: 'muted' },
  archived: { label: 'Archived', variant: 'muted' },
};

export function PackageStatusBadge({ status }: { status: PackageStatus }) {
  const { label, variant } = PACKAGE_STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}

const COMPANY_STATUS: Record<CompanyStatus, { label: string; variant: StatusVariant }> = {
  active: { label: 'Active', variant: 'success' },
  inactive: { label: 'Inactive', variant: 'destructive' },
};

/**
 * A client in the Clients / Company directory: a client whose onboarding
 * isn't finished shows where it stands (e.g. "Pending activation");
 * otherwise Active / Inactive. The client page shows the same.
 */
export function DirectoryClientStatusBadge({
  status,
  onboardingStatus,
}: {
  status: CompanyStatus;
  onboardingStatus: OnboardingStatus | null;
}) {
  // Still onboarding: its stage — a self-registered client is switched off
  // until it pays, so "off" there isn't "deactivated". Onboarding done (or
  // none): Active / Inactive by the client's own switch.
  if (onboardingStatus && onboardingStatus !== 'ACTIVE') {
    return <OnboardingStatusBadge status={onboardingStatus} />;
  }
  return <CompanyStatusBadge status={status} />;
}

export function CompanyStatusBadge({ status }: { status: CompanyStatus }) {
  const { label, variant } = COMPANY_STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}

// Exported (not just wrapped in a component) because FormEditor.tsx needs the
// variant alone to build a composite badge — "published · v1.2" — that a
// plain <FormTemplateStatusBadge> can't express.
export const FORM_TEMPLATE_STATUS: Record<
  FormTemplateStatus,
  { label: string; variant: StatusVariant }
> = {
  published: { label: 'Published', variant: 'info' },
  draft: { label: 'Draft', variant: 'muted' },
  archived: { label: 'Archived', variant: 'muted' },
};

export function FormTemplateStatusBadge({ status }: { status: FormTemplateStatus }) {
  const { label, variant } = FORM_TEMPLATE_STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}
