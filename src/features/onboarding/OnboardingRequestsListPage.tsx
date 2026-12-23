import { ClipboardCheck, EllipsisVertical } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { DateTimeStack } from '@/components/DateTimeStack';
import { AppAlert } from '@/components/AppAlert';
import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { FilterBar } from '@/components/FilterBar';
import { ListCardHeader } from '@/components/ListCardHeader';
import { optionChip, textChip, type AppliedFilter } from '@/lib/appliedFilters';
import { OptionsFilterSelect } from '@/components/OptionsFilterSelect';
import { type ListSort, NAMED_LIST_SORTS, SortSelect } from '@/components/SortSelect';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import {
  OnboardingStatusBadge,
  RecordSourceBadge,
  RegistrationSourceBadge,
  StagingRequestBadge,
  SubscriptionConflictBadge,
} from '@/components/StatusBadge';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import {
  useGetOnboardingFilterOptionsQuery,
  useGetOnboardingRequestsListQuery,
  type OnboardingSource,
  useResendOnboardingResumeLinkMutation,
  useSendFirstPaymentLinkMutation,
} from '@/features/clients/api';
import {
  useActivateOnboardingCustomerMutation,
  useGetOnboardingDraftsQuery,
  useGetStagingRequestsQuery,
} from '@/features/onboarding/api';
import { WIZARD_STEPS } from '@/features/onboarding/types';
import { clearStoredWizardDraft, readStoredWizardDraft, type StoredWizardDraft } from '@/features/onboarding/wizardDraftStorage';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { wasUpdated } from '@/lib/auditStamp';
import { formatCurrency, formatRelative } from '@/lib/format';
import type { OnboardingStatus, RegistrationSource } from '@/types/domain';

const WIZARD_STEP_LABEL: Record<string, string> = Object.fromEntries(
  WIZARD_STEPS.map((s) => [s.key, s.label]),
);

/**
 * One row on this list — either a real, committed `Client`/`OnboardingRequest`
 * or an in-progress `onboarding_drafts` row (2026-09-09: drafts were
 * previously invisible here entirely, a deliberate deferral documented in
 * this feature's spec — see the dated addenda). Deliberately NOT the full
 * `Client` type: that type carries many fields (`industry`, `mrr`,
 * `usagePct`, `nextBillingDate`, ...) that have no meaning for a draft, and
 * fabricating placeholder values for them just to satisfy the type would be
 * dishonest. This row type covers only what the table actually renders.
 */
interface OnboardingListRow {
  id: string;
  name: string;
  contactName?: string;
  contactEmail?: string;
  /** Real display names, resolved server-side. Empty for a draft (no real
   * product enrichment attempted — see the spec addendum this component's
   * own doc comment references). */
  productNames: string[];
  paid: boolean;
  amount: number | null;
  onboardingStatus?: OnboardingStatus;
  registrationSource: RegistrationSource;
  /** A migrated client's request (ATS migration) — badged as such. */
  atsMigrated?: boolean;
  createdByName: string | null;
  createdAt: string;
  /** Full timestamp — rows are ordered by it, most recently changed first. */
  updatedAt: string;
  isDraft: boolean;
  draftId?: string;
  /** Set by external-admin onboarding when the mapped client already had
   * an active Main package — see SubscriptionConflictBadge's own doc
   * comment. Orthogonal to onboardingStatus. */
  pendingSubscriptionConflict: boolean;
  conflictReason: string | null;
  /** Set when submitForms()'s auto-activation call threw, leaving this row
   * stuck at PENDING_ACTIVATION — see OnboardingStatusBadge's own doc
   * comment for how it's rendered. Null on a row simply awaiting a normal
   * manual Activate click. */
  lastActivationError: string | null;
  /** Derived server-side — see OnboardingStatusBadge's own doc comment for
   * how it's rendered and Client.formStatus (types/domain.ts) for the full
   * priority-order reasoning. Null outside PENDING_FORMS/PENDING_ACTIVATION. */
  formStatus: 'FORM_NOT_FOUND' | 'FORM_PENDING' | 'FORM_SUBMISSION_FAILED' | 'ACTIVATION_PENDING' | null;
  /** Derived server-side — the first payment failed, or it's an unpaid
   * Payment Link: "Send payment link" collects it again. */
  canSendPaymentLink: boolean;
  /** Derived server-side — submitted, then failed; shown as Failed, not Paid. */
  paymentFailed: boolean;
  /** True for a row sourced from GET onboarding/staging-requests (a
   * company/client-mismatch deferral, onboarding-staging-review.spec.md) —
   * a THIRD row source alongside real requests and drafts above. No real
   * Client/OnboardingRequest exists yet for one of these, so most of this
   * row's other fields are placeholders; `stagingRequestId` is what the
   * "Retry Onboarding" action actually needs. */
  isStaging: boolean;
  stagingRequestId?: string;
  stagingStatus?: 'PENDING' | 'ERROR';
}

/**
 * Every onboarding request, at every stage — from a saved-but-uncommitted
 * Step 1-4 draft (2026-09-09), through the moment a real record first exists
 * (Payment Link/Manual Invoice at Payment time, or Card/ACH's Step 5
 * commit), through ACTIVE. This is the landing page for the "Onboarding
 * Request" nav item; the wizard itself (`OnboardingWizardPage.tsx`, `/onboarding`)
 * is reached from here via the "New Onboarding Request" button, not directly.
 */
export default function OnboardingRequestsListPage() {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<OnboardingStatus | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<OnboardingSource | 'all'>('all');
  const { data: filterOptions } = useGetOnboardingFilterOptionsQuery();
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ListSort>('updated');
  // Only a non-default sort goes to the API — the default is the list's own order.
  const sortParam = sort === 'updated' ? undefined : sort;
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const { data, isLoading, isError, refetch } = useGetOnboardingRequestsListQuery({
    search,
    status: statusFilter,
    source: sourceFilter === 'all' ? undefined : sourceFilter,
    sort: sortParam,
    page,
    pageSize,
  });
  const {
    data: drafts,
    isLoading: draftsLoading,
    isError: draftsError,
    refetch: refetchDrafts,
  } = useGetOnboardingDraftsQuery();
  // Only PENDING/ERROR rows belong on this "needs attention" list — a
  // PROCESSED staging row has already become a real OnboardingRequest, so
  // it shows up through `data` above instead; fetching unfiltered and
  // relying on the badge to hide PROCESSED would still flash a redundant
  // second row for the same now-real request.
  const { data: stagingData, refetch: refetchStaging } = useGetStagingRequestsQuery();

  // Recovery action for a request stuck PENDING_ACTIVATION after a client
  // was already charged but the wizard's own activation step failed (e.g.
  // no saved payment method yet) — see OnboardingWizardPage.handleActivate's
  // own doc comment. POST /onboarding/:id/activate re-checks its own
  // preconditions fresh every call and is safe to retry; a successful retry
  // invalidates the 'Client' list tag this page's own query provides,
  // refetching the row to ACTIVE in place automatically.
  const [activateCustomer, { isLoading: isRetryingActivation }] =
    useActivateOnboardingCustomerMutation();

  const handleRetryActivation = async (id: string, name: string) => {
    try {
      await activateCustomer({ customerId: id }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `${name} activated.` }));
    } catch (err) {
      const parsed = parseApiError(err, 'Could not activate. The issue may still need fixing (e.g. a saved payment method).');
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
    }
  };

  // A PENDING_FORMS row (self-registered — the dynamic product form is the
  // only thing left) had no staff-facing action at all, even though the
  // form itself is just the client's own resume link, already-built by the
  // backend (OnboardingRequestService.resendClientResumeLink). Staff can
  // open that same link and fill it in on the client's behalf (e.g. a phone
  // call where the client reads answers aloud), rather than having no way
  // to move the row forward from this list. Mirrors handleRetryActivation's
  // own shape; the dialog below shows the returned URL so staff can click
  // through immediately instead of only relying on the re-sent email.
  // 2026-10-26, explicit user decision — no link dialog on success; the
  // email send itself (confirmed via `sentTo`) is the whole action, toast
  // is enough feedback.
  const [resendResumeLink, { isLoading: isFetchingResumeLink }] =
    useResendOnboardingResumeLinkMutation();

  // `linkLabel` — the same resume link serves both "Resend Form" (forms
  // left) and "Continue" (a self-registered Draft / Pending Payment row:
  // the link reopens at Package or Payment, wherever the client left off).
  const handleFillFormClick = async (id: string, name: string, linkLabel = 'Form link') => {
    try {
      const { sentTo } = await resendResumeLink(id).unwrap();
      dispatch(
        toastPushed(
          sentTo
            ? { variant: 'success', message: `${linkLabel} emailed to ${sentTo}.` }
            : { variant: 'warning', message: `${name} has no email on file.` },
        ),
      );
    } catch (err) {
      const parsed = parseApiError(err, `Could not send the ${linkLabel.toLowerCase()}.`);
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
    }
  };

  // A failed first payment (returned bank debit, unverified micro-deposits)
  // or an unpaid Payment Link: the client gets the invoice to pay; once paid
  // the Stripe webhook activates the request as usual.
  const [sendFirstPaymentLink, { isLoading: isSendingPaymentLink }] =
    useSendFirstPaymentLinkMutation();

  const handleSendPaymentLink = async (id: string, name: string) => {
    try {
      const { sentTo } = await sendFirstPaymentLink(id).unwrap();
      dispatch(
        toastPushed(
          sentTo
            ? { variant: 'success', message: `Payment link emailed to ${sentTo}.` }
            : { variant: 'success', message: `Payment link sent for ${name}.` },
        ),
      );
    } catch (err) {
      const parsed = parseApiError(err, 'Could not send the payment link.');
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
    }
  };

  // A leftover same-browser wizard session (page reloaded, tab navigated
  // away from, or crashed mid-fill) with no real backend row behind it yet —
  // surfaced here as something to explicitly continue, rather than silently
  // reopened by visiting /onboarding directly, which was confusing (staff
  // expected a blank wizard and got someone else's half-finished one
  // instead). Read once on mount; sessionStorage is per-tab, so this only
  // ever reflects this tab's own history.
  const [localSession, setLocalSession] = useState<StoredWizardDraft | null>(() => readStoredWizardDraft());

  const handleDiscardLocalSession = () => {
    clearStoredWizardDraft();
    setLocalSession(null);
  };

  // "New Onboarding Request" would otherwise silently abandon an unsaved
  // local session the moment the fresh wizard's own autosave overwrites it —
  // interrupt with a choice instead of losing it without asking.
  const [confirmNewOnboardingOpen, setConfirmNewOnboardingOpen] = useState(false);

  const handleNewOnboardingClick = () => {
    if (localSession) {
      setConfirmNewOnboardingOpen(true);
    } else {
      navigate('/onboarding');
    }
  };

  const handleContinueExistingSession = () => {
    setConfirmNewOnboardingOpen(false);
    navigate('/onboarding?resumeLocal=1');
  };

  const handleStartNewDiscardingSession = () => {
    clearStoredWizardDraft();
    setLocalSession(null);
    setConfirmNewOnboardingOpen(false);
    navigate('/onboarding');
  };

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  // Funnel (client visibility portal) is always bundled — never separately
  // purchasable (BRD-006) — reflected here rather than as a real productId.
  // "Complete Suite" already covers everything, so it's shown on its own.
  // `names` are resolved server-side now (2026-09-30) — real Product.name
  // values, not a guess back from a bare numeric id via a static frontend map.
  const formatProducts = (names: string[]): React.ReactNode => {
    if (names.length === 0) return <EmptyValue />;
    if (names.length === 1 && names[0] === 'Complete Suite') {
      return 'Complete Suite';
    }
    return `${names.join(', ')} + Funnel`;
  };

  // Real committed rows come pre-filtered from the server (search/status are
  // sent as query params to onboarding-requests) — only the still-unpaginated
  // drafts side needs its own client-side search/status filtering here.
  const { rows, extraCount } = useMemo(() => {
    const realRows: OnboardingListRow[] = (data?.rows ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      contactName: c.contactName,
      contactEmail: c.contactEmail,
      productNames: c.productNames ?? [],
      paid: c.paid ?? false,
      amount: c.amount ?? null,
      onboardingStatus: c.onboardingStatus,
      registrationSource: c.registrationSource,
      atsMigrated: c.atsMigrated ?? false,
      createdByName: c.createdByName,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt ?? c.createdAt,
      isDraft: false,
      pendingSubscriptionConflict: c.pendingSubscriptionConflict ?? false,
      conflictReason: c.conflictReason ?? null,
      lastActivationError: c.lastActivationError ?? null,
      formStatus: c.formStatus ?? null,
      canSendPaymentLink: c.canSendPaymentLink ?? false,
      paymentFailed: c.paymentFailed ?? false,
      isStaging: false,
    }));

    // No real Client/Company row exists yet for a draft — Product
    // Selected/Payment are honestly left blank (see the spec addendum for
    // why product enrichment from the draft payload was deliberately not
    // attempted) rather than guessed at. A draft's only status is 'DRAFT'
    // and its only searchable field is its name (no contact captured yet),
    // so filtering it out entirely when the current status/search filter
    // can't match a draft avoids drafts leaking into an unrelated filtered view.
    const matchesDraftFilters =
      (statusFilter === 'all' || statusFilter === 'DRAFT') &&
      (sourceFilter === 'all' || sourceFilter === 'INTERNAL');
    const q = search.trim().toLowerCase();
    const draftRows: OnboardingListRow[] = matchesDraftFilters
      ? (drafts ?? [])
          .filter((d) => !q || d.name.toLowerCase().includes(q))
          .map((d) => ({
            id: d.id,
            name: d.name,
            productNames: [],
            paid: false,
            amount: null,
            onboardingStatus: 'DRAFT' as const,
            registrationSource: 'INTERNAL' as const,
            createdByName: d.createdByName,
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
            isDraft: true,
            draftId: d.id,
            pendingSubscriptionConflict: false,
            conflictReason: null,
            lastActivationError: null,
            formStatus: null,
            canSendPaymentLink: false,
            paymentFailed: false,
            isStaging: false,
          }))
      : [];

    // Staging rows (onboarding-staging-review.spec.md) have no real Status/
    // Source/Product/Payment to show — same "DRAFT has nothing to search
    // against, filter it out of an unrelated view" reasoning as draftRows
    // above, but even more placeholder-y, so shown regardless of
    // statusFilter (they're not an OnboardingStatus value at all) and only
    // hidden by an active text search that doesn't match.
    const stagingRows: OnboardingListRow[] = (stagingData?.rows ?? [])
      .filter((r) => r.status !== 'PROCESSED')
      .filter((r) => sourceFilter === 'all' || r.registrationSource === sourceFilter)
      // The company only, like the server-side search.
      .filter((r) => !q || r.attemptedCompanyName.toLowerCase().includes(q))
      .map((r) => ({
        id: r.id,
        name: r.attemptedCompanyName || r.clientName,
        contactName: r.clientName,
        contactEmail: r.clientEmail,
        productNames: [],
        // Staged only after the client's payment went through.
        paid: true,
        amount: r.amountPaid,
        registrationSource: r.registrationSource,
        createdByName: null,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        isDraft: false,
        pendingSubscriptionConflict: false,
        conflictReason: null,
        lastActivationError: null,
        formStatus: null,
        canSendPaymentLink: false,
        paymentFailed: false,
        isStaging: true,
        stagingRequestId: r.id,
        stagingStatus: r.status === 'ERROR' ? 'ERROR' : 'PENDING',
      }));

    // Drafts and staging rows aren't paginated server-side, so they're merged
    // into page 1 only — appending them to every page repeated them on each
    // one. The merged list is ordered by the same "Sort by" the server used
    // for its own rows (default: most recently changed first).
    const extraRows = [...draftRows, ...stagingRows];
    return {
      rows: (page === 1 ? [...realRows, ...extraRows] : realRows).sort(compareOnboardingRows(sort)),
      extraCount: extraRows.length,
    };
  }, [data, drafts, stagingData, statusFilter, sourceFilter, search, sort, page]);
  const total = (data?.total ?? 0) + extraCount;

  const tableHeader = (
    <TableRow>
      <TableHead className="w-[11%]">Company</TableHead>
      <TableHead className="w-[17%]">Product selected</TableHead>
      <TableHead className="w-[10%]">Payment</TableHead>
      <TableHead className="w-[11%]">Status</TableHead>
      <TableHead className="w-[13%]">Source</TableHead>
      <TableHead className="w-[10%]">Created by</TableHead>
      <TableHead className="w-[9%]">Created on</TableHead>
      <TableHead className="w-[9%]">Updated on</TableHead>
      <TableHead className="w-[10%] text-right">Action</TableHead>
    </TableRow>
  );

  const appliedFilters: AppliedFilter[] = [
    ...textChip('search', 'Search', search, () => resetToFirstPage(setSearch)('')),
    ...optionChip('status', 'Status', statusFilter, filterOptions?.statuses, () =>
      resetToFirstPage(setStatusFilter)('all'),
    ),
    ...optionChip('source', 'Source', sourceFilter, filterOptions?.sources, () =>
      resetToFirstPage(setSourceFilter)('all'),
    ),
  ];
  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setSourceFilter('all');
    setPage(1);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Onboarding Requests"
        description="Every client onboarding request and where it stands, from first payment or commit through activation."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Onboarding Requests' },
        ]}
        actions={
          <Button onClick={handleNewOnboardingClick}>
            <ClipboardCheck className="h-4 w-4" />
            New Onboarding Request
          </Button>
        }
      />

      {localSession && (
        <AppAlert
          variant="info"
          title="Unsaved onboarding session in this browser"
          description={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                {localSession.draft.company?.name ?? 'New onboarding'} — left off at{' '}
                {WIZARD_STEP_LABEL[localSession.currentStep] ?? localSession.currentStep},{' '}
                {formatRelative(localSession.savedAt)}.
              </span>
              <div className="flex shrink-0 gap-2">
                <Button asChild size="sm">
                  <Link to="/onboarding?resumeLocal=1">Continue</Link>
                </Button>
                <Button size="sm" variant="outline" onClick={handleDiscardLocalSession}>
                  Discard
                </Button>
              </div>
            </div>
          }
          className="mb-4"
        />
      )}

      <Card className="mb-4 shrink-0">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search by company',
              width: 'w-[280px]',
            }}
            filters={
              <>
                <OptionsFilterSelect
                  value={statusFilter}
                  onChange={resetToFirstPage(setStatusFilter)}
                  options={filterOptions?.statuses}
                  allLabel="All Status"
                  ariaLabel="Status"
                  className="w-[180px]"
                />
                <OptionsFilterSelect
                  value={sourceFilter}
                  onChange={resetToFirstPage(setSourceFilter)}
                  options={filterOptions?.sources}
                  allLabel="All Sources"
                  ariaLabel="Source"
                  className="w-[180px]"
                />
              </>
            }
            applied={appliedFilters}
            onReset={resetFilters}
          />
        </CardContent>
      </Card>

      <Card className="flex min-h-[420px] flex-1 flex-col">
        <ListCardHeader
          title="Onboarding requests"
          count={isLoading ? undefined : total}
          noun="request"
          sort={
            <SortSelect
              value={sort}
              onChange={resetToFirstPage(setSort)}
              options={NAMED_LIST_SORTS}
              labels={{ name_asc: 'Company A–Z', name_desc: 'Company Z–A' }}
            />
          }
        />
        <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
          <DataTable
            className="table-fixed"
            minWidthPx={1080}
            header={tableHeader}
            isLoading={isLoading || draftsLoading}
            isError={isError || draftsError}
            errorState={
              <TableError
                entity="onboarding requests"
                onRetry={() => {
                  refetch();
                  refetchDrafts();
                  refetchStaging();
                }}
              />
            }
            isEmpty={rows.length === 0}
            emptyState={<TableEmpty entity="onboarding requests" filtered={search.length > 0 || statusFilter !== 'all'} onRetry={refetch} />}
          >
            {rows.map((r) => {
              // "Continue" (the internal staff wizard's resume link) is for a
              // DRAFT row only (a local blob draft via `?draftId=`) — 2026-10-16
              // explicit user direction, reversing the earlier broader
              // "anything not yet ACTIVE" rule: a real, already-committed
              // request (PENDING_PAYMENT/PENDING_FORMS/PENDING_ACTIVATION)
              // must never route through `/onboarding?resume=`, since that
              // reopens the internal wizard on a self-registered/remote
              // request that has its own client-facing resume-link email and
              // (once past Forms) its own Retry Activation action instead —
              // showing both "Continue" and "Retry Activation" side by side
              // on a PENDING_ACTIVATION row (the bug this fixes) implied
              // "Continue" was a valid next step when nothing is actually
              // left for the client to do.
              // A row with a deferred Main-package conflict (NEEDS ATTENTION)
              // must be resolved via "Retry Onboarding" first — resuming the
              // normal wizard on it doesn't make sense until that's settled,
              // so continueHref is suppressed for it entirely rather than
              // showing both actions side by side (2026-10-13 bug fix) —
              // still relevant for a draft that somehow carries the flag.
              // 2026-12-22: a real request still in DRAFT that staff started
              // in the wizard (an existing client picked at the Company step,
              // then left) reopens through `?resume=` at the Package step —
              // nothing is committed for it yet, so the rule above doesn't apply.
              const continueHref = r.pendingSubscriptionConflict
                ? null
                : r.isDraft
                  ? `/onboarding?draftId=${r.draftId}`
                  : r.onboardingStatus === 'DRAFT' &&
                      r.registrationSource === 'INTERNAL' &&
                      !r.isStaging &&
                      !r.atsMigrated
                    ? `/onboarding?resume=${r.id}`
                    : null;
              // Paid, forms still pending — any source (internal, external
              // link, remote onboarding), whether or not a form was found.
              const canResendForm =
                r.onboardingStatus === 'PENDING_FORMS' &&
                !r.isDraft &&
                !r.isStaging &&
                !r.pendingSubscriptionConflict;
              // Self-registered and stopped before paying — the client's own
              // resume link picks up at Package (no package yet) or Payment.
              const canSendContinueLink =
                r.registrationSource === 'EXTERNAL' &&
                (r.onboardingStatus === 'DRAFT' || r.onboardingStatus === 'PENDING_PAYMENT') &&
                !r.isDraft &&
                !r.isStaging &&
                !r.pendingSubscriptionConflict;

              return (
                <TableRow key={r.id}>
                  <TableCell className="font-medium text-foreground">{r.name}</TableCell>
                  <TableCell>{formatProducts(r.productNames)}</TableCell>
                  <TableCell>
                    {r.paymentFailed ? (
                      <Badge variant="destructive">Failed</Badge>
                    ) : r.paid ? (
                      <Badge variant="success">
                        Paid{r.amount !== null ? ` ${formatCurrency(r.amount)}` : ''}
                      </Badge>
                    ) : r.isDraft ? (
                      <EmptyValue />
                    ) : (
                      <Badge variant="warning">Pending</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {/* A pending subscription conflict (2026-10-16) takes full
                          priority over the row's own onboardingStatus — resolving
                          it via "Retry Onboarding" is the only meaningful next
                          step, so showing "Pending Activation" (or any other
                          status) alongside "Needs Attention" implied Retry
                          Activation was also a valid action, which it isn't until
                          the conflict is resolved. */}
                      {r.pendingSubscriptionConflict ? (
                        <SubscriptionConflictBadge />
                      ) : r.isStaging ? (
                        <StagingRequestBadge status={r.stagingStatus ?? 'PENDING'} />
                      ) : r.onboardingStatus ? (
                        <OnboardingStatusBadge
                          status={r.onboardingStatus}
                          formStatus={r.formStatus}
                          errorDetail={r.lastActivationError}
                        />
                      ) : (
                        <EmptyValue />
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {r.atsMigrated ? (
                      <RecordSourceBadge source="ATS_MIGRATION" />
                    ) : (
                      <RegistrationSourceBadge source={r.registrationSource} />
                    )}
                  </TableCell>
                  <TableCell>{r.createdByName ?? <EmptyValue />}</TableCell>
                  <TableCell className="text-sm text-muted-foreground"><DateTimeStack value={r.createdAt} /></TableCell>
                  {/* Blank until the request is changed after it was created. */}
                  <TableCell className="text-sm text-muted-foreground">
                    {wasUpdated(r.createdAt, r.updatedAt) ? <DateTimeStack value={r.updatedAt} /> : null}
                  </TableCell>
                  <TableCell className="text-right">
                    {r.onboardingStatus !== 'PENDING_ACTIVATION' &&
                    !r.canSendPaymentLink &&
                    !canResendForm &&
                    !canSendContinueLink &&
                    !r.pendingSubscriptionConflict &&
                    !(r.isStaging && r.stagingRequestId) &&
                    !continueHref ? (
                      <div className="flex justify-end">
                        <EmptyValue />
                      </div>
                    ) : (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`${r.name} actions`}>
                            <EllipsisVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {/* A failed first payment can't be activated — collect
                              it again (Send Payment Link) instead; Retry
                              Activation is for a paid request whose activation failed. */}
                          {r.onboardingStatus === 'PENDING_ACTIVATION' &&
                          !r.pendingSubscriptionConflict &&
                          !r.paymentFailed ? (
                            <DropdownMenuItem
                              disabled={isRetryingActivation}
                              onClick={() => handleRetryActivation(r.id, r.name)}
                            >
                              Retry Activation
                            </DropdownMenuItem>
                          ) : null}
                          {r.canSendPaymentLink ? (
                            <DropdownMenuItem
                              disabled={isSendingPaymentLink}
                              onClick={() => handleSendPaymentLink(r.id, r.name)}
                            >
                              Send Payment Link
                            </DropdownMenuItem>
                          ) : null}
                          {canResendForm ? (
                            <DropdownMenuItem
                              disabled={isFetchingResumeLink}
                              onClick={() => handleFillFormClick(r.id, r.name)}
                            >
                              Resend Form
                            </DropdownMenuItem>
                          ) : null}
                          {canSendContinueLink ? (
                            <DropdownMenuItem
                              disabled={isFetchingResumeLink}
                              onClick={() => handleFillFormClick(r.id, r.name, 'Continue link')}
                            >
                              Continue (email link)
                            </DropdownMenuItem>
                          ) : null}
                          {r.pendingSubscriptionConflict ? (
                            <DropdownMenuItem asChild>
                              <Link to={`/onboarding-requests/${r.id}/resolve-conflict`}>Retry Onboarding</Link>
                            </DropdownMenuItem>
                          ) : null}
                          {r.isStaging && r.stagingRequestId ? (
                            <DropdownMenuItem asChild>
                              <Link to={`/onboarding-requests/staging/${r.stagingRequestId}/retry`}>
                                Retry Onboarding
                              </Link>
                            </DropdownMenuItem>
                          ) : null}
                          {continueHref ? (
                            <DropdownMenuItem asChild>
                              <Link to={continueHref}>Continue</Link>
                            </DropdownMenuItem>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </DataTable>
        </CardContent>
        {!isLoading && !isError && data && data.rows.length > 0 ? (
          <PaginationFooter
            page={data.page}
            totalPages={data.totalPages}
            total={total}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={resetToFirstPage(setPageSize)}
          />
        ) : (
          <DisabledPaginationFooter pageSize={pageSize} />
        )}
      </Card>

      <Dialog open={confirmNewOnboardingOpen} onOpenChange={setConfirmNewOnboardingOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Continue your unsaved session?</DialogTitle>
            <DialogDescription>
              {localSession && (
                <>
                  {localSession.draft.company?.name ?? 'New onboarding'} — left off at{' '}
                  {WIZARD_STEP_LABEL[localSession.currentStep] ?? localSession.currentStep},{' '}
                  {formatRelative(localSession.savedAt)}. Starting a new request will discard
                  this unsaved progress.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={handleStartNewDiscardingSession}>
              No, start new
            </Button>
            <Button onClick={handleContinueExistingSession}>Yes, continue</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const time = (iso: string): number => new Date(iso).getTime();

/** The list's "Sort by", applied to the merged requests + drafts + staging rows. */
function compareOnboardingRows(
  sort: ListSort,
): (a: OnboardingListRow, b: OnboardingListRow) => number {
  switch (sort) {
    case 'newest':
      return (a, b) => time(b.createdAt) - time(a.createdAt);
    case 'oldest':
      return (a, b) => time(a.createdAt) - time(b.createdAt);
    case 'name_asc':
      return (a, b) => a.name.localeCompare(b.name);
    case 'name_desc':
      return (a, b) => b.name.localeCompare(a.name);
    default:
      return (a, b) => time(b.updatedAt) - time(a.updatedAt);
  }
}
