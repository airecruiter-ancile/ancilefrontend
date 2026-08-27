import { RefreshCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { StatCard } from '@/components/StatCard';
import { SubscriptionStatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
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
import { PauseSubscriptionDialog } from '@/features/subscriptions/PauseSubscriptionDialog';
import { SubscriptionActionsMenu } from '@/features/subscriptions/SubscriptionActionsMenu';
import { useGetSubscriptionsQuery } from '@/features/subscriptions/api';
import { formatCurrency, formatDate } from '@/lib/format';
import type { BillingCycle, Subscription, SubscriptionStatus } from '@/types/domain';

export default function SubscriptionsListPage() {
  const { data, isLoading, isError, refetch } = useGetSubscriptionsQuery({ status: 'all' });

  const [pauseTarget, setPauseTarget] = useState<Subscription | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Subscription | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<SubscriptionStatus | 'all'>('all');
  const [cycle, setCycle] = useState<BillingCycle | 'all'>('all');

  const rows = useMemo(() => data ?? [], [data]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return rows.filter((s) => {
      const matchesSearch =
        !q ||
        s.clientName.toLowerCase().includes(q) ||
        s.planName.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
      const matchesCycle = cycle === 'all' || s.billingCycle === cycle;
      return matchesSearch && matchesStatus && matchesCycle;
    });
  }, [rows, search, statusFilter, cycle]);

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
      <TableHead>ID</TableHead>
      <TableHead>Client</TableHead>
      <TableHead>Product / package</TableHead>
      <TableHead>Plan</TableHead>
      <TableHead className="text-right">Amount</TableHead>
      <TableHead>Cycle</TableHead>
      <TableHead className="text-center">Status</TableHead>
      <TableHead>Next billing</TableHead>
      <TableHead className="w-12 text-right">
        <span className="sr-only">Actions</span>
      </TableHead>
    </TableRow>
  );

  const errorEmptyState = (
    <EmptyState
      variant="inline"
      title="Couldn't load subscriptions"
      description="Something went wrong fetching the subscription list."
      action={
        <Button variant="outline" onClick={() => refetch()}>
          Retry
        </Button>
      }
    />
  );

  const noResultsEmptyState = (
    <EmptyState
      variant="inline"
      icon={<RefreshCcw className="h-6 w-6" />}
      title="No subscriptions in this view"
      description="Try a different filter, or check back later."
    />
  );

  return (
    <>
      <PageHeader
        title="Subscriptions"
        description="Recurring commercial commitments, lifecycle status, billing cycles and entitlements."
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
      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: setSearch,
              placeholder: 'Search client or plan…',
              width: 'w-[220px]',
            }}
            filters={
              <>
                <Select
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as SubscriptionStatus | 'all')}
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
                  onValueChange={(v) => setCycle(v as BillingCycle | 'all')}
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
            count={`${filtered.length} subscriptions`}
          />
        </CardContent>
      </Card>

      {/* Table card */}
      <Card className="flex h-[calc(100vh-30rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            header={tableHeader}
            isLoading={isLoading}
            isError={isError}
            errorState={errorEmptyState}
            isEmpty={filtered.length === 0}
            emptyState={noResultsEmptyState}
          >
            {filtered.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-mono text-xs">{s.id}</TableCell>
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
                    onPauseRequested={setPauseTarget}
                    onCancelRequested={setCancelTarget}
                  />
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
      </Card>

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
