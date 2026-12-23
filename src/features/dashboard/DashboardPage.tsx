import {
  Activity,
  ArrowRight,
  Ban,
  Building2,
  ChartColumn,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Clock,
  CreditCard,
  Download,
  Inbox,
  Plus,
  RefreshCcw,
  TrendingUp,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useAppSelector } from '@/app/hooks';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { TableMessageRow } from '@/components/TableStates';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useGetAuditLogQuery } from '@/features/audit/api';
import { selectPermissionSet } from '@/features/auth/authSlice';
import { useGetCompaniesQuery, useGetDirectoryClientsQuery } from '@/features/clients/directoryApi';
import {
  useGetDashboardKpisQuery,
  useGetSystemHealthQuery,
  useGetUsageHighlightsQuery,
} from '@/features/dashboard/api';
import { useSubscriptionChangeRequests } from '@/features/dashboard/subscriptionChangeRequests';
import { useGetSubscriptionStatsQuery } from '@/features/subscriptions/api';
import { CHANGE_SOURCE_LABEL, type ChangeSource } from '@/lib/changeSource';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatPercent,
  formatRelative,
  formatTime,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { SystemHealthStatus, UsageHighlight } from '@/types/domain';

const healthStyles: Record<SystemHealthStatus, { label: string; className: string }> = {
  healthy: { label: 'Healthy', className: 'bg-emerald-100 text-emerald-700' },
  degraded: { label: 'Degraded', className: 'bg-amber-100 text-amber-700' },
  failed: { label: 'Failed', className: 'bg-red-100 text-red-700' },
  disconnected: { label: 'Not connected to BM', className: 'bg-slate-200 text-slate-600' },
};

/** How many of the newest Audit Log entries Recent activity lists. */
const RECENT_ACTIVITY_COUNT = 6;

/** Recent activity's dot: who made the change. */
const activityDotByActor: Record<string, string> = {
  staff: 'bg-primary',
  automated: 'bg-amber-500',
  system: 'bg-slate-400',
};

type RevenuePeriod = 'monthly' | 'quarterly' | 'yearly';

/** Hidden for now (2026-12-15, user request) — the button has no export behind it yet. */
const SHOW_EXPORT_REPORT = false;

export default function DashboardPage() {
  const kpisQ = useGetDashboardKpisQuery();
  const permissions = useAppSelector(selectPermissionSet);
  const canViewClients = permissions.has('clients:view');
  const canViewSubscriptions = permissions.has('subscriptions:view');
  const canViewActivity = permissions.has('audit-log:view');
  // Active clients: the Clients list's own Active status (count only).
  const activeClientsQ = useGetDirectoryClientsQuery(
    { status: 'ACTIVE', pageSize: 1 },
    { skip: !canViewClients },
  );
  // The Subscriptions page's summary counts (the Stripe mode in use).
  const subscriptionStatsQ = useGetSubscriptionStatsQuery(undefined, {
    skip: !canViewSubscriptions,
  });
  // The latest changes across BM — the Audit Log's newest entries.
  const activityQ = useGetAuditLogQuery(
    { sort: 'newest', pageSize: RECENT_ACTIVITY_COUNT, excludeSessionEvents: true },
    { skip: !canViewActivity, pollingInterval: 60_000 },
  );
  const subscriptionStats = subscriptionStatsQ.data;
  // The health API, re-checked every 30 seconds.
  const healthQ = useGetSystemHealthQuery(undefined, { pollingInterval: 30_000 });
  const usageQ = useGetUsageHighlightsQuery();
  const companiesQ = useGetCompaniesQuery();
  const kpis = kpisQ.data;
  const companies = companiesQ.data;
  const [revenuePeriod, setRevenuePeriod] = useState<RevenuePeriod>('monthly');

  const healthIssues = healthQ.data?.filter((h) => h.status !== 'healthy').length ?? 0;

  return (
    // Header and KPI tiles stay put; only the sections below scroll (fills
    // <main>'s height, same layout as SettingsPage/SubscriptionsListPage).
    <div className="flex h-full flex-col">
      <PageHeader
        title="Dashboard"
        description="Platform overview · Ancile Business Manager"
        actions={
          <>
            {SHOW_EXPORT_REPORT && (
              <Button variant="outline">
                <Download className="h-4 w-4" />
                Export Report
              </Button>
            )}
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
        <KpiCard
          label="Companies"
          icon={Building2}
          loading={!companies}
          value={companies?.total.toString()}
          note="Registered companies"
        />
        <KpiCard
          label="Active clients"
          icon={Users}
          loading={canViewClients && !activeClientsQ.data}
          value={canViewClients ? activeClientsQ.data?.total.toString() : '—'}
        />
        <KpiCard
          label="Monthly recurring revenue"
          icon={CreditCard}
          loading={!kpis}
          value={kpis && formatCurrency(kpis.mrr)}
          note={kpis && `${formatPercent(kpis.mrrDelta)} vs last month`}
        />
        <KpiCard
          label="Active subscriptions"
          icon={RefreshCcw}
          loading={canViewSubscriptions && !subscriptionStats}
          value={canViewSubscriptions ? subscriptionStats?.active.toString() : '—'}
          note={
            subscriptionStats &&
            `${subscriptionStats.paused} paused · ${subscriptionStats.paymentFailedOrSuspended} payment failed`
          }
        />
        <KpiCard
          label="Pending actions"
          icon={ClipboardList}
          tone="warning"
          loading={!kpis}
          value={kpis?.pendingActions.toString()}
          note={
            kpis &&
            `${kpis.pendingRegistrations} registrations · ${kpis.pendingAccessRequests} access req.`
          }
        />
      </div>

      <div className="-mx-1 mt-5 min-h-0 flex-1 space-y-5 overflow-y-auto px-1 pb-1">
        {/* Actions required — the clients' subscription change requests */}
        <SubscriptionRequestsCard />

        {/* Revenue overview + Recent activity */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
          <Panel
            className="lg:col-span-3"
            title="Revenue overview"
            subtitle="Monthly recurring revenue"
            aside={
              <Select
                value={revenuePeriod}
                onValueChange={(v) => setRevenuePeriod(v as RevenuePeriod)}
              >
                <SelectTrigger className="h-8 w-[120px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="monthly">Monthly</SelectItem>
                  <SelectItem value="quarterly">Quarterly</SelectItem>
                  <SelectItem value="yearly">Yearly</SelectItem>
                </SelectContent>
              </Select>
            }
            footer={
              <>
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-primary" aria-hidden />
                  Recurring revenue
                </span>
                <span>Historical data unavailable</span>
              </>
            }
          >
            <div className="flex items-center gap-3">
              {kpis ? (
                <span className="text-3xl font-bold text-foreground">{formatCurrency(kpis.mrr)}</span>
              ) : (
                <Skeleton className="h-9 w-24" />
              )}
              {kpis && (
                <Badge variant="outline" className="border-0 bg-muted font-normal text-muted-foreground">
                  {formatPercent(kpis.mrrDelta)} vs last month
                </Badge>
              )}
            </div>
            {/* No revenue history is recorded yet, so the chart area explains
                what will appear here rather than drawing an empty chart. */}
            <div className="relative mt-4 flex h-44 items-center justify-center overflow-hidden rounded-lg bg-muted/40">
              <div className="absolute inset-x-6 top-1/3 border-t border-dashed border-border" aria-hidden />
              <div className="absolute inset-x-6 top-2/3 border-t border-dashed border-border" aria-hidden />
              <EmptyState
                icon={TrendingUp}
                title="No revenue history yet"
                text="Revenue trends will appear when data is available."
                bare
              />
              <span className="absolute bottom-2 left-6 text-[10px] text-muted-foreground">$0 baseline</span>
            </div>
          </Panel>

          <Panel
            className="lg:col-span-2"
            title="Recent activity"
            aside={
              canViewActivity ? (
                <Link
                  to="/audit"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              ) : undefined
            }
            footer={<span>The latest changes across BM · newest first</span>}
          >
            {!canViewActivity ? (
              <EmptyState
                icon={Clock}
                title="Activity isn't available"
                text="Your role can't view the Audit Log."
              />
            ) : activityQ.isLoading || !activityQ.data ? (
              <SkeletonRows />
            ) : activityQ.data.rows.length === 0 ? (
              <EmptyState icon={Clock} title="No recent activity." text="New platform events will appear here." />
            ) : (
              <ul className="-my-1 divide-y">
                {activityQ.data.rows.map((entry) => (
                  <li key={entry.id} className="flex gap-3 py-2.5">
                    <span
                      className={cn(
                        'mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full',
                        activityDotByActor[entry.actorKind] ?? 'bg-primary',
                      )}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-foreground" title={entry.summary}>
                        {entry.summary}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-muted-foreground">
                        {entry.actionLabel ? `${entry.actionLabel} · ` : ''}
                        {[
                          formatRelative(entry.occurredAt),
                          entry.actor ||
                            (entry.source ? (CHANGE_SOURCE_LABEL[entry.source as ChangeSource] ?? entry.source) : ''),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        {/* System health + Usage highlights */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel
            title="System health"
            aside={
              <Badge
                variant="outline"
                className={cn(
                  'border-0 font-medium',
                  !healthQ.data || healthQ.data.length === 0
                    ? 'bg-muted text-muted-foreground'
                    : healthIssues === 0
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-red-50 text-red-700',
                )}
              >
                {!healthQ.data || healthQ.data.length === 0
                  ? 'Awaiting data'
                  : healthIssues === 0
                    ? 'All healthy'
                    : `${healthIssues} need attention`}
              </Badge>
            }
            footer={
              <span>
                {!healthQ.data || healthQ.data.length === 0
                  ? 'No health status reported'
                  : `${healthQ.data.length} check${healthQ.data.length === 1 ? '' : 's'} · from the health API${healthQ.fulfilledTimeStamp ? ` · checked ${formatTime(new Date(healthQ.fulfilledTimeStamp), { seconds: true })}` : ''}`}
              </span>
            }
          >
            {healthQ.isLoading || !healthQ.data ? (
              <SkeletonRows />
            ) : healthQ.data.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="No system health data yet."
                text="Health metrics will appear as they become available."
              />
            ) : (
              <ul className="-mx-1 divide-y">
                {healthQ.data.map((entry) => {
                  const style = healthStyles[entry.status];
                  return (
                    <li key={entry.id} className="flex items-center justify-between gap-4 px-1 py-3">
                      <span className="truncate text-sm font-medium text-foreground" title={entry.name}>
                        {entry.name}
                      </span>
                      <Badge variant="outline" className={cn('gap-1.5 border-0', style.className)}>
                        {entry.status === 'healthy' ? (
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
                        ) : null}
                        {entry.note ?? style.label}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel
            title="Usage highlights"
            aside={
              <Link
                to="/usage"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
              >
                View all usage
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            }
            footer={<span>Usage metrics will appear when available</span>}
          >
            {usageQ.isLoading || !usageQ.data ? (
              <SkeletonRows />
            ) : usageQ.data.length === 0 ? (
              <EmptyState
                icon={ChartColumn}
                title="No usage data yet."
                text="Track product usage and entitlements here."
              />
            ) : (
              <ul className="space-y-4">
                {usageQ.data.map((row) => (
                  <UsageHighlightRow key={row.id} row={row} />
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

/** A KPI tile: sentence-case label, big value, icon tile, one muted note. */
function KpiCard({
  label,
  icon: Icon,
  value,
  note,
  loading,
  tone = 'primary',
}: {
  label: string;
  icon: LucideIcon;
  value?: string;
  note?: string;
  loading: boolean;
  tone?: 'primary' | 'warning';
}) {
  return (
    <Card className="flex flex-col p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          {loading ? (
            <Skeleton className="mt-2 h-8 w-16" />
          ) : (
            <p className="mt-1.5 text-3xl font-bold leading-tight text-foreground">{value}</p>
          )}
        </div>
        <span
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
            tone === 'warning' ? 'bg-amber-50 text-amber-600' : 'bg-primary/10 text-primary',
          )}
        >
          <Icon className="h-4 w-4" aria-hidden />
        </span>
      </div>
      <p className="mt-auto pt-3 text-[11px] text-muted-foreground">{loading ? ' ' : note}</p>
    </Card>
  );
}

/** A dashboard section: title (+ optional subtitle and top-right control),
 * body, and an optional muted footer line separated by a rule. */
function Panel({
  title,
  subtitle,
  aside,
  footer,
  className,
  children,
}: {
  title: string;
  subtitle?: string;
  aside?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn('flex flex-col p-5', className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {aside}
      </div>
      <div className="flex-1">{children}</div>
      {footer && (
        <div className="mt-4 flex items-center justify-between gap-4 border-t pt-3 text-[11px] text-muted-foreground">
          {footer}
        </div>
      )}
    </Card>
  );
}

/** Icon tile + title + one line, for a section with nothing to show yet. */
function EmptyState({
  icon: Icon,
  title,
  text,
  tone = 'neutral',
  bare = false,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  tone?: 'neutral' | 'success';
  /** Centered without the tile row layout (inside the revenue chart area). */
  bare?: boolean;
}) {
  if (bare) {
    return (
      <div className="relative flex flex-col items-center text-center">
        <Icon className="h-5 w-5 text-primary" aria-hidden />
        <p className="mt-2 text-sm font-medium text-foreground">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{text}</p>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3">
      <span
        className={cn(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
          tone === 'success' ? 'bg-emerald-50 text-emerald-600' : 'bg-muted text-muted-foreground',
        )}
      >
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div>
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}

function SkeletonRows() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-6" />
      ))}
    </div>
  );
}

/** A request's kind: how it reads, and its icon tile. */
const REQUEST_KIND = {
  cancel: { label: 'Cancel', icon: Ban, tile: 'bg-red-50 text-red-600' },
} as const;

/**
 * Actions required: the clients' subscription change requests waiting for
 * Ancile's team — today, cancellations a client asked for from ATS Funnl
 * that nobody has acted on yet. Review opens the client, where Cancel
 * Subscription handles it (defer, charge and credit, or keep active).
 */
function SubscriptionRequestsCard() {
  const requestsQ = useSubscriptionChangeRequests();
  const { requests, count: pending } = requestsQ;

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/30 px-5 py-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border bg-background text-primary">
            <Inbox className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <p className="text-xs text-muted-foreground">Actions required</p>
            <h2 className="text-base font-semibold text-foreground">Subscription change requests</h2>
          </div>
        </div>
        {pending !== null && (
          <Badge
            variant="outline"
            className={cn(
              'gap-1.5 border-0 font-medium normal-case',
              pending === 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700',
            )}
          >
            <span
              className={cn('h-1.5 w-1.5 rounded-full', pending === 0 ? 'bg-emerald-500' : 'bg-amber-500')}
              aria-hidden
            />
            {pending} pending review
          </Badge>
        )}
      </div>

      {/* One fixed height whatever it holds — the page doesn't jump as
          requests come and go; rows scroll under a sticky header. */}
      <div className="h-[240px]">
          <Table wrapperClassName="h-full">
            <TableHeader className="sticky top-0 z-10 bg-muted">
              <TableRow>
                <TableHead className="w-[18%] pl-5">Request</TableHead>
                <TableHead className="w-[22%]">Client</TableHead>
                <TableHead>Requested change</TableHead>
                <TableHead className="w-[16%]">Received</TableHead>
                <TableHead className="w-[10%] pr-5 text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requestsQ.isLoading || requestsQ.isError || requests.length === 0 ? (
                // The column headers stay; the message fills the rest of the card, centred.
                <TableMessageRow>
                  <div className="flex h-[199px] items-center justify-center p-5">
                    {requestsQ.isLoading ? (
                      <div className="w-full max-w-md">
                        <SkeletonRows />
                      </div>
                    ) : requestsQ.isError ? (
                      <EmptyState
                        icon={Inbox}
                        title="Requests couldn't be loaded"
                        text="Refresh the page to try again."
                      />
                    ) : (
                      <EmptyState
                        icon={CircleCheck}
                        tone="success"
                        title="You're all caught up"
                        text="No subscription change requests are waiting."
                      />
                    )}
                  </div>
                </TableMessageRow>
              ) : (
                requests.map((s) => {
                const kind = REQUEST_KIND.cancel;
                const KindIcon = kind.icon;
                return (
                  <TableRow key={s.id}>
                    <TableCell className="pl-5">
                      <div className="flex items-center gap-3">
                        <span
                          className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-md', kind.tile)}
                        >
                          <KindIcon className="h-4 w-4" aria-hidden />
                        </span>
                        <span className="text-sm font-medium text-foreground">{kind.label}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm font-semibold text-foreground">{s.clientName}</div>
                      <div className="text-xs text-muted-foreground">{`SUB-${s.subscriptionId}`}</div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5 text-sm">
                        <span className="text-muted-foreground">{s.planName}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                        <span className="font-semibold text-foreground">End subscription</span>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        End of current period
                        {s.nextBillingDate ? ` · ${formatDate(s.nextBillingDate)}` : ''}
                      </div>
                    </TableCell>
                    <TableCell
                      className="text-sm text-muted-foreground"
                      title={formatDateTime(s.clientCancellationRequest.requestedAt, { short: true })}
                    >
                      {formatRelative(s.clientCancellationRequest.requestedAt)}
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      <Button size="sm" variant="outline" asChild className="text-primary">
                        <Link to={`/clients/${s.clientId}?tab=subscriptions&review=cancel&subscription=${s.id}`}>
                          Review
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
                })
              )}
            </TableBody>
          </Table>
      </div>

      <div className="flex items-center gap-2 border-t bg-muted/30 px-5 py-2.5 text-[11px] text-muted-foreground">
        <Clock className="h-3.5 w-3.5" aria-hidden />
        Newest first. Pending requests haven&apos;t changed the client&apos;s subscription.
      </div>
    </Card>
  );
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
            className={cn('border-0', highUsage ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700')}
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
        <span className="w-24 shrink-0 text-right text-xs text-muted-foreground">{usedLabel}</span>
      </div>
    </li>
  );
}
