import { Eye, RefreshCw } from 'lucide-react';
import { useState } from 'react';

import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { FilterBar } from '@/components/FilterBar';
import { SourceWithAuthor } from '@/components/SourceWithAuthor';
import { SourceFilterSelect } from '@/components/SourceFilterSelect';
import { QUEUE_LOG_SOURCES, type ChangeSource } from '@/lib/changeSource';
import { LOG_DETAIL_DIALOG_CLASS, LogPayloadSection } from '@/components/LogPayloadSection';
import { PageHeader } from '@/components/PageHeader';
import { PaginationFooter } from '@/components/PaginationFooter';
import { StatCard } from '@/components/StatCard';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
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
  QUEUE_LOG_PAGE_SIZE_OPTIONS,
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
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

/** The counts and the log refresh on their own, so the page stays live. */
const REFRESH_MS = 15_000;

const DIRECTION_LABEL: Record<QueueLogDirection, string> = {
  INBOUND: 'ATS Funnl → BM',
  OUTBOUND: 'BM → ATS Funnl',
  JOB: 'BM job',
};

const STATUSES_BY_DIRECTION: Record<QueueLogDirection, QueueLogStatus[]> = {
  INBOUND: ['APPLIED', 'REJECTED'],
  OUTBOUND: ['PENDING', 'RETRYING', 'SENT', 'READ'],
  JOB: ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'DEAD'],
};
const ALL_STATUSES = Object.values(STATUSES_BY_DIRECTION).flat();

const STATUS_TONE: Record<QueueLogStatus, 'good' | 'waiting' | 'bad'> = {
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

const TONE_CLASS = {
  good: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  waiting: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  bad: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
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
  const [pageSize, setPageSize] = useState(QUEUE_LOG_DEFAULT_PAGE_SIZE);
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
      page,
      pageSize,
    },
    { pollingInterval: REFRESH_MS },
  );

  const rows = logQ.data?.rows ?? [];
  const statusOptions = direction === 'all' ? ALL_STATUSES : STATUSES_BY_DIRECTION[direction];
  const hasActiveFilters =
    Boolean(search) ||
    direction !== 'all' ||
    status !== 'all' ||
    source !== 'all' ||
    Boolean(fromDate) ||
    Boolean(toDate);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Queue log"
        description="The two AWS SQS queues between BM and ATS Funnl: what is waiting in them now, and every message BM handled — ATS Funnl's requests, the events BM sent ATS Funnl, and BM's own background jobs."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Queue Log' },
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
            Refresh
          </Button>
        }
      />

      <QueueOverviewCards overview={overviewQ.data} isLoading={overviewQ.isLoading} />
      {overviewQ.data ? <QueueReadingCards reading={overviewQ.data.reading} /> : null}
      {overviewQ.data ? <QueuePollerStatus pollers={overviewQ.data.pollers ?? []} /> : null}
      {overviewQ.data ? (
        <p className="-mt-3 mb-3 text-xs text-muted-foreground">
          Queue counts from AWS (approximate) · updated{' '}
          {formatDate(overviewQ.data.generatedAt, 'hh:mm:ss a')} · refreshes every 15 seconds
        </p>
      ) : null}

      <Card className="mb-4 shrink-0">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search event type, job, event / message id…',
              width: 'w-[280px]',
            }}
            filters={
              <>
                <Select
                  value={direction}
                  onValueChange={(v) => {
                    setDirection(v as QueueLogDirection | 'all');
                    setStatus('all');
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-[180px]">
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
                  <SelectTrigger className="w-[150px]">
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

                <div className="flex items-center gap-1">
                  <Input
                    type="date"
                    value={fromDate}
                    onChange={(e) => resetToFirstPage(setFromDate)(e.target.value)}
                    className="h-9 w-[150px]"
                    aria-label="From date"
                  />
                  <span className="text-xs text-muted-foreground">→</span>
                  <Input
                    type="date"
                    value={toDate}
                    onChange={(e) => resetToFirstPage(setToDate)(e.target.value)}
                    className="h-9 w-[150px]"
                    aria-label="To date"
                  />
                </div>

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
              </>
            }
          />
        </CardContent>
      </Card>

      <Card className="flex min-h-0 flex-1 flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            className="table-fixed"
            header={
              <TableRow>
                <TableHead className="w-[13%]">Date / Time</TableHead>
                <TableHead className="w-[12%]">Direction</TableHead>
                <TableHead className="w-[12%]">Source</TableHead>
                <TableHead className="w-[16%]">Event / Job</TableHead>
                <TableHead className="w-[9%]">Status</TableHead>
                <TableHead className="w-[6%]">Attempts</TableHead>
                <TableHead className="w-[12%]">Event / Message id</TableHead>
                <TableHead className="w-[16%]">Error</TableHead>
                <TableHead className="w-[6%] text-right">View</TableHead>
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
        {!logQ.isLoading && !logQ.isError && rows.length > 0 ? (
          <PaginationFooter
            page={page}
            totalPages={logQ.data?.totalPages ?? 1}
            total={logQ.data?.total ?? 0}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={resetToFirstPage(setPageSize)}
            pageSizeOptions={QUEUE_LOG_PAGE_SIZE_OPTIONS}
          />
        ) : null}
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

function QueueOverviewCards({
  overview,
  isLoading,
}: {
  overview: QueueLogOverview | undefined;
  isLoading: boolean;
}) {
  if (isLoading || !overview) {
    return (
      <div className="mb-5 grid shrink-0 grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-[112px]" />
        ))}
      </div>
    );
  }
  const queue = (key: QueueCounts['key']) => overview.queues.find((q) => q.key === key);
  const inbound = queue('ATS_FUNNL_TO_BM');
  const outbound = queue('BM_TO_ATS_FUNNL');
  const notSent = overview.outbound.pending + overview.outbound.retrying;

  return (
    <div className="mb-5 grid shrink-0 grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
      <QueueCountCard title="In queue: ATS Funnl → BM" queue={inbound} waitingFor="BM" />
      <QueueCountCard title="In queue: BM → ATS Funnl" queue={outbound} waitingFor="ATS Funnl" />
      <StatCard
        label="Not yet sent to ATS Funnl"
        value={notSent.toString()}
        changeLabel={
          overview.outbound.retrying > 0
            ? `${overview.outbound.retrying} retrying after an error`
            : 'Waiting in BM to be sent'
        }
        changeDirection={overview.outbound.retrying > 0 ? 'down' : notSent > 0 ? 'warning' : 'flat'}
      />
      <StatCard
        label="Sent to ATS Funnl (24h)"
        value={overview.outbound.sent24h.toString()}
        changeLabel={
          overview.outbound.lastSentAt
            ? `Last ${formatDate(overview.outbound.lastSentAt, 'hh:mm a')}`
            : 'Nothing sent yet'
        }
        changeDirection="up"
      />
      <StatCard
        label="ATS Funnl requests (24h)"
        value={(overview.inbound.applied24h + overview.inbound.rejected24h).toString()}
        changeLabel={`${overview.inbound.applied24h} applied · ${overview.inbound.rejected24h} rejected`}
        changeDirection={overview.inbound.rejected24h > 0 ? 'warning' : 'up'}
      />
      <StatCard
        label="BM jobs finished (24h)"
        value={overview.jobs.succeeded24h.toString()}
        changeLabel={`${overview.jobs.failed24h + overview.jobs.dead24h} failed · ${
          overview.jobs.running
        } running · ${overview.jobs.queued} queued`}
        changeDirection={overview.jobs.dead24h > 0 || overview.jobs.failing > 0 ? 'down' : 'up'}
      />
    </div>
  );
}

/**
 * Read vs remaining on each side's queue. BM's figures are exact (BM reads
 * its own queue); ATS Funnl's are the messages it acknowledged
 * (MESSAGES_ACKNOWLEDGED), since AWS doesn't say who read a message.
 */
function QueueReadingCards({ reading }: { reading: QueueLogOverview['reading'] }) {
  const { bm, atsFunnl } = reading;
  return (
    <div className="mb-5 grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-2">
      <QueueReadingCard
        title="BM's queue — ATS Funnl → BM (BM reads)"
        queue={bm.queue}
        read={bm.readTotal}
        remaining={bm.remaining}
        readLabel="Read by BM"
        details={[
          `${bm.requestsTotal.toLocaleString()} ATS Funnl requests · ${bm.jobsTotal.toLocaleString()} BM jobs`,
          `Last 24h: ${(bm.read24h ?? 0).toLocaleString()} read (${bm.requests24h} requests · ${bm.jobs24h} jobs)`,
          remainingText(bm.waiting, bm.inFlight, 'BM'),
        ]}
      />
      <QueueReadingCard
        title="ATS Funnl's queue — BM → ATS Funnl (ATS Funnl reads)"
        queue={atsFunnl.queue}
        read={atsFunnl.readTotal}
        remaining={atsFunnl.remaining}
        readLabel="Read by ATS Funnl"
        details={[
          `${atsFunnl.sentTotal.toLocaleString()} sent by BM · ${atsFunnl.sent24h.toLocaleString()} in the last 24h`,
          `Last 24h: ${(atsFunnl.read24h ?? 0).toLocaleString()} acknowledged as read${
            atsFunnl.estimatedReadTotal !== null
              ? ` · ≈ ${atsFunnl.estimatedReadTotal.toLocaleString()} gone from the queue (sent − remaining)`
              : ''
          }`,
          remainingText(atsFunnl.waiting, atsFunnl.inFlight, 'ATS Funnl'),
          'Read = messages ATS Funnl confirmed reading and deleting (MESSAGES_ACKNOWLEDGED).',
        ]}
      />
    </div>
  );
}

const POLLER_LABEL: Record<string, string> = {
  'job-queue': 'BM job worker',
  'ats-funnl-inbound': 'ATS Funnl inbound consumer',
};

/**
 * The server's SQS pollers: green while polling, red while polls fail (with
 * the error and the next retry), grey once stopped. Each failure streak,
 * recovery, start and stop is also in the Error / Audit Log.
 */
function QueuePollerStatus({ pollers }: { pollers: QueuePoller[] }) {
  if (pollers.length === 0) return null;
  return (
    <div className="mb-4 flex shrink-0 flex-wrap gap-2">
      {pollers.map((poller) => {
        const failing = poller.running && poller.consecutiveFailures > 0;
        const tone = !poller.running
          ? 'border-muted bg-muted/40 text-muted-foreground'
          : failing
            ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300'
            : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300';
        const state = !poller.running
          ? `stopped${poller.stoppedAt ? ` ${formatDate(poller.stoppedAt, 'hh:mm:ss a')}` : ''}`
          : failing
            ? `${poller.consecutiveFailures} failed poll(s) in a row${
                poller.nextRetryAt ? ` · next try ${formatDate(poller.nextRetryAt, 'hh:mm:ss a')}` : ''
              }`
            : `polling${poller.lastPollAt ? ` · last ${formatDate(poller.lastPollAt, 'hh:mm:ss a')}` : ''}`;
        return (
          <div
            key={poller.name}
            className={cn('max-w-full rounded-md border px-3 py-1.5 text-xs', tone)}
            title={failing && poller.lastError ? poller.lastError : undefined}
          >
            <span className="font-semibold">{POLLER_LABEL[poller.name] ?? poller.name}</span>
            {poller.queue ? <span className="opacity-80"> · {poller.queue}</span> : null}
            <span> — {state}</span>
            {failing && poller.lastError ? (
              <div className="mt-0.5 truncate opacity-90">{poller.lastError}</div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function remainingText(waiting: number | null, inFlight: number | null, reader: string): string {
  if (waiting === null) return 'Remaining unknown — AWS counts unavailable';
  return `Remaining: ${waiting} waiting for ${reader} · ${inFlight ?? 0} being read now`;
}

function QueueReadingCard({
  title,
  queue,
  read,
  remaining,
  readLabel,
  details,
}: {
  title: string;
  queue: string | null;
  read: number | null;
  remaining: number | null;
  readLabel: string;
  details: string[];
}) {
  if (queue === null) {
    return (
      <Card>
        <CardContent className="p-5">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
          <div className="mt-2 text-sm text-muted-foreground">Queue not configured</div>
        </CardContent>
      </Card>
    );
  }
  const total = (read ?? 0) + (remaining ?? 0);
  const percent = read !== null && total > 0 ? Math.round((read / total) * 100) : null;
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
          <span className="truncate font-mono text-[11px] text-muted-foreground" title={queue}>
            {queue}
          </span>
        </div>
        <div className="mt-3 flex items-end gap-8">
          <div>
            <div className="text-2xl font-semibold tabular-nums">{read?.toLocaleString() ?? '—'}</div>
            <div className="text-xs text-muted-foreground">{readLabel}</div>
          </div>
          <div>
            <div
              className={cn(
                'text-2xl font-semibold tabular-nums',
                remaining !== null && remaining > 0 && 'text-amber-600 dark:text-amber-400',
              )}
            >
              {remaining?.toLocaleString() ?? '—'}
            </div>
            <div className="text-xs text-muted-foreground">Remaining on the queue</div>
          </div>
        </div>
        <div
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label={`${readLabel}: ${percent ?? 0}%`}
          aria-valuenow={percent ?? 0}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${percent ?? 0}%` }} />
        </div>
        <ul className="mt-3 space-y-0.5 text-xs text-muted-foreground">
          {details.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function QueueCountCard({
  title,
  queue,
  waitingFor,
}: {
  title: string;
  queue: QueueCounts | undefined;
  waitingFor: string;
}) {
  if (!queue) {
    return <StatCard label={title} value="—" changeLabel="Queue not configured" />;
  }
  if (queue.error !== null || queue.waiting === null) {
    return (
      <StatCard
        label={title}
        value="—"
        changeLabel="Counts unavailable (AWS permission?)"
        changeDirection="warning"
      />
    );
  }
  return (
    <StatCard
      label={title}
      value={queue.waiting.toString()}
      changeLabel={`waiting for ${waitingFor} · ${queue.inFlight ?? 0} in progress`}
      changeDirection={queue.waiting > 0 ? 'warning' : 'flat'}
    />
  );
}

function StatusPill({ status }: { status: QueueLogStatus }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold',
        TONE_CLASS[STATUS_TONE[status]],
      )}
    >
      {titleCase(status)}
    </span>
  );
}

function QueueLogRow({ entry, onView }: { entry: QueueLogEntry; onView: () => void }) {
  return (
    <TableRow>
      <TableCell className="whitespace-nowrap text-muted-foreground">
        <div className="text-[13px]">{formatDate(entry.occurredAt)}</div>
        <div className="text-[11px]">{formatDate(entry.occurredAt, 'hh:mm:ss a')}</div>
      </TableCell>
      <TableCell className="text-[13px] font-medium">{DIRECTION_LABEL[entry.direction]}</TableCell>
      <TableCell>
        <SourceWithAuthor source={entry.source} author={entry.author} />
      </TableCell>
      <TableCell className="max-w-[240px]">
        <div className="truncate font-mono text-[12px]" title={entry.type}>
          {entry.type}
        </div>
      </TableCell>
      <TableCell>
        <StatusPill status={entry.status} />
      </TableCell>
      <TableCell className="text-[13px]">{entry.attempts}</TableCell>
      <TableCell className="max-w-[200px]">
        <div className="truncate font-mono text-[11px] text-muted-foreground" title={entry.reference}>
          {entry.reference}
        </div>
      </TableCell>
      <TableCell className="max-w-[220px]">
        {entry.error ? (
          <div className="truncate text-[12px] font-medium text-destructive" title={entry.error}>
            {entry.error}
          </div>
        ) : (
          <EmptyValue />
        )}
      </TableCell>
      <TableCell className="text-right">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={onView}
          aria-label="View queue log entry"
        >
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
                value={`${formatDate(entry.occurredAt)} ${formatDate(entry.occurredAt, 'hh:mm:ss a')}`}
              />
              <DetailRow
                label="Finished / Sent"
                value={
                  entry.finishedAt
                    ? `${formatDate(entry.finishedAt)} ${formatDate(entry.finishedAt, 'hh:mm:ss a')}`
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
