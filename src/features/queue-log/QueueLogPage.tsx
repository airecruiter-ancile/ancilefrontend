import {
  Activity,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Database,
  Eye,
  RefreshCw,
  Search,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';

import { DataTable } from '@/components/DataTable';
import { SourceWithAuthor } from '@/components/SourceWithAuthor';
import { SourceFilterSelect } from '@/components/SourceFilterSelect';
import { QUEUE_LOG_SOURCES, type ChangeSource } from '@/lib/changeSource';
import { LOG_DETAIL_DIALOG_CLASS, LogPayloadSection } from '@/components/LogPayloadSection';
import { PageHeader } from '@/components/PageHeader';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { LOG_SORTS, SortSelect, type ListSort } from '@/components/SortSelect';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import {
  QUEUE_LOG_DEFAULT_PAGE_SIZE,
  useGetQueueLogEntryQuery,
  useGetQueueLogsQuery,
  useGetQueueOverviewQuery,
  type QueueCounts,
  type QueueLogDirection,
  type QueueLogEntry,
  type QueueLogOverview,
  type QueueLogStatus,
  type QueuePoller,
} from '@/features/queue-log/api';
import { formatDate, formatDateTime, formatTime, isTimeShown } from '@/lib/format';
import { cn } from '@/lib/utils';

/** The counts and the log refresh on their own, so the page stays live. */
const REFRESH_MS = 15_000;

const DIRECTION_LABEL: Record<QueueLogDirection, string> = {
  INBOUND: 'ATS Funnl → BM',
  OUTBOUND: 'BM → ATS Funnl',
  JOB: 'BM job',
};

/** The table's short form, with its icon. */
const DIRECTION_SHORT: Record<QueueLogDirection, { label: string; icon: LucideIcon }> = {
  INBOUND: { label: 'ATS → BM', icon: ChevronDown },
  OUTBOUND: { label: 'BM → ATS', icon: ChevronUp },
  JOB: { label: 'BM job', icon: Activity },
};

const STATUSES_BY_DIRECTION: Record<QueueLogDirection, QueueLogStatus[]> = {
  INBOUND: ['APPLIED', 'REJECTED'],
  OUTBOUND: ['PENDING', 'RETRYING', 'SENT', 'READ'],
  JOB: ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'DEAD'],
};
const ALL_STATUSES = Object.values(STATUSES_BY_DIRECTION).flat();

type Tone = 'good' | 'waiting' | 'bad' | 'neutral' | 'info';

const STATUS_TONE: Record<QueueLogStatus, Tone> = {
  APPLIED: 'good',
  SENT: 'good',
  READ: 'good',
  SUCCEEDED: 'good',
  PENDING: 'waiting',
  QUEUED: 'waiting',
  RUNNING: 'waiting',
  RETRYING: 'bad',
  REJECTED: 'bad',
  FAILED: 'bad',
  DEAD: 'bad',
};

const PILL_CLASS: Record<Tone, string> = {
  good: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  waiting: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  bad: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
  neutral: 'bg-muted text-muted-foreground',
  info: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
};

const DOT_CLASS: Record<Tone, string> = {
  good: 'bg-emerald-500',
  waiting: 'bg-amber-500',
  bad: 'bg-red-500',
  neutral: 'bg-muted-foreground/50',
  info: 'bg-blue-500',
};

const ICON_TILE_CLASS: Record<Tone, string> = {
  good: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300',
  waiting: 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-300',
  bad: 'bg-red-50 text-red-500 dark:bg-red-950 dark:text-red-300',
  neutral: 'bg-muted text-muted-foreground',
  info: 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300',
};

function titleCase(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase();
}

export default function QueueLogPage() {
  const [direction, setDirection] = useState<QueueLogDirection | 'all'>('all');
  const [status, setStatus] = useState<QueueLogStatus | 'all'>('all');
  const [source, setSource] = useState<ChangeSource | 'all'>('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ListSort>('newest');
  // Only a non-default sort goes to the API — the default is the list's own order.
  const sortParam = sort === 'newest' ? undefined : sort;
  const pageSize = QUEUE_LOG_DEFAULT_PAGE_SIZE;
  const [detail, setDetail] = useState<{ direction: QueueLogDirection; id: string } | null>(null);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const overviewQ = useGetQueueOverviewQuery(undefined, { pollingInterval: REFRESH_MS });
  const logQ = useGetQueueLogsQuery(
    {
      direction,
      status,
      source,
      search,
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
      sort: sortParam,
      page,
      pageSize,
    },
    { pollingInterval: REFRESH_MS },
  );

  const rows = logQ.data?.rows ?? [];
  const total = logQ.data?.total ?? 0;
  const totalPages = Math.max(logQ.data?.totalPages ?? 1, 1);
  // The pager stays, disabled, while there's nothing to page.
  const pagerEmpty = logQ.isLoading || logQ.isError || rows.length === 0;
  const statusOptions = direction === 'all' ? ALL_STATUSES : STATUSES_BY_DIRECTION[direction];
  const hasActiveFilters =
    Boolean(search) ||
    direction !== 'all' ||
    status !== 'all' ||
    source !== 'all' ||
    Boolean(fromDate) ||
    Boolean(toDate);

  return (
    // Fills <main>'s height: the header, cards and banner stay put, and only
    // the Message activity table scrolls (inside its card).
    <div className="flex h-full flex-col">
      <PageHeader
        title="Queue log"
        description="Monitor message flow between Business Manager and ATS Funnl in real time."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Queue log' },
        ]}
        actions={
          <Button
            variant="outline"
            onClick={() => {
              void overviewQ.refetch();
              void logQ.refetch();
            }}
          >
            <RefreshCw className={cn('h-4 w-4', overviewQ.isFetching && 'animate-spin')} />
            Refresh data
          </Button>
        }
      />

      <QueueMetricCards overview={overviewQ.data} isLoading={overviewQ.isLoading} />
      {overviewQ.data ? <QueueFlowCards reading={overviewQ.data.reading} /> : null}
      {overviewQ.data ? (
        <PollerBanner pollers={overviewQ.data.pollers ?? []} updatedAt={overviewQ.data.generatedAt} />
      ) : null}

      <Card className="flex min-h-[320px] flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-start justify-between gap-4 px-5 pb-4 pt-5">
          <div>
            <h2 className="text-base font-semibold">Message activity</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Inspect queue events, background jobs and delivery outcomes.
            </p>
          </div>
          <div className="whitespace-nowrap pt-1 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{total.toLocaleString()}</span> total events
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-y bg-muted/30 px-5 py-3">
          <div className="relative w-full sm:w-[260px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
              placeholder="Search event, job or message ID"
              className="h-9 bg-background pl-9"
              aria-label="Search the queue log"
            />
          </div>

          <Select
            value={direction}
            onValueChange={(v) => {
              setDirection(v as QueueLogDirection | 'all');
              setStatus('all');
              setPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-[170px] bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All directions</SelectItem>
              {(Object.keys(DIRECTION_LABEL) as QueueLogDirection[]).map((d) => (
                <SelectItem key={d} value={d}>
                  {DIRECTION_LABEL[d]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={status}
            onValueChange={resetToFirstPage((v: string) => setStatus(v as QueueLogStatus | 'all'))}
          >
            <SelectTrigger className="h-9 w-[150px] bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {statusOptions.map((s) => (
                <SelectItem key={s} value={s}>
                  {titleCase(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <SourceFilterSelect
            value={source}
            onChange={resetToFirstPage(setSource)}
            sources={QUEUE_LOG_SOURCES}
          />

          <DateRangeFilter
            fromDate={fromDate}
            toDate={toDate}
            onChange={(from, to) => {
              setFromDate(from);
              setToDate(to);
              setPage(1);
            }}
          />

          {hasActiveFilters ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch('');
                setDirection('all');
                setStatus('all');
                setSource('all');
                setFromDate('');
                setToDate('');
                setPage(1);
              }}
            >
              Clear
            </Button>
          ) : null}

          <div className="ml-auto">
            <SortSelect value={sort} onChange={resetToFirstPage(setSort)} options={LOG_SORTS} />
          </div>
        </div>

        <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
          <DataTable
            className="table-fixed"
            header={
              <TableRow>
                <TableHead className="w-[14%] pl-5 text-[11px] uppercase tracking-wide">Date &amp; time</TableHead>
                <TableHead className="w-[13%] text-[11px] uppercase tracking-wide">Direction</TableHead>
                <TableHead className="w-[13%] text-[11px] uppercase tracking-wide">Source</TableHead>
                <TableHead className="w-[17%] text-[11px] uppercase tracking-wide">Event / job</TableHead>
                <TableHead className="w-[13%] text-[11px] uppercase tracking-wide">Status</TableHead>
                <TableHead className="w-[9%] text-[11px] uppercase tracking-wide">Attempts</TableHead>
                <TableHead className="w-[15%] text-[11px] uppercase tracking-wide">Message ID</TableHead>
                <TableHead className="w-[6%] pr-5 text-right text-[11px] uppercase tracking-wide">
                  <span className="sr-only">View</span>
                </TableHead>
              </TableRow>
            }
            isLoading={logQ.isLoading}
            isError={logQ.isError}
            errorState={<TableError entity="queue log" onRetry={() => logQ.refetch()} />}
            isEmpty={rows.length === 0}
            emptyState={<TableEmpty entity="queue messages" filtered={hasActiveFilters} />}
            wrapperClassName="h-full"
            hideScrollbar={false}
          >
            {rows.map((entry) => (
              <QueueLogRow
                key={`${entry.direction}-${entry.id}`}
                entry={entry}
                onView={() => setDetail({ direction: entry.direction, id: entry.id })}
              />
            ))}
          </DataTable>
        </CardContent>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t px-5 py-3 text-xs text-muted-foreground">
          <span>
            Showing <span className="font-semibold text-foreground">{pagerEmpty ? 0 : rows.length}</span> of{' '}
            <span className="font-semibold text-foreground">{(pagerEmpty ? 0 : total).toLocaleString()}</span> events
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pagerEmpty || page <= 1}
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </Button>
            <span className="px-1">
              Page {pagerEmpty ? 1 : page} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={pagerEmpty || page >= totalPages}
              onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </Card>

      <QueueLogDetailDialog
        target={detail}
        onOpenChange={(open) => {
          if (!open) setDetail(null);
        }}
      />
    </div>
  );
}

/** The six headline numbers, each with an icon tile and a dotted note. */
const LOADING_METRICS: { label: string; icon: LucideIcon }[] = [
  { label: 'ATS Funnl → BM', icon: Database },
  { label: 'BM → ATS Funnl', icon: Clock },
  { label: 'Pending dispatch', icon: ChevronUp },
  { label: 'Sent in last 24h', icon: ChevronUp },
  { label: 'Requests in last 24h', icon: ChevronDown },
  { label: 'Jobs finished in 24h', icon: Activity },
];

function QueueMetricCards({
  overview,
  isLoading,
}: {
  overview: QueueLogOverview | undefined;
  isLoading: boolean;
}) {
  if (isLoading || !overview) {
    // Each card's own label and icon while the numbers load.
    return (
      <div className="mb-4 grid shrink-0 grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
        {LOADING_METRICS.map(({ label, icon: Icon }) => (
          <Card key={label}>
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {label}
                </div>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <Skeleton className="mt-2 h-8 w-16" />
              <Skeleton className="mt-2 h-3 w-24" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }
  const queue = (key: QueueCounts['key']) => overview.queues.find((q) => q.key === key);
  const pending = overview.outbound.pending + overview.outbound.retrying;
  const requests = overview.inbound.applied24h + overview.inbound.rejected24h;
  const failedJobs = overview.jobs.failed24h + overview.jobs.dead24h;

  return (
    <div className="mb-4 grid shrink-0 grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
      <QueueDepthCard label="ATS Funnl → BM" icon={Database} queue={queue('ATS_FUNNL_TO_BM')} />
      <QueueDepthCard label="BM → ATS Funnl" icon={Clock} queue={queue('BM_TO_ATS_FUNNL')} />
      <MetricCard
        label="Pending dispatch"
        value={pending}
        icon={ChevronUp}
        iconTone="neutral"
        note={
          overview.outbound.retrying > 0
            ? `${overview.outbound.pending} waiting · ${overview.outbound.retrying} retrying`
            : pending > 0
              ? `${pending} waiting to be sent`
              : 'Nothing waiting'
        }
        noteTone={overview.outbound.retrying > 0 ? 'bad' : pending > 0 ? 'waiting' : 'neutral'}
      />
      <MetricCard
        label="Sent in last 24h"
        value={overview.outbound.sent24h}
        icon={ChevronUp}
        iconTone="good"
        note={
          overview.outbound.lastSentAt
            ? `Last sent ${formatDateTime(overview.outbound.lastSentAt, { short: true })}`
            : 'Nothing sent yet'
        }
        noteTone="good"
      />
      <MetricCard
        label="Requests in last 24h"
        value={requests}
        icon={ChevronDown}
        iconTone="good"
        note={`${overview.inbound.applied24h} applied · ${overview.inbound.rejected24h} rejected`}
        noteTone={overview.inbound.rejected24h > 0 ? 'bad' : 'good'}
      />
      <MetricCard
        label="Jobs finished in 24h"
        value={overview.jobs.succeeded24h}
        icon={Activity}
        iconTone={failedJobs > 0 ? 'bad' : 'good'}
        note={`${failedJobs} failed${overview.jobs.running > 0 ? ` · ${overview.jobs.running} running` : ''} · ${
          overview.jobs.queued
        } queued`}
        noteTone={failedJobs > 0 ? 'bad' : 'good'}
      />
    </div>
  );
}

function MetricCard({
  label,
  value,
  icon: Icon,
  iconTone,
  note,
  noteTone,
}: {
  label: string;
  value: number | string;
  icon: LucideIcon;
  iconTone: Tone;
  note: string;
  noteTone: Tone;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
          <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-md', ICON_TILE_CLASS[iconTone])}>
            <Icon className="h-4 w-4" />
          </span>
        </div>
        <div className="mt-2 text-2xl font-semibold tabular-nums">
          {typeof value === 'number' ? value.toLocaleString() : value}
        </div>
        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOT_CLASS[noteTone])} />
          <span className="truncate" title={note}>
            {note}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function QueueDepthCard({
  label,
  icon,
  queue,
}: {
  label: string;
  icon: LucideIcon;
  queue: QueueCounts | undefined;
}) {
  if (!queue) {
    return <MetricCard label={label} value="—" icon={icon} iconTone="neutral" note="Queue not configured" noteTone="neutral" />;
  }
  if (queue.error !== null || queue.waiting === null) {
    return (
      <MetricCard
        label={label}
        value="—"
        icon={icon}
        iconTone="bad"
        note="Counts unavailable (AWS permission?)"
        noteTone="bad"
      />
    );
  }
  const busy = queue.waiting > 0 || (queue.inFlight ?? 0) > 0;
  return (
    <MetricCard
      label={label}
      value={queue.waiting}
      icon={icon}
      iconTone={busy ? 'waiting' : 'neutral'}
      note={
        !busy
          ? 'Queue is clear'
          : `Waiting to be processed${(queue.inFlight ?? 0) > 0 ? ` · ${queue.inFlight} in progress` : ''}`
      }
      noteTone={busy ? 'waiting' : 'neutral'}
    />
  );
}

/**
 * Processed vs remaining on each queue. BM's figures are exact (BM reads its
 * own queue); ATS Funnl's "processed" are the messages it acknowledged
 * (MESSAGES_ACKNOWLEDGED), since AWS doesn't say who read a message.
 */
function QueueFlowCards({ reading }: { reading: QueueLogOverview['reading'] }) {
  const { bm, atsFunnl } = reading;
  return (
    <div className="mb-4 grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-2">
      <QueueFlowCard
        title="Inbound queue"
        subtitle="ATS Funnl → Business Manager"
        icon={ChevronDown}
        tone="good"
        queue={bm.queue}
        processed={bm.readTotal}
        remaining={bm.remaining}
        footLeft={`${bm.jobsTotal.toLocaleString()} BM jobs · ${bm.requestsTotal.toLocaleString()} ATS Funnl ${
          bm.requestsTotal === 1 ? 'request' : 'requests'
        }`}
        footRight={`${(bm.read24h ?? 0).toLocaleString()} processed in the last 24 hours`}
      />
      <QueueFlowCard
        title="Outbound queue"
        subtitle="Business Manager → ATS Funnl"
        icon={ChevronUp}
        tone="info"
        queue={atsFunnl.queue}
        processed={atsFunnl.readTotal}
        remaining={atsFunnl.remaining}
        footLeft={`${atsFunnl.sentTotal.toLocaleString()} sent by BM · ${(atsFunnl.readTotal ?? 0).toLocaleString()} acknowledged`}
        footRight={
          atsFunnl.remaining === null
            ? 'Remaining unknown — AWS counts unavailable'
            : `${atsFunnl.remaining.toLocaleString()} ${atsFunnl.remaining === 1 ? 'message' : 'messages'} waiting for ATS Funnl`
        }
      />
    </div>
  );
}

function QueueFlowCard({
  title,
  subtitle,
  icon: Icon,
  tone,
  queue,
  processed,
  remaining,
  footLeft,
  footRight,
}: {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  tone: 'good' | 'info';
  queue: string | null;
  processed: number | null;
  remaining: number | null;
  footLeft: string;
  footRight: string;
}) {
  const attention = queue !== null && (remaining === null || remaining > 0);
  const totalCount = (processed ?? 0) + (remaining ?? 0);
  const processedPct = totalCount > 0 ? ((processed ?? 0) / totalCount) * 100 : queue !== null ? 100 : 0;
  const remainingPct = totalCount > 0 ? ((remaining ?? 0) / totalCount) * 100 : 0;
  const barClass = tone === 'good' ? 'bg-emerald-500' : 'bg-blue-600';

  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', ICON_TILE_CLASS[tone])}>
              <Icon className="h-5 w-5" />
            </span>
            <div>
              <div className="text-sm font-semibold">{title}</div>
              <div className="text-[11px] text-muted-foreground">{subtitle}</div>
            </div>
          </div>
          <span className="truncate font-mono text-[10px] text-rose-500 dark:text-rose-400" title={queue ?? undefined}>
            {queue ?? 'Not configured'}
          </span>
        </div>

        <div className="mt-4 flex items-end justify-between gap-4">
          <div className="flex items-end gap-10">
            <div>
              <div className="text-2xl font-semibold tabular-nums">{processed?.toLocaleString() ?? '—'}</div>
              <div className="text-[11px] text-muted-foreground">Messages processed</div>
            </div>
            <div>
              <div
                className={cn(
                  'text-2xl font-semibold tabular-nums',
                  remaining !== null && remaining > 0 && 'text-amber-500',
                )}
              >
                {remaining?.toLocaleString() ?? '—'}
              </div>
              <div className="text-[11px] text-muted-foreground">Remaining</div>
            </div>
          </div>
          {queue !== null ? (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide',
                attention ? PILL_CLASS.waiting : PILL_CLASS.good,
              )}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full', attention ? DOT_CLASS.waiting : DOT_CLASS.good)} />
              {attention ? 'Attention' : 'Healthy'}
            </span>
          ) : null}
        </div>

        <div
          className="mt-4 flex h-1.5 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label={`${title}: ${Math.round(processedPct)}% processed`}
          aria-valuenow={Math.round(processedPct)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className={cn('h-full', barClass)} style={{ width: `${processedPct}%` }} />
          {remainingPct > 0 ? <div className="h-full bg-amber-400" style={{ width: `${remainingPct}%` }} /> : null}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span>{footLeft}</span>
          <span className={cn(tone === 'good' ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400')}>
            {footRight}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

const POLLER_LABEL: Record<string, string> = {
  'job-queue': 'BM job worker',
  'ats-funnl-inbound': 'ATS Funnl inbound consumer',
};

/**
 * The server's SQS pollers, in one banner: green while polling, red while
 * polls fail (with the error and the next retry), grey once stopped. Each
 * failure streak, recovery, start and stop is also in the Error / Audit Log.
 */
function PollerBanner({ pollers, updatedAt }: { pollers: QueuePoller[]; updatedAt: string }) {
  const failing = pollers.some((p) => p.running && p.consecutiveFailures > 0);
  const stopped = pollers.length > 0 && pollers.every((p) => !p.running);
  const tone = failing
    ? 'border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/40'
    : stopped || pollers.length === 0
      ? 'border-border bg-muted/40'
      : 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/40';

  return (
    <div className={cn('mb-4 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3', tone)}>
      <div className="flex flex-col gap-1.5">
        {pollers.length === 0 ? (
          <span className="text-xs text-muted-foreground">No SQS poller is running on this server.</span>
        ) : (
          pollers.map((poller) => <PollerLine key={poller.name} poller={poller} />)
        )}
      </div>
      <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
        Updated {formatDateTime(updatedAt, { short: true, seconds: true })} · refreshes every 15 seconds
      </span>
    </div>
  );
}

function PollerLine({ poller }: { poller: QueuePoller }) {
  const failing = poller.running && poller.consecutiveFailures > 0;
  const name = POLLER_LABEL[poller.name] ?? poller.name;
  const dot = !poller.running ? DOT_CLASS.neutral : failing ? DOT_CLASS.bad : DOT_CLASS.good;
  const ring = !poller.running ? 'ring-muted' : failing ? 'ring-red-100 dark:ring-red-900' : 'ring-emerald-100 dark:ring-emerald-900';

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" title={failing ? (poller.lastError ?? undefined) : undefined}>
      <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full ring-4', dot, ring)} />
      <span>
        <span className="font-semibold">{name}</span>{' '}
        {!poller.running
          ? `stopped${poller.stoppedAt ? ` ${formatDateTime(poller.stoppedAt, { short: true, seconds: true })}` : ''}`
          : failing
            ? `can't reach its queue — ${poller.consecutiveFailures} failed poll(s) in a row${
                poller.nextRetryAt ? `, next try ${formatDateTime(poller.nextRetryAt, { short: true, seconds: true })}` : ''
              }`
            : 'is online and polling'}
      </span>
      {poller.queue ? (
        <span className="rounded bg-background/70 px-1.5 py-0.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
          {poller.queue}
        </span>
      ) : null}
      {failing && poller.lastError ? (
        <span
          className="w-full truncate pl-[18px] text-[11px] text-red-700 dark:text-red-300"
          title={poller.lastError ?? undefined}
        >
          {poller.lastError}
        </span>
      ) : null}
    </div>
  );
}

/** The "Date range" button: from / to dates in a popover. */
function DateRangeFilter({
  fromDate,
  toDate,
  onChange,
}: {
  fromDate: string;
  toDate: string;
  onChange: (from: string, to: string) => void;
}) {
  const label =
    fromDate || toDate
      ? `${fromDate ? formatDate(fromDate) : '…'} – ${toDate ? formatDate(toDate) : '…'}`
      : 'Date range';
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 bg-background font-normal">
          <CalendarDays className="h-4 w-4" />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[260px] space-y-3">
        <label className="block space-y-1 text-xs font-medium">
          From
          <Input type="date" value={fromDate} onChange={(e) => onChange(e.target.value, toDate)} className="h-9" />
        </label>
        <label className="block space-y-1 text-xs font-medium">
          To
          <Input type="date" value={toDate} onChange={(e) => onChange(fromDate, e.target.value)} className="h-9" />
        </label>
        {fromDate || toDate ? (
          <Button variant="ghost" size="sm" className="w-full" onClick={() => onChange('', '')}>
            Clear dates
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function StatusPill({ status, title }: { status: QueueLogStatus; title?: string }) {
  const tone = STATUS_TONE[status];
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold', PILL_CLASS[tone])}
      title={title}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', DOT_CLASS[tone])} />
      {titleCase(status)}
    </span>
  );
}

function QueueLogRow({ entry, onView }: { entry: QueueLogEntry; onView: () => void }) {
  const { label, icon: DirectionIcon } = DIRECTION_SHORT[entry.direction];
  return (
    <TableRow>
      <TableCell className="whitespace-nowrap pl-5">
        <div className="text-[13px] font-medium">{formatDate(entry.occurredAt)}</div>
        {isTimeShown() && <div className="text-[11px] text-muted-foreground">{formatTime(entry.occurredAt, { seconds: true })}</div>}
      </TableCell>
      <TableCell>
        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium" title={DIRECTION_LABEL[entry.direction]}>
          <DirectionIcon className="h-3.5 w-3.5 text-muted-foreground" />
          {label}
        </span>
      </TableCell>
      <TableCell>
        <SourceWithAuthor source={entry.source} author={entry.author} />
      </TableCell>
      <TableCell className="max-w-[240px]">
        <div className="truncate font-mono text-[12px]" title={entry.type}>
          {entry.type}
        </div>
      </TableCell>
      <TableCell>
        <StatusPill status={entry.status} title={entry.error ?? undefined} />
      </TableCell>
      <TableCell className="text-[13px] tabular-nums">{entry.attempts}</TableCell>
      <TableCell className="max-w-[200px]">
        <div className="truncate font-mono text-[11px] text-muted-foreground" title={entry.reference}>
          {entry.reference}
        </div>
      </TableCell>
      <TableCell className="pr-5 text-right">
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onView} aria-label="View queue log entry">
          <Eye className="h-4 w-4" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

function QueueLogDetailDialog({
  target,
  onOpenChange,
}: {
  target: { direction: QueueLogDirection; id: string } | null;
  onOpenChange: (open: boolean) => void;
}) {
  const detailQ = useGetQueueLogEntryQuery(target ?? { direction: 'JOB', id: '' }, {
    skip: target === null,
  });
  const entry = detailQ.data;
  const { payload, ...details } = entry?.details ?? {};

  return (
    <Dialog open={target !== null} onOpenChange={onOpenChange}>
      <DialogContent className={LOG_DETAIL_DIALOG_CLASS}>
        <DialogHeader>
          <DialogTitle>Queue log entry</DialogTitle>
        </DialogHeader>
        {detailQ.isLoading ? (
          <Skeleton className="h-40" />
        ) : entry ? (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
            <dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              <DetailRow label="Direction" value={DIRECTION_LABEL[entry.direction]} />
              <DetailRow label="Status" value={<StatusPill status={entry.status} />} />
              <div className="sm:col-span-2">
                <DetailRow label="Event / Job" value={entry.type} mono />
              </div>
              <div className="sm:col-span-2">
                <DetailRow label="Event / Message id" value={entry.reference} mono />
              </div>
              <DetailRow
                label="Received / Queued"
                value={formatDateTime(entry.occurredAt, { seconds: true })}
              />
              <DetailRow
                label="Finished / Sent"
                value={
                  entry.finishedAt
                    ? formatDateTime(entry.finishedAt, { seconds: true })
                    : '—'
                }
              />
              <DetailRow label="Attempts" value={entry.attempts} />
              <DetailRow label="Duration" value={entry.durationMs !== null ? `${entry.durationMs} ms` : '—'} />
            </dl>
            {entry.error ? <LogPayloadSection title="Error" value={entry.error} tone="error" /> : null}
            {payload !== undefined ? <LogPayloadSection title="Message sent" value={payload} /> : null}
            <LogPayloadSection title="Details" value={details} />
          </div>
        ) : (
          <p className="text-sm text-destructive">Could not load this entry.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DetailRow({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-xs font-semibold uppercase text-muted-foreground">{label}</dt>
      <dd className={`break-all text-right ${mono ? 'font-mono text-[12px]' : ''}`}>{value}</dd>
    </div>
  );
}
