import {
  Activity,
  ArrowRight,
  Building2,
  ChartColumn,
  CircleCheck,
  ClipboardList,
  Clock,
  CreditCard,
  Download,
  Plus,
  RefreshCcw,
  TrendingUp,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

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
import { useGetCompaniesQuery } from '@/features/clients/directoryApi';
import {
  useGetActionItemsQuery,
  useGetDashboardKpisQuery,
  useGetRecentActivityQuery,
  useGetSystemHealthQuery,
  useGetUsageHighlightsQuery,
} from '@/features/dashboard/api';
import { formatCurrency, formatDateTime, formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ActionItemTone, SystemHealthStatus, UsageHighlight } from '@/types/domain';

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

const healthStyles: Record<SystemHealthStatus, { label: string; className: string }> = {
  healthy: { label: 'Healthy', className: 'bg-emerald-100 text-emerald-700' },
  degraded: { label: 'Degraded', className: 'bg-amber-100 text-amber-700' },
  failed: { label: 'Failed', className: 'bg-red-100 text-red-700' },
  disconnected: { label: 'Not connected to BM', className: 'bg-slate-200 text-slate-600' },
};

const activityDotByKind: Record<string, string> = {
  'onboarding.completed': 'bg-primary',
  'payment.failed': 'bg-red-500',
  'subscription.paused': 'bg-amber-500',
  'plan.updated': 'bg-primary',
};

type RevenuePeriod = 'monthly' | 'quarterly' | 'yearly';

/** Hidden for now (2026-12-15, user request) — the button has no export behind it yet. */
const SHOW_EXPORT_REPORT = false;

export default function DashboardPage() {
  const kpisQ = useGetDashboardKpisQuery();
  const actionsQ = useGetActionItemsQuery();
  const activityQ = useGetRecentActivityQuery();
  const healthQ = useGetSystemHealthQuery();
  const usageQ = useGetUsageHighlightsQuery();
  const companiesQ = useGetCompaniesQuery();
  const kpis = kpisQ.data;
  const companies = companiesQ.data;
  const [revenuePeriod, setRevenuePeriod] = useState<RevenuePeriod>('monthly');

  const openActions = actionsQ.data?.length ?? 0;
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
          loading={!kpis}
          value={kpis?.activeClients.toString()}
          note={kpis && `${kpis.activeClientsDelta} this month`}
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
          loading={!kpis}
          value={kpis?.activeSubscriptions.toString()}
          note={
            kpis &&
            `${kpis.activeSubscriptionsPaused} paused · ${kpis.activeSubscriptionsPaymentFailed} payment failed`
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
        {/* Revenue overview + Portfolio snapshot */}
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
            title="Portfolio snapshot"
            subtitle="Current company and client counts"
            footer={<span>Counts shown independently · Current totals</span>}
          >
            <PortfolioBars
              loading={!kpis || !companies}
              rows={[
                { label: 'Companies', value: companies?.total ?? 0 },
                { label: 'Active clients', value: kpis?.activeClients ?? 0 },
                { label: 'Active subscriptions', value: kpis?.activeSubscriptions ?? 0 },
              ]}
            />
          </Panel>
        </div>

        {/* Actions required + Recent activity */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel
            title="Actions required"
            aside={
              <Badge
                variant="outline"
                className={cn(
                  'border-0 font-medium',
                  openActions === 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700',
                )}
              >
                {openActions} open
              </Badge>
            }
            footer={
              <>
                <span>{kpis?.pendingRegistrations ?? 0} registrations</span>
                <span>{kpis?.pendingAccessRequests ?? 0} access requests</span>
              </>
            }
          >
            {actionsQ.isLoading || !actionsQ.data ? (
              <SkeletonRows />
            ) : actionsQ.data.length === 0 ? (
              <EmptyState
                icon={CircleCheck}
                tone="success"
                title="You're all caught up"
                text="No actions required."
              />
            ) : (
              <ul className="-mx-1 divide-y">
                {actionsQ.data.map((item) => {
                  const styles = actionToneStyles[item.tone];
                  return (
                    <li key={item.id} className="flex items-center justify-between gap-4 px-1 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={cn('h-2 w-2 shrink-0 rounded-full', styles.dot)} aria-hidden />
                        <span className="truncate text-sm font-medium text-foreground" title={item.title}>
                          {item.title}
                        </span>
                      </div>
                      <Button
                        size="sm"
                        variant={item.tone === 'primary' ? 'default' : 'outline'}
                        asChild
                        className={item.tone === 'primary' ? undefined : styles.button}
                      >
                        <Link to={item.actionHref}>{item.actionLabel}</Link>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel
            title="Recent activity"
            footer={<span>A single view of updates across your workspace</span>}
          >
            {activityQ.isLoading || !activityQ.data ? (
              <SkeletonRows />
            ) : activityQ.data.length === 0 ? (
              <EmptyState icon={Clock} title="No recent activity." text="New platform events will appear here." />
            ) : (
              <ul className="space-y-4">
                {activityQ.data.map((entry) => (
                  <li key={entry.id} className="flex gap-3">
                    <span
                      className={cn(
                        'mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full',
                        activityDotByKind[entry.kind] ?? 'bg-primary',
                      )}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-foreground" title={entry.note}>
                        {entry.note}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {formatDateTime(entry.timestamp, { short: true })} · {entry.actor}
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
              <Badge variant="outline" className="border-0 bg-muted font-medium text-muted-foreground">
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
                  : `${healthQ.data.length} services monitored`}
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

/** One bar per count, on a shared scale (a round number above the largest). */
function PortfolioBars({
  rows,
  loading,
}: {
  rows: { label: string; value: number }[];
  loading: boolean;
}) {
  const largest = Math.max(...rows.map((r) => r.value), 1);
  const step = Math.max(1, Math.ceil(largest / 4 / 5) * 5);
  const scaleMax = step * 4;
  const ticks = [0, step, step * 2, step * 3, scaleMax];

  if (loading) return <SkeletonRows />;
  return (
    <div className="space-y-5">
      {rows.map((row) => (
        <div key={row.label}>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-medium text-foreground">{row.label}</span>
            <span className="font-semibold text-foreground">{row.value}</span>
          </div>
          <Progress value={(row.value / scaleMax) * 100} className="h-2" />
        </div>
      ))}
      <div className="flex justify-between text-[10px] text-muted-foreground" aria-hidden>
        {ticks.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
    </div>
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
