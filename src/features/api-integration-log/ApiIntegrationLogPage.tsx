import { Eye } from 'lucide-react';
import { useState } from 'react';

import { DataTable } from '@/components/DataTable';
import { DirectionBadge } from '@/components/DirectionBadge';
import { EmptyValue } from '@/components/EmptyValue';
import { FilterBar } from '@/components/FilterBar';
import { ListCardHeader } from '@/components/ListCardHeader';
import { OptionsFilterSelect } from '@/components/OptionsFilterSelect';
import {
  ACTIVE_FILTER_CLASS,
  dateRangeChip,
  optionChip,
  textChip,
  type AppliedFilter,
} from '@/lib/appliedFilters';
import { CHANGE_SOURCE_LABEL } from '@/lib/changeSource';
import { cn } from '@/lib/utils';
import { type ListSort, LOG_SORTS, SortSelect } from '@/components/SortSelect';
import { SourceWithAuthor } from '@/components/SourceWithAuthor';
import { SourceFilterSelect } from '@/components/SourceFilterSelect';
import { SYNC_LOG_SOURCES, type ChangeSource } from '@/lib/changeSource';
import { HttpStatusBadge } from '@/components/HttpStatusBadge';
import { LOG_DETAIL_DIALOG_CLASS, LogPayloadSection } from '@/components/LogPayloadSection';
import { PageHeader } from '@/components/PageHeader';
import { DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import {
  API_INTEGRATION_LOG_DEFAULT_PAGE_SIZE,
  API_INTEGRATION_LOG_PAGE_SIZE_OPTIONS,
  useGetApiIntegrationLogByIdQuery,
  useGetApiIntegrationLogsQuery,
  type ApiIntegrationLogEntry,
  type ApiLogDirectionFilter,
  syncEventOf,
  type SyncEvent,
} from '@/features/api-integration-log/api';
import { formatDate, formatDateTime, formatTime, isTimeShown } from '@/lib/format';

const DIRECTION_OPTIONS: { value: ApiLogDirectionFilter; label: string }[] = [
  { value: 'all', label: 'All directions' },
  { value: 'INCOMING', label: 'Incoming' },
  { value: 'OUTGOING', label: 'Outgoing' },
];

export default function ApiIntegrationLogPage() {
  const [direction, setDirection] = useState<ApiLogDirectionFilter>('all');
  const [source, setSource] = useState<ChangeSource | 'all'>('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ListSort>('newest');
  // Only a non-default sort goes to the API — the default is the list's own order.
  const sortParam = sort === 'newest' ? undefined : sort;
  const [pageSize, setPageSize] = useState(API_INTEGRATION_LOG_DEFAULT_PAGE_SIZE);
  const [detailRowId, setDetailRowId] = useState<string | null>(null);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const filters = {
    direction,
    source,
    search,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    sort: sortParam,
    page,
    pageSize,
  };
  // Refreshed every 20 s, like the Subscriptions list, so new entries show up on their own.
  const logQ = useGetApiIntegrationLogsQuery(filters, { pollingInterval: 20000 });

  const rows = logQ.data?.rows ?? [];
  const totalPages = logQ.data?.totalPages ?? 1;
  const total = logQ.data?.total ?? 0;

  const hasActiveFilters =
    Boolean(search) ||
    direction !== 'all' ||
    source !== 'all' ||
    Boolean(fromDate) ||
    Boolean(toDate);

  const appliedFilters: AppliedFilter[] = [
    ...textChip('search', 'Search', search, () => resetToFirstPage(setSearch)('')),
    ...optionChip('direction', 'Direction', direction, DIRECTION_OPTIONS, () =>
      resetToFirstPage(setDirection)('all'),
    ),
    ...(source !== 'all'
      ? [
          {
            key: 'source',
            label: 'Source',
            value: CHANGE_SOURCE_LABEL[source],
            onClear: () => resetToFirstPage(setSource)('all'),
          },
        ]
      : []),
    ...dateRangeChip(fromDate, toDate, () => {
      setFromDate('');
      setToDate('');
      setPage(1);
    }),
  ];
  const resetFilters = () => {
    setSearch('');
    setDirection('all');
    setSource('all');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Sync log"
        description="Every integration call with its full request/response bodies: ATS Funnl's APIs, the external APIs (onboarding, product features), ATS Funnl's SQS messages, and BM's outgoing Business Suite calls."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Sync Log' },
        ]}
      />

      <Card className="mb-4 shrink-0">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search by URL or error message',
              width: 'w-[260px]',
            }}
            filters={
              <>
                <OptionsFilterSelect
                  value={direction}
                  onChange={resetToFirstPage(setDirection)}
                  options={DIRECTION_OPTIONS.filter((o) => o.value !== 'all')}
                  allLabel="All directions"
                  ariaLabel="Direction"
                  className="w-[170px]"
                />

                <SourceFilterSelect
                  value={source}
                  onChange={resetToFirstPage(setSource)}
                  sources={SYNC_LOG_SOURCES}
                />

                <div className="flex max-w-full items-center gap-1">
                  <Input
                    type="date"
                    value={fromDate}
                    onChange={(e) => resetToFirstPage(setFromDate)(e.target.value)}
                    className={cn('h-9 w-[150px] min-w-0', fromDate && ACTIVE_FILTER_CLASS)}
                    aria-label="From date"
                  />
                  <span className="text-xs text-muted-foreground">→</span>
                  <Input
                    type="date"
                    value={toDate}
                    onChange={(e) => resetToFirstPage(setToDate)(e.target.value)}
                    className={cn('h-9 w-[150px] min-w-0', toDate && ACTIVE_FILTER_CLASS)}
                    aria-label="To date"
                  />
                </div>

              </>
            }
            applied={appliedFilters}
            onReset={resetFilters}
          />
        </CardContent>
      </Card>

      <Card className="flex min-h-[420px] flex-1 flex-col">
        <ListCardHeader
          title="Sync entries"
          count={logQ.data?.total}
          noun="entry"
          plural="entries"
          sort={
            <SortSelect
              value={sort}
              onChange={resetToFirstPage(setSort)}
              options={LOG_SORTS}
            />
          }
        />
        <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
          <DataTable
            className="table-fixed"
            header={
              <TableRow>
                <TableHead className="w-[13%]">Date / Time</TableHead>
                <TableHead className="w-[11%]">Sync Type</TableHead>
                <TableHead className="w-[13%]">Source</TableHead>
                <TableHead className="w-[9%] text-center">Method</TableHead>
                <TableHead className="w-[14%]">Event / URL</TableHead>
                <TableHead className="w-[8%] text-center">Status</TableHead>
                <TableHead className="w-[7%] text-center">Attempt</TableHead>
                <TableHead className="w-[15%]">Error / Success</TableHead>
                <TableHead className="w-[10%] text-right">View</TableHead>
              </TableRow>
            }
            isLoading={logQ.isLoading}
            isError={logQ.isError}
            errorState={<TableError entity="API integration log" onRetry={() => logQ.refetch()} />}
            isEmpty={rows.length === 0}
            emptyState={
              <TableEmpty entity="API integration log entries" filtered={Boolean(hasActiveFilters)} />
            }
            wrapperClassName="h-full"
            hideScrollbar={false}
          >
            {rows.map((entry) => (
              <ApiIntegrationLogTableRow
                key={entry.id}
                entry={entry}
                onViewDetail={() => setDetailRowId(entry.id)}
              />
            ))}
          </DataTable>
        </CardContent>
        {!logQ.isLoading && !logQ.isError && rows.length > 0 ? (
          <PaginationFooter
            page={page}
            totalPages={totalPages}
            total={total}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={resetToFirstPage(setPageSize)}
            pageSizeOptions={API_INTEGRATION_LOG_PAGE_SIZE_OPTIONS}
          />
        ) : (
          <DisabledPaginationFooter pageSize={pageSize} />
        )}
      </Card>

      <ApiIntegrationLogDetailDialog
        id={detailRowId}
        onOpenChange={(open) => {
          if (!open) setDetailRowId(null);
        }}
      />
    </div>
  );
}

function ApiIntegrationLogTableRow({
  entry,
  onViewDetail,
}: {
  entry: ApiIntegrationLogEntry;
  onViewDetail: () => void;
}) {
  const { event, flow, queueOwner, target } = syncEventOf(entry);
  return (
    <TableRow>
      <TableCell className="whitespace-nowrap text-muted-foreground">
        <div className="text-[13px]">{formatDate(entry.occurredAt)}</div>
        {isTimeShown() && <div className="text-[11px]">{formatTime(entry.occurredAt)}</div>}
      </TableCell>
      <TableCell>
        <DirectionBadge direction={entry.direction} />
        {flow && queueOwner === null ? (
          <div className="mt-0.5 text-[11px] text-muted-foreground">{flow}</div>
        ) : null}
      </TableCell>
      <TableCell>
        <SourceWithAuthor
          source={entry.source}
          author={entry.author}
          badge={queueOwner !== null && flow ? <FlowBadge flow={flow} /> : undefined}
        />
      </TableCell>
      <TableCell className="text-center text-[13px] font-medium">{entry.method}</TableCell>
      <TableCell className="max-w-[300px]">
        {event ? (
          <>
            <div className="truncate font-mono text-[12px] font-medium" title={event}>
              {event}
            </div>
            <div className="truncate text-[11px] text-muted-foreground" title={entry.url}>
              {queueOwner !== null ? <QueueOwnerLabel owner={queueOwner} queue={target} /> : target}
            </div>
          </>
        ) : (
          <div className="truncate text-[13px]" title={entry.url}>
            {entry.url}
          </div>
        )}
      </TableCell>
      <TableCell className="text-center">
        {entry.statusCode !== null ? <HttpStatusBadge statusCode={entry.statusCode} /> : <EmptyValue />}
      </TableCell>
      <TableCell className="text-center text-[13px]">
        {entry.attemptNumber ?? <EmptyValue />}
      </TableCell>
      <TableCell className="max-w-[220px]">
        {entry.errorCode ?? entry.errorMessage ? (
          <div
            className="truncate text-[12px] font-medium text-destructive"
            title={entry.errorMessage ?? undefined}
          >
            {entry.errorCode ?? entry.errorMessage}
          </div>
        ) : entry.statusCode !== null && entry.statusCode < 400 ? (
          <div className="truncate text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
            Success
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
          onClick={onViewDetail}
          aria-label="View integration log details"
        >
          <Eye className="h-4 w-4" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

function ApiIntegrationLogDetailDialog({
  id,
  onOpenChange,
}: {
  id: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const detailQ = useGetApiIntegrationLogByIdQuery(id ?? '', { skip: id === null });

  const entry = detailQ.data;

  return (
    <Dialog open={id !== null} onOpenChange={onOpenChange}>
      <DialogContent className={LOG_DETAIL_DIALOG_CLASS}>
        <DialogHeader>
          <DialogTitle>Sync log entry</DialogTitle>
        </DialogHeader>
        {detailQ.isLoading ? (
          <Skeleton className="h-40" />
        ) : entry ? (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
            <dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              <LogDetailRow
                label="Date / Time"
                value={formatDateTime(entry.occurredAt)}
              />
              <LogDetailRow
                label="Status"
                value={entry.statusCode !== null ? <HttpStatusBadge statusCode={entry.statusCode} /> : '—'}
              />
              <LogDetailRow label="Direction" value={<DirectionBadge direction={entry.direction} />} />
              <SyncEventDetailRows entry={entry} />
              <LogDetailRow label="Method" value={entry.method} />
              <div className="sm:col-span-2">
                <LogDetailRow label="URL" value={entry.url} mono />
              </div>
              <LogDetailRow label="Attempt" value={entry.attemptNumber ?? '—'} />
              <LogDetailRow label="Duration" value={entry.durationMs !== null ? `${entry.durationMs} ms` : '—'} />
              {entry.errorCode ? <LogDetailRow label="Error code" value={entry.errorCode} mono /> : null}
            </dl>
            {entry.errorMessage ? (
              <LogPayloadSection title="Error" value={entry.errorMessage} tone="error" />
            ) : null}
            <LogPayloadSection title="Request body" value={entry.requestBody} />
            <LogPayloadSection title="Response body" value={entry.responseBody} />
          </div>
        ) : (
          <p className="text-sm text-destructive">Could not load this entry.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** A queue message's direction, in the Source column: BM → ATS Funnl or ATS Funnl → BM. */
function FlowBadge({ flow }: { flow: string }) {
  return (
    <Badge variant={flow.startsWith('BM') ? 'info' : 'purple'} className="text-[10px]">
      {flow}
    </Badge>
  );
}

/** Whose queue a message sat on (the side that reads it), and the queue's name. */
function QueueOwnerLabel({ owner, queue }: { owner: SyncEvent['queueOwner']; queue: string }) {
  const label = owner === 'EventBridge' ? 'EventBridge' : `${owner} queue`;
  return (
    <>
      <span className="font-semibold text-foreground/80">{label}</span>
      {queue ? ` · ${queue}` : null}
    </>
  );
}

function SyncEventDetailRows({ entry }: { entry: ApiIntegrationLogEntry }) {
  const { event, flow, queueOwner, target } = syncEventOf(entry);
  if (event === null) return null;
  return (
    <>
      <LogDetailRow label="Event" value={event} mono />
      <LogDetailRow label="Flow" value={flow ?? '—'} />
      {queueOwner !== null ? (
        <div className="sm:col-span-2">
          <LogDetailRow label="Queue" value={<QueueOwnerLabel owner={queueOwner} queue={target} />} />
        </div>
      ) : null}
    </>
  );
}

function LogDetailRow({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-xs font-semibold uppercase text-muted-foreground">{label}</dt>
      <dd className={`break-all text-right ${mono ? 'font-mono text-[12px]' : ''}`}>{value}</dd>
    </div>
  );
}
