import { Activity, AlertTriangle, CheckCircle2, Clock, Download, Monitor, Search } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { DataTable } from '@/components/DataTable';
import { HttpStatusBadge } from '@/components/HttpStatusBadge';
import { PaginationFooter } from '@/components/PaginationFooter';
import { SourceBadge } from '@/components/SourceBadge';
import { SourceFilterSelect } from '@/components/SourceFilterSelect';
import { TableError } from '@/components/TableStates';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import {
  apiErrorLogApi,
  useGetApiErrorLogsQuery,
  type ApiErrorLogEntry,
} from '@/features/api-error-log/api';
import {
  apiIntegrationLogApi,
  useGetApiIntegrationLogsQuery,
  type ApiIntegrationLogEntry,
} from '@/features/api-integration-log/api';
import { auditApi, useGetAuditLogQuery, useGetClientLogSummaryQuery } from '@/features/audit/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { changeSourceLabel, SYNC_LOG_SOURCES, type ChangeSource } from '@/lib/changeSource';
import { formatDate, formatRelative } from '@/lib/format';
import { useDebounce } from '@/lib/useDebounce';
import { cn } from '@/lib/utils';
import type { AuditLogEntry } from '@/types/domain';

type LogKind = 'audit' | 'sync' | 'error';

const KINDS: { value: LogKind; label: string; page: string; entity: string }[] = [
  { value: 'audit', label: 'Audit log', page: '/audit', entity: 'audit log' },
  { value: 'sync', label: 'Sync log', page: '/api-integration-log', entity: 'sync log' },
  { value: 'error', label: 'Error log', page: '/api-error-log', entity: 'error log' },
];

const PAGE_SIZE = 20;
/** The CSV takes up to this many rows (the API's page size limit × pages). */
const CSV_PAGE_SIZE = 100;
const CSV_MAX_PAGES = 10;

/** One row of the Activity logs table, whichever log it came from. */
interface ActivityRow {
  id: string;
  occurredAt: string;
  source: string | null;
  author: string | null;
  event: string;
  eventDetail: string | null;
  status: { code: number } | { label: string; variant: 'success' | 'destructive' | 'muted' };
  details: string;
}

/**
 * A client's own logs: activity cards (last 30 days) and the audit, sync and
 * error log rows about this client — its subscriptions, its users, its
 * onboarding, ATS Funnl / external calls and SQS messages for it — each with
 * where it came from and who made it.
 */
export function ClientLogsTab({ clientNumericId }: { clientNumericId: number }) {
  const dispatch = useAppDispatch();
  const [kind, setKind] = useState<LogKind>('audit');
  const [source, setSource] = useState<ChangeSource | 'all'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [isExporting, setIsExporting] = useState(false);
  const debouncedSearch = useDebounce(search.trim(), 300);

  const filters = {
    clientId: clientNumericId,
    source,
    ...(debouncedSearch !== '' && { search: debouncedSearch }),
  };
  const summaryQ = useGetClientLogSummaryQuery(clientNumericId);
  const auditQ = useGetAuditLogQuery({ ...filters, page, pageSize }, { skip: kind !== 'audit' });
  const syncQ = useGetApiIntegrationLogsQuery({ ...filters, page, pageSize }, { skip: kind !== 'sync' });
  const errorQ = useGetApiErrorLogsQuery({ ...filters, page, pageSize }, { skip: kind !== 'error' });

  const active = kind === 'audit' ? auditQ : kind === 'sync' ? syncQ : errorQ;
  const rows: ActivityRow[] =
    kind === 'audit'
      ? (auditQ.data?.rows ?? []).map(fromAudit)
      : kind === 'sync'
        ? (syncQ.data?.rows ?? []).map(fromSync)
        : (errorQ.data?.rows ?? []).map(fromError);
  const current = KINDS.find((k) => k.value === kind) ?? KINDS[0];
  const filtered = source !== 'all' || debouncedSearch !== '';

  const select = (next: LogKind) => {
    setKind(next);
    setSource('all');
    setPage(1);
  };

  /** Every row matching the current tab and filters (up to 1,000), as a CSV file. */
  const downloadCsv = async () => {
    setIsExporting(true);
    try {
      const all: ActivityRow[] = [];
      for (let p = 1; p <= CSV_MAX_PAGES; p += 1) {
        const args = { ...filters, page: p, pageSize: CSV_PAGE_SIZE };
        let totalPages: number;
        if (kind === 'audit') {
          const result = await dispatch(
            auditApi.endpoints.getAuditLog.initiate(args, { subscribe: false }),
          ).unwrap();
          all.push(...result.rows.map(fromAudit));
          totalPages = result.totalPages;
        } else if (kind === 'sync') {
          const result = await dispatch(
            apiIntegrationLogApi.endpoints.getApiIntegrationLogs.initiate(args, { subscribe: false }),
          ).unwrap();
          all.push(...result.rows.map(fromSync));
          totalPages = result.totalPages;
        } else {
          const result = await dispatch(
            apiErrorLogApi.endpoints.getApiErrorLogs.initiate(args, { subscribe: false }),
          ).unwrap();
          all.push(...result.rows.map(fromError));
          totalPages = result.totalPages;
        }
        if (p >= totalPages) break;
      }
      saveCsv(`client-${clientNumericId}-${kind}-log-${new Date().toISOString().slice(0, 10)}.csv`, all);
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not download the logs.' }));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <SummaryCards summary={summaryQ.data} isLoading={summaryQ.isLoading} />

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b p-5">
          <div>
            <h3 className="text-base font-semibold">Activity logs</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Review system events and client account activity.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void downloadCsv()} disabled={isExporting}>
            <Download className="h-3.5 w-3.5" />
            {isExporting ? 'Preparing…' : 'Download CSV'}
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
          <div className="inline-flex rounded-md border p-0.5" role="tablist" aria-label="Log type">
            {KINDS.map((k) => (
              <button
                key={k.value}
                type="button"
                role="tab"
                aria-selected={kind === k.value}
                onClick={() => select(k.value)}
                className={cn(
                  'rounded px-3 py-1 text-xs font-medium',
                  kind === k.value
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {k.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search logs"
                aria-label="Search logs"
                className="h-9 w-[200px] pl-8"
              />
            </div>
            <SourceFilterSelect
              value={source}
              onChange={(value) => {
                setSource(value);
                setPage(1);
              }}
              {...(kind === 'sync' && { sources: SYNC_LOG_SOURCES })}
            />
            <Button variant="outline" size="sm" asChild>
              <Link to={current.page}>Open {current.label.toLowerCase()}</Link>
            </Button>
          </div>
        </div>

        <CardContent className="p-0">
          <DataTable
            className="table-fixed"
            header={
              <TableRow>
                <TableHead className="w-[16%]">Date &amp; time</TableHead>
                <TableHead className="w-[16%]">Source</TableHead>
                <TableHead className="w-[26%]">Event</TableHead>
                <TableHead className="w-[12%]">Status</TableHead>
                <TableHead className="w-[30%]">Details</TableHead>
              </TableRow>
            }
            isLoading={active.isLoading || active.isFetching}
            isError={active.isError}
            errorState={<TableError entity={`${current.entity} entries`} onRetry={active.refetch} />}
            isEmpty={rows.length === 0}
            emptyState={<EmptyLogs entity={current.entity} filtered={filtered} kind={kind} />}
          >
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  <div className="text-[13px]">{formatDate(row.occurredAt)}</div>
                  <div className="text-[11px]">{formatDate(row.occurredAt, 'hh:mm a')}</div>
                </TableCell>
                <TableCell>
                  <SourceBadge source={row.source} />
                  {row.author ? (
                    <div className="mt-1 truncate text-[11px] text-muted-foreground" title={row.author}>
                      {row.author}
                    </div>
                  ) : null}
                </TableCell>
                <TableCell>
                  <div className="truncate text-[13px] font-medium" title={row.event}>
                    {row.event}
                  </div>
                  {row.eventDetail ? (
                    <div className="truncate text-[11px] text-muted-foreground" title={row.eventDetail}>
                      {row.eventDetail}
                    </div>
                  ) : null}
                </TableCell>
                <TableCell>
                  {'code' in row.status ? (
                    <HttpStatusBadge statusCode={row.status.code} />
                  ) : (
                    <Badge variant={row.status.variant} className="text-[10px]">
                      {row.status.label}
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-[13px]">
                  <div className="line-clamp-2" title={row.details}>
                    {row.details}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
        {active.data && rows.length > 0 ? (
          <PaginationFooter
            page={active.data.page}
            totalPages={active.data.totalPages}
            total={active.data.total}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        ) : null}
      </Card>
    </div>
  );
}

function SummaryCards({
  summary,
  isLoading,
}: {
  summary: ReturnType<typeof useGetClientLogSummaryQuery>['data'];
  isLoading: boolean;
}) {
  const days = summary?.days ?? 30;
  const lastSource = changeSourceLabel(summary?.lastActivitySource);
  const health = summary?.syncHealthPercent ?? null;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <SummaryCard
        icon={<CheckCircle2 className="h-4 w-4" />}
        tone="success"
        label="Successful events"
        value={isLoading ? '…' : (summary?.successfulEvents ?? 0).toLocaleString()}
        hint={`Last ${days} days`}
      />
      <SummaryCard
        icon={<AlertTriangle className="h-4 w-4" />}
        tone={summary && summary.errors > 0 ? 'danger' : 'warning'}
        label="Errors detected"
        value={isLoading ? '…' : (summary?.errors ?? 0).toLocaleString()}
        hint={summary && summary.errors > 0 ? `Last ${days} days — see the error log` : 'No action required'}
      />
      <SummaryCard
        icon={<Clock className="h-4 w-4" />}
        tone="info"
        label="Last activity"
        value={isLoading ? '…' : summary?.lastActivityAt ? formatRelative(summary.lastActivityAt) : 'None yet'}
        hint={lastSource ? `${lastSource} activity` : 'No activity recorded'}
      />
      <SummaryCard
        icon={<Activity className="h-4 w-4" />}
        tone="purple"
        label="Sync health"
        value={isLoading ? '…' : health !== null ? `${health}%` : '—'}
        hint={
          health === null
            ? `No sync calls in ${days} days`
            : health >= 99
              ? 'All systems healthy'
              : `${(summary?.syncCalls ?? 0).toLocaleString()} sync calls`
        }
      />
    </div>
  );
}

const TONE: Record<'success' | 'warning' | 'danger' | 'info' | 'purple', string> = {
  success: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300',
  warning: 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-300',
  danger: 'bg-destructive/10 text-destructive',
  info: 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300',
  purple: 'bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-300',
};

function SummaryCard({
  icon,
  tone,
  label,
  value,
  hint,
}: {
  icon: ReactNode;
  tone: keyof typeof TONE;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-md', TONE[tone])}>
          {icon}
        </div>
        <div className="min-w-0">
          <div className="text-[11px] text-muted-foreground">{label}</div>
          <div className="truncate text-xl font-semibold tabular-nums">{value}</div>
          <div className="truncate text-[11px] text-muted-foreground">{hint}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function EmptyLogs({ entity, filtered, kind }: { entity: string; filtered: boolean; kind: LogKind }) {
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <div className="rounded-lg border bg-muted/40 p-3 text-muted-foreground">
        <Monitor className="h-5 w-5" />
      </div>
      <div>
        <p className="text-sm font-semibold">No {entity} entries found</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {filtered
            ? `No ${entity} entries match your current filters.`
            : kind === 'error'
              ? 'Everything looks good. New events will appear here as they occur.'
              : 'New events will appear here as they occur.'}
        </p>
      </div>
    </div>
  );
}

function fromAudit(entry: AuditLogEntry): ActivityRow {
  return {
    id: `audit-${entry.id}`,
    occurredAt: entry.occurredAt,
    source: entry.source ?? null,
    author: entry.actor || null,
    event: entry.actionLabel ?? entry.action,
    eventDetail: entry.entity,
    status: { label: 'Recorded', variant: 'success' },
    details: entry.summary,
  };
}

function fromSync(entry: ApiIntegrationLogEntry): ActivityRow {
  const failed = entry.errorMessage !== null || (entry.statusCode !== null && entry.statusCode >= 400);
  return {
    id: `sync-${entry.id}`,
    occurredAt: entry.occurredAt,
    source: entry.source,
    author: entry.author,
    event: `${entry.method} ${entry.url}`,
    eventDetail: entry.direction === 'INCOMING' ? 'Incoming' : 'Outgoing',
    status:
      entry.statusCode !== null
        ? { code: entry.statusCode }
        : failed
          ? { label: 'Failed', variant: 'destructive' }
          : { label: 'Sent', variant: 'success' },
    details: entry.errorMessage ?? 'Success',
  };
}

function fromError(entry: ApiErrorLogEntry): ActivityRow {
  return {
    id: `error-${entry.id}`,
    occurredAt: entry.occurredAt,
    source: entry.source ?? null,
    author: entry.author ?? null,
    event: `${entry.method} ${entry.path}`,
    eventDetail: entry.errorCode,
    status: { code: entry.statusCode },
    details: entry.message,
  };
}

function csvCell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function saveCsv(filename: string, rows: ActivityRow[]): void {
  const header = ['Date', 'Time', 'Source', 'Author', 'Event', 'Event detail', 'Status', 'Details'];
  const lines = rows.map((row) =>
    [
      formatDate(row.occurredAt),
      formatDate(row.occurredAt, 'hh:mm a'),
      changeSourceLabel(row.source),
      row.author,
      row.event,
      row.eventDetail,
      'code' in row.status ? row.status.code : row.status.label,
      row.details,
    ]
      .map(csvCell)
      .join(','),
  );
  const blob = new Blob([[header.join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
