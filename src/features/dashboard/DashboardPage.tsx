import {
  ArrowRight,
  Building2,
  ClipboardList,
  CreditCard,
  Download,
  Plus,
  RefreshCcw,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { PageHeader } from '@/components/PageHeader';
import { StatCard } from '@/components/StatCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { useGetCompaniesQuery } from '@/features/clients/directoryApi';
import {
  useGetActionItemsQuery,
  useGetDashboardKpisQuery,
  useGetRecentActivityQuery,
  useGetSystemHealthQuery,
  useGetUsageHighlightsQuery,
} from '@/features/dashboard/api';
import { formatCurrency, formatDate, formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
  ActionItemTone,
  SystemHealthStatus,
  UsageHighlight,
} from '@/types/domain';

const actionToneStyles: Record<ActionItemTone, { button: string; dot: string }> = {
  primary: { button: '', dot: 'bg-primary' },
  destructive: {
    button: 'border-red-200 bg-white text-red-600 hover:bg-red-50 hover:text-red-700',
    dot: 'bg-red-500',
  },
  warning: {
    button: 'border-amber-200 bg-white text-amber-700 hover:bg-amber-50',
    dot: 'bg-amber-500',
  },
  neutral: {
    button: 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
    dot: 'bg-slate-400',
  },
};

const healthStyles: Record<
  SystemHealthStatus,
  { label: string; className: string }
> = {
  healthy: { label: 'Healthy', className: 'bg-emerald-100 text-emerald-700' },
  degraded: { label: 'Degraded', className: 'bg-amber-100 text-amber-700' },
  failed: { label: 'Failed', className: 'bg-red-100 text-red-700' },
  disconnected: {
    label: 'Not connected to BM',
    className: 'bg-slate-200 text-slate-600',
  },
};

const activityDotByKind: Record<string, string> = {
  'onboarding.completed': 'bg-primary',
  'payment.failed': 'bg-red-500',
  'subscription.paused': 'bg-amber-500',
  'plan.updated': 'bg-primary',
};

export default function DashboardPage() {
  const kpisQ = useGetDashboardKpisQuery();
  const actionsQ = useGetActionItemsQuery();
  const activityQ = useGetRecentActivityQuery();
  const healthQ = useGetSystemHealthQuery();
  const usageQ = useGetUsageHighlightsQuery();
  const companiesQ = useGetCompaniesQuery();
  const kpis = kpisQ.data;
  const companies = companiesQ.data;

  return (
    // Header and KPI tiles stay put; only the sections below scroll (fills
    // <main>'s height, same layout as SettingsPage/SubscriptionsListPage).
    <div className="flex h-full flex-col">
      <PageHeader
        title="Dashboard"
        description="Platform overview · Ancile Business Manager"
        actions={
          <>
            <Button variant="outline">
              <Download className="h-4 w-4" />
              Export Report
            </Button>
            <Button asChild>
              <Link to="/onboarding-requests">
                <Plus className="h-4 w-4" />
                Onboard Client
              </Link>
            </Button>
          </>
        }
      />

      {/* KPI tiles */}
      <div className="grid shrink-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Companies"
          loading={!companies}
          value={companies?.total.toString()}
          icon={<Building2 className="h-5 w-5" />}
        />
        <StatCard
          label="Active Clients"
          loading={!kpis}
          value={kpis?.activeClients.toString()}
          changeLabel={kpis && `${kpis.activeClientsDelta} this month`}
          changeDirection="up"
          icon={<Users className="h-5 w-5" />}
        />
        <StatCard
          label="Monthly Recurring Revenue"
          loading={!kpis}
          value={kpis && formatCurrency(kpis.mrr)}
          changeLabel={kpis && `${formatPercent(kpis.mrrDelta)} vs last month`}
          changeDirection="up"
          icon={<CreditCard className="h-5 w-5" />}
        />
        <StatCard
          label="Active Subscriptions"
          loading={!kpis}
          value={kpis?.activeSubscriptions.toString()}
          changeLabel={
            kpis &&
            `${kpis.activeSubscriptionsPaused} paused · ${kpis.activeSubscriptionsPaymentFailed} payment failed`
          }
          changeDirection="flat"
          icon={<RefreshCcw className="h-5 w-5" />}
        />
        <StatCard
          label="Pending Actions"
          loading={!kpis}
          value={kpis?.pendingActions.toString()}
          changeLabel={
            kpis &&
            `${kpis.pendingRegistrations} registrations · ${kpis.pendingAccessRequests} access req.`
          }
          changeDirection="warning"
          icon={<ClipboardList className="h-5 w-5" />}
        />
      </div>

      <div className="-mx-1 mt-5 min-h-0 flex-1 overflow-y-auto px-1 pb-1">
      {/* Actions Required + Recent Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Actions Required</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {actionsQ.isLoading || !actionsQ.data
                ? Array.from({ length: 5 }).map((_, i) => (
                    <li key={i} className="p-4">
                      <Skeleton className="h-6" />
                    </li>
                  ))
                : actionsQ.data.length === 0
                  ? <EmptyListItem className="p-4" text="No actions required." />
                  : actionsQ.data.map((item) => {
                    const styles = actionToneStyles[item.tone];
                    return (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-4 p-4"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={cn('h-2 w-2 shrink-0 rounded-full', styles.dot)}
                            aria-hidden
                          />
                          <span className="truncate text-sm font-medium text-foreground">
                            {item.title}
                          </span>
                        </div>
                        {item.tone === 'primary' ? (
                          <Button size="sm" asChild>
                            <Link to={item.actionHref}>{item.actionLabel}</Link>
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            asChild
                            className={styles.button}
                          >
                            <Link to={item.actionHref}>{item.actionLabel}</Link>
                          </Button>
                        )}
                      </li>
                    );
                  })}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-4">
              {activityQ.isLoading || !activityQ.data
                ? Array.from({ length: 4 }).map((_, i) => (
                    <li key={i}>
                      <Skeleton className="h-10" />
                    </li>
                  ))
                : activityQ.data.length === 0
                  ? <EmptyListItem text="No recent activity." />
                  : activityQ.data.map((entry) => (
                    <li key={entry.id} className="flex gap-3">
                      <span
                        className={cn(
                          'mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full',
                          activityDotByKind[entry.kind] ?? 'bg-primary',
                        )}
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-foreground">
                          {entry.note}
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {formatDate(entry.timestamp, 'MM-dd · h:mm a')} ·{' '}
                          {entry.actor}
                        </div>
                      </div>
                    </li>
                  ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {/* System Health + Usage Highlights */}
      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>System Health</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {healthQ.isLoading || !healthQ.data
                ? Array.from({ length: 5 }).map((_, i) => (
                    <li key={i} className="p-4">
                      <Skeleton className="h-6" />
                    </li>
                  ))
                : healthQ.data.length === 0
                  ? <EmptyListItem className="p-4" text="No system health data yet." />
                  : healthQ.data.map((entry) => {
                    const style = healthStyles[entry.status];
                    return (
                      <li
                        key={entry.id}
                        className="flex items-center justify-between gap-4 p-4"
                      >
                        <span className="truncate text-sm font-medium text-foreground">
                          {entry.name}
                        </span>
                        <Badge
                          variant="outline"
                          className={cn('gap-1.5 border-0', style.className)}
                        >
                          {entry.status === 'healthy' ? (
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                              aria-hidden
                            />
                          ) : null}
                          {entry.note ?? style.label}
                        </Badge>
                      </li>
                    );
                  })}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Usage Highlights</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-4">
              {usageQ.isLoading || !usageQ.data
                ? Array.from({ length: 4 }).map((_, i) => (
                    <li key={i}>
                      <Skeleton className="h-10" />
                    </li>
                  ))
                : usageQ.data.length === 0
                  ? <EmptyListItem text="No usage data yet." />
                  : usageQ.data.map((row) => <UsageHighlightRow key={row.id} row={row} />)}
            </ul>
            <div className="mt-5">
              <Button variant="ghost" size="sm" asChild className="p-0 hover:bg-transparent">
                <Link to="/usage" className="text-primary">
                  View all usage
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
      </div>
    </div>
  );
}

function EmptyListItem({ text, className }: { text: string; className?: string }) {
  return <li className={cn('text-sm text-muted-foreground', className)}>{text}</li>;
}

function UsageHighlightRow({ row }: { row: UsageHighlight }) {
  const pct = row.limit ? Math.round((row.used / row.limit) * 100) : 0;
  const highUsage = pct >= 80;
  const usedLabel = row.limit
    ? `${row.used.toLocaleString()}/${row.limit.toLocaleString()}`
    : `${row.used}/∞`;

  return (
    <li>
      <div className="mb-1.5 flex items-center justify-between text-sm">
        <span className="font-medium text-foreground">
          {row.clientName} · {row.productName}
        </span>
        {row.paused ? (
          <Badge variant="outline" className="border-0 bg-amber-100 text-amber-700">
            Paused
          </Badge>
        ) : (
          <Badge
            variant="outline"
            className={cn(
              'border-0',
              highUsage ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700',
            )}
          >
            {pct}%
          </Badge>
        )}
      </div>
      <div className="flex items-center gap-3">
        <Progress
          value={row.paused ? 0 : pct}
          className={cn('flex-1', highUsage && !row.paused && '[&>div]:bg-amber-500')}
        />
        <span className="w-24 shrink-0 text-right text-xs text-muted-foreground">
          {usedLabel}
        </span>
      </div>
    </li>
  );
}
