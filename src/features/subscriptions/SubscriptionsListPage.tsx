import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, PaginationFooter } from '@/components/PaginationFooter';
import { TableEmpty, TableError } from '@/components/TableStates';
import { StatCard } from '@/components/StatCard';
import { SubscriptionStatusBadge } from '@/components/StatusBadge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  TableCell,
  TableHead,
  TableRow,
} from '@/components/ui/table';
import { CancelSubscriptionDialog } from '@/features/subscriptions/CancelSubscriptionDialog';
import { ChangeNextBillingDateDialog } from '@/features/subscriptions/ChangeNextBillingDateDialog';
import { PauseSubscriptionDialog } from '@/features/subscriptions/PauseSubscriptionDialog';
import { SubscriptionActionsMenu } from '@/features/subscriptions/SubscriptionActionsMenu';
import { useGetSubscriptionsQuery } from '@/features/subscriptions/api';
import { formatCurrency, formatDate } from '@/lib/format';
import type { BillingCycle, Subscription, SubscriptionStatus } from '@/types/domain';

export default function SubscriptionsListPage() {
  // Polls while this page is open so a subscription paused/cancelled directly
  // in the Stripe dashboard (synced into our DB in real time by the webhook
  // processor, but with no push channel to the browser) shows up here without
  // requiring a manual action or a page reload. Stops automatically on unmount.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<SubscriptionStatus | 'all'>('all');
  const [cycle, setCycle] = useState<BillingCycle | 'all'>('all');

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const { data, isLoading, isError, refetch } = useGetSubscriptionsQuery(
    { search, status: statusFilter, cycle, page, pageSize },
    { pollingInterval: 20000 },
  );

  const [editTarget, setEditTarget] = useState<Subscription | null>(null);
  const [pauseTarget, setPauseTarget] = useState<Subscription | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Subscription | null>(null);

  const rows = useMemo(() => data?.rows ?? [], [data]);

  const stats = useMemo(() => ({
    active: rows.filter((s) => s.status === 'active').length,
    paused: rows.filter((s) => s.status === 'paused').length,
    failedOrSuspended: rows.filter(
      (s) => s.status === 'payment_failed' || s.status === 'suspended',
    ).length,
    total: rows.length,
  }), [rows]);

  const tableHeader = (
    <TableRow>
      <TableHead className="w-[17%]">Client</TableHead>
      <TableHead className="w-[18%]">Product / package</TableHead>
      <TableHead className="w-[13%]">Plan</TableHead>
      <TableHead className="w-[9%] text-right">Amount</TableHead>
      <TableHead className="w-[9%]">Cycle</TableHead>
      <TableHead className="w-[9%] text-center">Status</TableHead>
      <TableHead className="w-[11%]">Next billing</TableHead>
      <TableHead className="w-[14%] text-right">Actions</TableHead>
    </TableRow>
  );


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

        <div className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <StatCard label="Total in view" value={stats.total.toString()} />
          <StatCard
            label="Active"
            value={stats.active.toString()}
            changeLabel="Recurring"
            changeDirection="up"
          />
          <StatCard
            label="Paused"
            value={stats.paused.toString()}
            changeLabel="Services restricted"
            changeDirection="warning"
          />
          <StatCard
            label="Payment failed / suspended"
            value={stats.failedOrSuspended.toString()}
            changeLabel="Finance follow-up"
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
                placeholder: 'Search client or plan…',
                width: 'w-[220px]',
              }}
              filters={
                <>
                  <Select
                    value={statusFilter}
                    onValueChange={resetToFirstPage((v: string) => setStatusFilter(v as SubscriptionStatus | 'all'))}
                  >
                    <SelectTrigger className="w-[150px]">
                      <SelectValue placeholder="All Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Status</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="paused">Paused</SelectItem>
                      <SelectItem value="payment_failed">Payment Failed</SelectItem>
                      <SelectItem value="cancelled">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select
                    value={cycle}
                    onValueChange={resetToFirstPage((v: string) => setCycle(v as BillingCycle | 'all'))}
                  >
                    <SelectTrigger className="w-[130px]">
                      <SelectValue placeholder="All Cycles" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Cycles</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="annual">Annual</SelectItem>
                    </SelectContent>
                  </Select>
                </>
              }
              count={`${data?.total ?? rows.length} subscriptions`}
            />
          </CardContent>
        </Card>

        {/* Table card — fills whatever's left of the flex column above */}
        <Card className="flex min-h-0 flex-1 flex-col">
          <CardContent className="flex-1 overflow-hidden p-0">
            <DataTable
              className="table-fixed"
              header={tableHeader}
              isLoading={isLoading}
              isError={isError}
              errorState={<TableError entity="subscriptions" onRetry={refetch} />}
              isEmpty={rows.length === 0}
              emptyState={<TableEmpty entity="subscriptions" filtered={search.length > 0 || statusFilter !== 'all' || cycle !== 'all'} onRetry={refetch} />}
            >
              {rows.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <Link
                      to={`/clients/${s.clientId}`}
                      className="font-medium text-foreground hover:underline"
                    >
                      {s.clientName}
                    </Link>
                  </TableCell>
                  <TableCell>{s.productOrPackage}</TableCell>
                  <TableCell>{s.planName}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatCurrency(s.amount)}
                  </TableCell>
                  <TableCell className="capitalize">{s.billingCycle}</TableCell>
                  <TableCell className="text-center">
                    <SubscriptionStatusBadge status={s.status} />
                  </TableCell>
                  <TableCell>
                    {s.nextBillingDate ? formatDate(s.nextBillingDate) : '—'}
                  </TableCell>
                  <TableCell className="text-right">
                    <SubscriptionActionsMenu
                      subscription={s}
                      onEditRequested={setEditTarget}
                      onPauseRequested={setPauseTarget}
                      onCancelRequested={setCancelTarget}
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
          ) : null}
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
      <CancelSubscriptionDialog
        subscription={cancelTarget}
        open={cancelTarget !== null}
        onOpenChange={(open) => {
          if (!open) setCancelTarget(null);
        }}
      />
    </>
  );
}
