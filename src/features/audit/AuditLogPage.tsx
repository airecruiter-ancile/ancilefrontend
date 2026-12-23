import { Bot, Download, Eye, FileText, User } from 'lucide-react';
import { useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { DataTable } from '@/components/DataTable';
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
import { LOG_DETAIL_DIALOG_CLASS, LogPayloadSection } from '@/components/LogPayloadSection';
import { PageHeader } from '@/components/PageHeader';
import { SourceBadge } from '@/components/SourceBadge';
import { SourceFilterSelect } from '@/components/SourceFilterSelect';
import { DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import {
  AUDIT_LOG_DEFAULT_PAGE_SIZE,
  AUDIT_LOG_PAGE_SIZE_OPTIONS,
  exportAuditLog,
  useGetAuditLogQuery,
} from '@/features/audit/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { ChangeSource } from '@/lib/changeSource';
import { formatDate, formatDateTime, formatTime, isTimeShown } from '@/lib/format';
import type {
  AuditActionCode,
  AuditActorKind,
  AuditLogEntry,
} from '@/types/domain';

const ACTION_OPTIONS: { value: AuditActionCode | 'all'; label: string }[] = [
  { value: 'all', label: 'All actions' },
  { value: 'subscription.paused', label: 'Subscription paused' },
  { value: 'subscription.resumed', label: 'Subscription resumed' },
  { value: 'subscription.cancelled', label: 'Subscription cancelled' },
  { value: 'customer.created', label: 'Client created' },
  { value: 'customer.suspended', label: 'Client suspended' },
  { value: 'payment.received', label: 'Payment received' },
  { value: 'payment.failed', label: 'Payment failed' },
  { value: 'payment.refunded', label: 'Payment refunded' },
  { value: 'user.created', label: 'User created' },
  { value: 'staff.created', label: 'Staff created' },
  { value: 'staff.updated', label: 'Staff updated' },
  { value: 'staff.suspended', label: 'Staff suspended' },
  { value: 'staff.role_changed', label: 'Staff role changed' },
  { value: 'staff.clients_changed', label: 'Staff assigned clients changed' },
  { value: 'staff.reactivated', label: 'Staff reactivated' },
  { value: 'role.created', label: 'Role created' },
  { value: 'role.updated', label: 'Role updated' },
  { value: 'role.deleted', label: 'Role deleted' },
  { value: 'role.permission_changed', label: 'Permission changed' },
  { value: 'login.success', label: 'Login success' },
  { value: 'webhook.retried', label: 'Webhook retried' },
  { value: 'sqs.message_received', label: 'SQS message received (ATS → BM)' },
  { value: 'sqs.message_sent', label: 'SQS message sent (BM → ATS)' },
  { value: 'sqs.message_applied', label: 'SQS message applied' },
  { value: 'sqs.message_rejected', label: 'SQS message rejected' },
  { value: 'sqs.message_skipped', label: 'SQS message skipped' },
  { value: 'sqs.message_acknowledged', label: 'SQS message acknowledged' },
  { value: 'sqs.message_dead_lettered', label: 'SQS message dead-lettered' },
];

/** "Internal Staff · Super Admin" for staff (with their role), else "System" / "Automated". */
function actorTypeLabel(entry: { actorKind: AuditActorKind; actorRole?: string }): string {
  if (entry.actorKind === 'staff') {
    return entry.actorRole ? `Internal Staff · ${entry.actorRole}` : 'Internal Staff';
  }
  return entry.actorKind === 'system' ? 'System' : 'Automated';
}

const ACTOR_OPTIONS: { value: AuditActorKind | 'all'; label: string }[] = [
  { value: 'all', label: 'All actors' },
  { value: 'staff', label: 'Internal Staff' },
  { value: 'system', label: 'System' },
  { value: 'automated', label: 'Automated' },
];

const ACTOR_ICON: Record<AuditActorKind, React.ComponentType<{ className?: string }>> = {
  staff: User,
  system: FileText,
  automated: Bot,
};

const ACTOR_AVATAR_CLASS: Record<AuditActorKind, string> = {
  staff: 'bg-blue-100 text-blue-700',
  system: 'bg-purple-100 text-purple-700',
  automated: 'bg-gray-200 text-gray-600',
};

// Action codes are "<entity>.<verb>" — the verb drives the color, matching
// the reference table's plain-colored-text action column (no chip/badge).
// Unrecognized verbs (new action codes land here as the backlog in
// audit-log.spec.md grows) fall back to the neutral foreground color rather
// than guessing.
const ACTION_VERB_CLASS: Record<string, string> = {
  created: 'text-emerald-600',
  reactivated: 'text-emerald-600',
  published: 'text-emerald-600',
  updated: 'text-blue-600',
  permission_changed: 'text-blue-600',
  role_assigned: 'text-blue-600',
  suspended: 'text-red-600',
  deleted: 'text-red-600',
  archived: 'text-amber-600',
  paused: 'text-amber-600',
  // Subscription lifecycle: started = green, ended = red, back on = cyan,
  // up a plan = violet, down a plan = orange, sideways = indigo.
  created_in_stripe: 'text-emerald-600',
  cancelled: 'text-red-600',
  cancellation_finalized: 'text-red-600',
  cancellation_scheduled: 'text-rose-500',
  resumed: 'text-cyan-600',
  upgraded: 'text-violet-600',
  plan_upgraded: 'text-violet-600',
  downgraded: 'text-orange-600',
  downgrade_scheduled: 'text-orange-500',
  plan_downgrade_scheduled: 'text-orange-500',
  plan_downgrade_reverted: 'text-violet-600',
  plan_changed: 'text-indigo-600',
  pause_scheduled: 'text-amber-600',
  pause_finalized: 'text-amber-600',
  past_due: 'text-orange-600',
  payment_failed: 'text-red-600',
  payment_succeeded: 'text-emerald-600',
  invoices_paid: 'text-emerald-600',
  payment_processing: 'text-sky-600',
};

function actionColorClass(action: string): string {
  const verb = action.split('.').pop() ?? '';
  return ACTION_VERB_CLASS[verb] ?? 'text-foreground';
}

export default function AuditLogPage() {
  const dispatch = useAppDispatch();
  const [action, setAction] = useState<AuditActionCode | 'all'>('all');
  const [actorKind, setActorKind] = useState<AuditActorKind | 'all'>('all');
  const [source, setSource] = useState<ChangeSource | 'all'>('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ListSort>('newest');
  // Only a non-default sort goes to the API — the default is the list's own order.
  const sortParam = sort === 'newest' ? undefined : sort;
  const [pageSize, setPageSize] = useState(AUDIT_LOG_DEFAULT_PAGE_SIZE);
  const [isExporting, setIsExporting] = useState(false);
  const [detailEntry, setDetailEntry] = useState<AuditLogEntry | null>(null);

  // Any filter (or page size) change re-queries page 1 — a stale page 3 for
  // an old filter set / page size would otherwise silently show "no
  // results" or the wrong rows.
  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const filters = {
    action,
    actorKind,
    source,
    search,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    sort: sortParam,
    page,
    pageSize,
  };
  // Refreshed every 20 s, like the Subscriptions list, so new entries show up on their own.
  const auditQ = useGetAuditLogQuery(filters, { pollingInterval: 20000 });

  const rows = auditQ.data?.rows ?? [];
  const totalPages = auditQ.data?.totalPages ?? 1;
  const total = auditQ.data?.total ?? 0;

  const hasActiveFilters =
    search || action !== 'all' || actorKind !== 'all' || source !== 'all' || fromDate || toDate;

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const blob = await exportAuditLog(filters);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      dispatch(
        toastPushed({ variant: 'destructive', message: 'Could not export the audit log.' }),
      );
    } finally {
      setIsExporting(false);
    }
  };

  const appliedFilters: AppliedFilter[] = [
    ...textChip('search', 'Search', search, () => resetToFirstPage(setSearch)('')),
    ...optionChip('action', 'Action', action, ACTION_OPTIONS, () => resetToFirstPage(setAction)('all')),
    ...optionChip('actor', 'Actor', actorKind, ACTOR_OPTIONS, () => resetToFirstPage(setActorKind)('all')),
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
    setAction('all');
    setActorKind('all');
    setSource('all');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Audit log"
        description="Tamper-proof record of every significant platform action (BRD-011). Non-editable and non-deletable, even by Super Admin."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Audit Log' },
        ]}
        actions={
          <Button variant="outline" onClick={handleExport} disabled={isExporting}>
            <Download className="h-4 w-4" />
            {isExporting ? 'Exporting…' : 'Export'}
          </Button>
        }
      />

      <Card className="mb-4 shrink-0">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search by action, entity or actor',
              width: 'w-[260px]',
            }}
            filters={
              <>
                <OptionsFilterSelect
                  value={action}
                  onChange={resetToFirstPage(setAction)}
                  options={ACTION_OPTIONS.filter((o) => o.value !== 'all')}
                  allLabel="All actions"
                  ariaLabel="Action"
                  className="w-[200px]"
                />

                <OptionsFilterSelect
                  value={actorKind}
                  onChange={resetToFirstPage(setActorKind)}
                  options={ACTOR_OPTIONS.filter((o) => o.value !== 'all')}
                  allLabel="All actors"
                  ariaLabel="Actor"
                  className="w-[140px]"
                />

                <SourceFilterSelect value={source} onChange={resetToFirstPage(setSource)} />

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
          title="Audit entries"
          count={auditQ.data?.total}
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
            minWidthPx={760}
            header={
              <TableRow>
                <TableHead className="w-[12%]">Date / Time</TableHead>
                <TableHead className="w-[15%] text-center">Action</TableHead>
                <TableHead className="w-[12%]">Source</TableHead>
                <TableHead className="w-[35%]">Summary</TableHead>
                <TableHead className="w-[18%]">Author</TableHead>
                <TableHead className="w-[8%] text-right">View</TableHead>
              </TableRow>
            }
            isLoading={auditQ.isLoading}
            isError={auditQ.isError}
            errorState={<TableError entity="audit log" onRetry={() => auditQ.refetch()} />}
            isEmpty={rows.length === 0}
            emptyState={<TableEmpty entity="audit log entries" filtered={Boolean(hasActiveFilters)} />}
            wrapperClassName="h-full"
            hideScrollbar={false}
          >
            {rows.map((entry) => (
              <AuditTableRow key={entry.id} entry={entry} onViewDetail={() => setDetailEntry(entry)} />
            ))}
          </DataTable>
        </CardContent>
        {!auditQ.isLoading && !auditQ.isError && rows.length > 0 ? (
          <PaginationFooter
            page={page}
            totalPages={totalPages}
            total={total}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={resetToFirstPage(setPageSize)}
            pageSizeOptions={AUDIT_LOG_PAGE_SIZE_OPTIONS}
          />
        ) : (
          <DisabledPaginationFooter pageSize={pageSize} />
        )}
      </Card>

      <AuditLogDetailDialog entry={detailEntry} onOpenChange={(open) => !open && setDetailEntry(null)} />
    </div>
  );
}

function AuditTableRow({ entry, onViewDetail }: { entry: AuditLogEntry; onViewDetail: () => void }) {
  const ActorIcon = ACTOR_ICON[entry.actorKind];
  return (
    <TableRow>
      <TableCell className="whitespace-nowrap text-muted-foreground">
        <div className="text-[13px]">{formatDate(entry.occurredAt)}</div>
        {isTimeShown() && <div className="text-[11px]">{formatTime(entry.occurredAt)}</div>}
      </TableCell>
      <TableCell className="text-center">
        <span className={`text-[13px] font-medium ${actionColorClass(entry.action)}`}>
          {entry.actionLabel ?? entry.action}
        </span>
        <div className="text-[11px] capitalize text-muted-foreground">{entry.entity}</div>
      </TableCell>
      <TableCell>
        <SourceBadge source={entry.source} />
      </TableCell>
      <TableCell className="text-[13px]">{entry.summary}</TableCell>
      <TableCell>
        <div className="flex items-center gap-2.5">
          <Avatar className="h-8 w-8">
            <AvatarFallback className={ACTOR_AVATAR_CLASS[entry.actorKind]}>
              <ActorIcon className="h-4 w-4" />
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-medium" title={entry.actor || undefined}>
              {entry.actor || <span className="text-muted-foreground">—</span>}
            </div>
            <div className="text-[11px] text-muted-foreground">{actorTypeLabel(entry)}</div>
          </div>
        </div>
      </TableCell>
      <TableCell className="text-right">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={onViewDetail}
          aria-label="View audit entry details"
        >
          <Eye className="h-4 w-4" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

/** One added/removed list item, readable — an object (e.g. one package of a
 * Credit Breakdown) reads "planName: P&D Pro, amountCents: 61800", not
 * "[object Object]". */
function formatChangeItem(item: unknown): string {
  if (item !== null && typeof item === 'object') {
    return Object.entries(item as Record<string, unknown>)
      .map(([key, value]) => `${key}: ${value === null ? '—' : String(value)}`)
      .join(', ');
  }
  return String(item);
}

/** before/after arrive as JSON strings (features/audit/api.ts) — shown pretty. */
function parseJson(value: string | undefined): unknown {
  if (value === undefined) return null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function AuditLogDetailDialog({
  entry,
  onOpenChange,
}: {
  entry: AuditLogEntry | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={entry !== null} onOpenChange={onOpenChange}>
      <DialogContent className={LOG_DETAIL_DIALOG_CLASS}>
        <DialogHeader>
          <DialogTitle>Audit log entry</DialogTitle>
        </DialogHeader>
        {entry ? (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
            <dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              <AuditDetailRow
                label="Date / Time"
                value={formatDateTime(entry.occurredAt)}
              />
              <AuditDetailRow label="Action" value={entry.actionLabel ?? entry.action} />
              <AuditDetailRow label="Author" value={entry.actor} />
              <AuditDetailRow label="Actor type" value={actorTypeLabel(entry)} />
              <AuditDetailRow
                label="Entity"
                value={<span className="capitalize">{entry.entity}{entry.entityId ? ` #${entry.entityId}` : ''}</span>}
              />
              <AuditDetailRow label="IP" value={entry.ip ?? '—'} mono />
              {entry.clientName ? <AuditDetailRow label="Client" value={entry.clientName} /> : null}
            </dl>
            <section className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase text-muted-foreground">Summary</h4>
              <p className="text-sm">{entry.summary}</p>
            </section>
            {entry.changes && entry.changes.length > 0 ? (
              <section className="space-y-1.5">
                <h4 className="text-xs font-semibold uppercase text-muted-foreground">Changes</h4>
                <table className="w-full text-[12px]">
                  <tbody>
                    {entry.changes.map((change) => (
                      <tr key={change.field} className="border-b last:border-0">
                        <td className="py-1.5 pr-3 align-top font-medium">{change.field}</td>
                        <td className="py-1.5 align-top">
                          {change.type === 'list' ? (
                            <>
                              {change.added && change.added.length > 0 ? (
                                <div className="text-emerald-600">+ {change.added.map(formatChangeItem).join('; ')}</div>
                              ) : null}
                              {change.removed && change.removed.length > 0 ? (
                                <div className="text-red-600">− {change.removed.map(formatChangeItem).join('; ')}</div>
                              ) : null}
                            </>
                          ) : change.before !== undefined ? (
                            <>
                              <span className="text-muted-foreground line-through">{change.before}</span>
                              <span className="mx-1.5 text-muted-foreground">→</span>
                              {change.after}
                            </>
                          ) : (
                            change.after
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ) : null}
            <LogPayloadSection title="Before" value={parseJson(entry.before)} />
            <LogPayloadSection title="After" value={parseJson(entry.after)} />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function AuditDetailRow({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-xs font-semibold uppercase text-muted-foreground">{label}</dt>
      <dd className={`break-all text-right ${mono ? 'font-mono text-[12px]' : ''}`}>{value}</dd>
    </div>
  );
}
