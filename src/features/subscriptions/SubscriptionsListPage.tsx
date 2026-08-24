import { RefreshCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { StatCard } from '@/components/StatCard';
import { SubscriptionStatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { CancelSubscriptionDialog } from '@/features/subscriptions/CancelSubscriptionDialog';
import { PauseSubscriptionDialog } from '@/features/subscriptions/PauseSubscriptionDialog';
import { SubscriptionActionsMenu } from '@/features/subscriptions/SubscriptionActionsMenu';
import { useGetSubscriptionsQuery } from '@/features/subscriptions/api';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Subscription, SubscriptionStatus } from '@/types/domain';

const STATUS_TABS: { value: SubscriptionStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'payment_failed', label: 'Payment failed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function SubscriptionsListPage() {
  const [status, setStatus] = useState<SubscriptionStatus | 'all'>('all');
  const { data, isLoading, isError, refetch } = useGetSubscriptionsQuery({ status });

  const [pauseTarget, setPauseTarget] = useState<Subscription | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Subscription | null>(null);

  const rows = useMemo(() => data ?? [], [data]);

  const stats = useMemo(() => {
    const source = rows;
    return {
      active: source.filter((s) => s.status === 'active').length,
      paused: source.filter((s) => s.status === 'paused').length,
      failedOrSuspended: source.filter(
        (s) => s.status === 'payment_failed' || s.status === 'suspended',
      ).length,
      total: source.length,
    };
  }, [rows]);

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

      <Tabs
        value={status}
        onValueChange={(v) => setStatus(v as SubscriptionStatus | 'all')}
      >
        <TabsList>
          {STATUS_TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value={status} className="mt-4">
          <Card>
            <CardContent className="p-0">
              {isLoading ? (
                <div className="space-y-3 p-4">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-12" />
                  ))}
                </div>
              ) : isError ? (
                <EmptyState
                  title="Couldn't load subscriptions"
                  description="Something went wrong fetching the subscription list."
                  action={
                    <Button variant="outline" onClick={() => refetch()}>
                      Retry
                    </Button>
                  }
                />
              ) : rows.length === 0 ? (
                <EmptyState
                  icon={<RefreshCcw className="h-6 w-6" />}
                  title="No subscriptions in this view"
                  description="Try a different status filter, or check back later."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>ID</TableHead>
                      <TableHead>Client</TableHead>
                      <TableHead>Product / package</TableHead>
                      <TableHead>Plan</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Cycle</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Next billing</TableHead>
                      <TableHead className="w-12 text-right">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((s) => (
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
                        <TableCell className="capitalize">
                          {s.billingCycle}
                        </TableCell>
                        <TableCell>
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
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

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
