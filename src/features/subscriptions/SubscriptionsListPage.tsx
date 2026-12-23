import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { ListCardHeader } from '@/components/ListCardHeader';
import { OptionsFilterSelect } from '@/components/OptionsFilterSelect';
import { optionChip, textChip, type AppliedFilter } from '@/lib/appliedFilters';
import { CHANGE_SOURCE_LABEL } from '@/lib/changeSource';
import { type ListSort, NAMED_LIST_SORTS, SortSelect } from '@/components/SortSelect';
import { SourceFilterSelect } from '@/components/SourceFilterSelect';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import { TableEmpty, TableError } from '@/components/TableStates';
import { StatCard } from '@/components/StatCard';
import { SubscriptionStatusBadge } from '@/components/StatusBadge';
import { SyncWithStripeButton } from '@/components/SyncWithStripeButton';
import { Badge } from '@/components/ui/badge';
import { EmptyValue } from '@/components/EmptyValue';
import { Card, CardContent } from '@/components/ui/card';
import {
  TableCell,
  TableHead,
  TableRow,
} from '@/components/ui/table';
import { CancelSubscriptionDialog } from '@/features/subscriptions/CancelSubscriptionDialog';
import { ChangeNextBillingDateDialog } from '@/features/subscriptions/ChangeNextBillingDateDialog';
import { ChangePlanDialog, type ChangePlanIntent } from '@/features/subscriptions/ChangePlanDialog';
import { LinkToStripeDialog } from '@/features/subscriptions/LinkToStripeDialog';
import { NextBillingCouponDialog } from '@/features/subscriptions/NextBillingCouponDialog';
import { PauseSubscriptionDialog } from '@/features/subscriptions/PauseSubscriptionDialog';
import { ResumeSubscriptionDialog } from '@/features/subscriptions/ResumeSubscriptionDialog';
import { SubscriptionActionsMenu } from '@/features/subscriptions/SubscriptionActionsMenu';
import { SubscriptionPrice } from '@/features/subscriptions/SubscriptionAmount';
import { SubscriptionSource } from '@/features/subscriptions/SubscriptionSource';
import { StripeModeBadge, StripeModeFilterSelect } from '@/features/subscriptions/StripeModeFilter';
import { stripeModeOptionLabel } from '@/features/subscriptions/stripeModeLabel';
import { useGetSubscriptionsQuery, useGetSubscriptionStatsQuery } from '@/features/subscriptions/api';
import { useGetPackageCategoriesDropdownQuery } from '@/features/packageCategories/api';
import { SUBSCRIPTION_SOURCES, type ChangeSource } from '@/lib/changeSource';
import { formatDate } from '@/lib/format';
import type { BillingCycle, StripeModeFilter, Subscription, SubscriptionStatus } from '@/types/domain';

const SUBSCRIPTION_STATUS_OPTIONS: { value: SubscriptionStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'payment_failed', label: 'Payment Failed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const CYCLE_OPTIONS: { value: BillingCycle; label: string }[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'annual', label: 'Annual' },
];

export default function SubscriptionsListPage() {
  // Polls while this page is open so a subscription paused/cancelled directly
  // in the Stripe dashboard (synced into our DB in real time by the webhook
  // processor, but with no push channel to the browser) shows up here without
  // requiring a manual action or a page reload. Stops automatically on unmount.
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ListSort>('newest');
  // Only a non-default sort goes to the API — the default is the list's own order.
  const sortParam = sort === 'newest' ? undefined : sort;
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<SubscriptionStatus | 'all'>('all');
  const [cycle, setCycle] = useState<BillingCycle | 'all'>('all');
  const [packageCategoryFilter, setPackageCategoryFilter] = useState<number | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<ChangeSource | 'all'>('all');
  // null = follow the mode of the Stripe key in use (the API's default), so
  // live and test / sandbox subscriptions never show mixed by default.
  const [stripeModeFilter, setStripeModeFilter] = useState<StripeModeFilter | null>(null);
  const stripeModeParam = stripeModeFilter !== null ? { stripeMode: stripeModeFilter } : {};

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const { data: packageCategories } = useGetPackageCategoriesDropdownQuery();

  const { data, isLoading, isError, refetch } = useGetSubscriptionsQuery(
    {
      search,
      status: statusFilter,
      cycle,
      packageCategoryId: packageCategoryFilter,
      source: sourceFilter,
      ...stripeModeParam,
      sort: sortParam,
      page,
      pageSize,
    },
    { pollingInterval: 20000 },
  );

  // Independent of statusFilter/page — the cards summarize the whole
  // searched/filtered set's status breakdown, not just what the table's
  // own status filter and pagination currently narrow it down to.
  const { data: stats } = useGetSubscriptionStatsQuery(
    {
      search,
      cycle,
      packageCategoryId: packageCategoryFilter,
      source: sourceFilter,
      ...stripeModeParam,
    },
    { pollingInterval: 20000 },
  );

  const [editTarget, setEditTarget] = useState<Subscription | null>(null);
  const [pauseTarget, setPauseTarget] = useState<Subscription | null>(null);
  const [resumeTarget, setResumeTarget] = useState<Subscription | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Subscription | null>(null);
  const [changePlanTarget, setChangePlanTarget] = useState<Subscription | null>(null);
  const [changePlanIntent, setChangePlanIntent] = useState<ChangePlanIntent>('upgrade');
  const [linkTarget, setLinkTarget] = useState<Subscription | null>(null);
  const [couponTarget, setCouponTarget] = useState<Subscription | null>(null);

  const rows = useMemo(() => data?.rows ?? [], [data]);

  const tableHeader = (
    <TableRow>
      <TableHead className="w-[7%]">Subscription</TableHead>
      <TableHead className="w-[7%]">Onboarding req.</TableHead>
      <TableHead className="w-[10%]">Client</TableHead>
      <TableHead className="w-[9%]">Plan</TableHead>
      <TableHead className="w-[11%]">Package category</TableHead>
      <TableHead className="w-[8%] text-right">Amount</TableHead>
      <TableHead className="w-[7%]">Cycle</TableHead>
      <TableHead className="w-[10%] text-center">Subscription Status</TableHead>
      <TableHead className="w-[10%] text-center">Source</TableHead>
      <TableHead className="w-[8%]">Current billing</TableHead>
      <TableHead className="w-[8%]">Next billing</TableHead>
      <TableHead className="w-[5%] text-right">Actions</TableHead>
    </TableRow>
  );


  const packageCategoryOptions = (packageCategories ?? []).map((category) => ({
    value: String(category.packageCategoryId),
    label: category.name,
  }));
  const activeStripeMode = stats?.activeStripeMode ?? 'live';
  const appliedFilters: AppliedFilter[] = [
    ...textChip('search', 'Search', search, () => resetToFirstPage(setSearch)('')),
    ...optionChip('status', 'Status', statusFilter, SUBSCRIPTION_STATUS_OPTIONS, () =>
      resetToFirstPage(setStatusFilter)('all'),
    ),
    ...optionChip('cycle', 'Cycle', cycle, CYCLE_OPTIONS, () => resetToFirstPage(setCycle)('all')),
    ...optionChip(
      'category',
      'Category',
      packageCategoryFilter === 'all' ? 'all' : String(packageCategoryFilter),
      packageCategoryOptions,
      () => resetToFirstPage(setPackageCategoryFilter)('all'),
    ),
    ...(sourceFilter !== 'all'
      ? [
          {
            key: 'source',
            label: 'Source',
            value: CHANGE_SOURCE_LABEL[sourceFilter],
            onClear: () => resetToFirstPage(setSourceFilter)('all'),
          },
        ]
      : []),
    // The Stripe mode filter follows the key in use until another is picked.
    ...(stripeModeFilter !== null && stripeModeFilter !== activeStripeMode
      ? [
          {
            key: 'stripe',
            label: 'Stripe mode',
            value: stripeModeOptionLabel(stripeModeFilter, activeStripeMode),
            onClear: () => resetToFirstPage<StripeModeFilter | null>(setStripeModeFilter)(null),
          },
        ]
      : []),
  ];
  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setCycle('all');
    setPackageCategoryFilter('all');
    setSourceFilter('all');
    setStripeModeFilter(null);
    setPage(1);
  };

  return (
    <>
      {/* Fills <main>'s real available height (AppShell.tsx) exactly, so the
          table card below gets whatever's actually left after the header/
          stat-cards/filter-bar — no guessed viewport-relative rem subtraction
          that can drift and trigger <main>'s own outer scroll on top of the
          table's internal one. */}
      <div className="flex h-full flex-col">
        <PageHeader
          title="Subscriptions"
          description="Recurring commercial commitments, lifecycle status, billing cycles and entitlements."
          breadcrumbs={[
            { label: 'Dashboard', href: '/' },
            { label: 'Subscriptions' },
          ]}
        />

        <div className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <StatCard label="Total in view" value={(stats?.total ?? 0).toString()} />
          <StatCard
            label="Active"
            value={(stats?.active ?? 0).toString()}
            changeLabel="Recurring"
            changeDirection="up"
          />
          <StatCard
            label="Pending"
            value={(stats?.pending ?? 0).toString()}
            changeLabel="Awaiting first charge"
            changeDirection="warning"
          />
          <StatCard
            label="Paused"
            value={(stats?.paused ?? 0).toString()}
            changeLabel="Services restricted"
            changeDirection="warning"
          />
          <StatCard
            label="Payment failed / suspended"
            value={(stats?.paymentFailedOrSuspended ?? 0).toString()}
            changeLabel="Finance follow-up"
            changeDirection="down"
          />
          <StatCard
            label="Cancelled"
            value={(stats?.cancelled ?? 0).toString()}
            changeLabel="Churned"
            changeDirection="down"
          />
        </div>

        {/* Filter card */}
        <Card className="mb-4 shrink-0">
          <CardContent className="p-4">
            <FilterBar
              search={{
                value: search,
                onChange: resetToFirstPage(setSearch),
                placeholder: 'Search by subscription, client or plan',
                width: 'w-[280px]',
              }}
              filters={
                <>
                  <OptionsFilterSelect
                    value={statusFilter}
                    onChange={resetToFirstPage(setStatusFilter)}
                    options={SUBSCRIPTION_STATUS_OPTIONS}
                    allLabel="All Status"
                    ariaLabel="Status"
                    className="w-[150px]"
                  />

                  <OptionsFilterSelect
                    value={cycle}
                    onChange={resetToFirstPage(setCycle)}
                    options={CYCLE_OPTIONS}
                    allLabel="All Cycles"
                    ariaLabel="Billing cycle"
                    className="w-[130px]"
                  />

                  <OptionsFilterSelect
                    value={packageCategoryFilter === 'all' ? 'all' : String(packageCategoryFilter)}
                    onChange={(v) => resetToFirstPage(setPackageCategoryFilter)(v === 'all' ? 'all' : Number(v))}
                    options={packageCategoryOptions}
                    allLabel="All Categories"
                    ariaLabel="Package category"
                    className="w-[170px]"
                  />

                  <SourceFilterSelect
                    value={sourceFilter}
                    onChange={resetToFirstPage(setSourceFilter)}
                    sources={SUBSCRIPTION_SOURCES}
                  />

                  <StripeModeFilterSelect
                    value={stripeModeFilter ?? stats?.activeStripeMode ?? 'live'}
                    active={stats?.activeStripeMode ?? 'live'}
                    onChange={resetToFirstPage<StripeModeFilter | null>(setStripeModeFilter)}
                  />
                </>
              }
              applied={appliedFilters}
              onReset={resetFilters}
            />
          </CardContent>
        </Card>

        {/* Table card — fills whatever's left of the flex column above */}
        <Card className="flex min-h-[420px] flex-1 flex-col">
          <ListCardHeader
            title="Subscriptions"
            count={data?.total}
            noun="subscription"
            actions={<SyncWithStripeButton target="subscriptions" />}
            sort={
              <SortSelect
                value={sort}
                onChange={resetToFirstPage(setSort)}
                options={NAMED_LIST_SORTS}
                labels={{ name_asc: 'Client A–Z', name_desc: 'Client Z–A' }}
              />
            }
          />
          <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
            <DataTable
              className="table-fixed"
              header={tableHeader}
              isLoading={isLoading}
              isError={isError}
              errorState={<TableError entity="subscriptions" onRetry={refetch} />}
              isEmpty={rows.length === 0}
              emptyState={<TableEmpty entity="subscriptions" filtered={search.length > 0 || statusFilter !== 'all' || cycle !== 'all' || packageCategoryFilter !== 'all' || sourceFilter !== 'all' || stripeModeFilter !== null} onRetry={refetch} />}
            >
              {rows.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {`SUB-${s.subscriptionId}`}
                    <StripeModeBadge mode={s.stripeMode} />
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {s.onboardingRequestId !== undefined ? `REQ-${s.onboardingRequestId}` : <EmptyValue />}
                  </TableCell>
                  <TableCell>
                    <Link
                      to={`/clients/${s.clientId}`}
                      className="font-medium text-foreground hover:underline"
                    >
                      {s.clientName}
                    </Link>
                  </TableCell>
                  <TableCell>{s.planName}</TableCell>
                  <TableCell>
                    {s.packageCategoryName ? (
                      <div className="space-y-1">
                        <div>{s.packageCategoryName}</div>
                        <Badge variant={s.isMainPackage ? 'info' : 'muted'} className="text-[10px]">
                          {s.isMainPackage ? 'Main Package' : 'Add-on Package'}
                        </Badge>
                      </div>
                    ) : (
                      <EmptyValue />
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <SubscriptionPrice subscription={s} />
                  </TableCell>
                  <TableCell className="capitalize">{s.billingCycle}</TableCell>
                  <TableCell className="text-center">
                    <SubscriptionStatusBadge
                      status={s.status}
                      pendingCancellation={s.pendingCancellation}
                      clientCancellationRequest={s.clientCancellationRequest}
                    />
                  </TableCell>
                  <TableCell className="text-center">
                    <SubscriptionSource subscription={s} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {s.currentBillingDate ? formatDate(s.currentBillingDate) : <EmptyValue />}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {s.nextBillingDate ? formatDate(s.nextBillingDate) : <EmptyValue />}
                  </TableCell>
                  <TableCell className="text-right">
                    <SubscriptionActionsMenu
                      subscription={s}
                      onEditRequested={setEditTarget}
                      onPauseRequested={setPauseTarget}
                      onResumeRequested={setResumeTarget}
                      onCancelRequested={setCancelTarget}
                      onChangePlanRequested={(target, intent) => {
                        setChangePlanIntent(intent);
                        setChangePlanTarget(target);
                      }}
                      onLinkToStripeRequested={setLinkTarget}
                      onCouponRequested={setCouponTarget}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </DataTable>
          </CardContent>
          {!isLoading && !isError && data && rows.length > 0 ? (
            <PaginationFooter
              page={data.page}
              totalPages={data.totalPages}
              total={data.total}
              onPageChange={setPage}
              pageSize={pageSize}
              onPageSizeChange={resetToFirstPage(setPageSize)}
            />
          ) : (
            <DisabledPaginationFooter pageSize={pageSize} />
          )}
        </Card>
      </div>

      <ChangeNextBillingDateDialog
        subscription={editTarget}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      />
      <PauseSubscriptionDialog
        subscription={pauseTarget}
        open={pauseTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPauseTarget(null);
        }}
      />
      <NextBillingCouponDialog
        subscription={couponTarget}
        onOpenChange={(open) => {
          if (!open) setCouponTarget(null);
        }}
      />
      <LinkToStripeDialog
        subscription={linkTarget}
        open={linkTarget !== null}
        onOpenChange={(open) => {
          if (!open) setLinkTarget(null);
        }}
      />
      <ResumeSubscriptionDialog
        subscription={resumeTarget}
        open={resumeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setResumeTarget(null);
        }}
      />
      <CancelSubscriptionDialog
        subscription={cancelTarget}
        open={cancelTarget !== null}
        onOpenChange={(open) => {
          if (!open) setCancelTarget(null);
        }}
      />
      <ChangePlanDialog
        subscription={changePlanTarget}
        intent={changePlanIntent}
        open={changePlanTarget !== null}
        onOpenChange={(open) => {
          if (!open) setChangePlanTarget(null);
        }}
      />
    </>
  );
}
