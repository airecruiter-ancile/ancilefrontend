import { Bot, ChevronLeft, ChevronRight, Download, FileText, User } from 'lucide-react';
import { useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import {
  AUDIT_LOG_DEFAULT_PAGE_SIZE,
  AUDIT_LOG_PAGE_SIZE_OPTIONS,
  exportAuditLog,
  useGetAuditLogQuery,
} from '@/features/audit/api';
import { selectAccessToken } from '@/features/auth/authSlice';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDate } from '@/lib/format';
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
  { value: 'customer.created', label: 'Customer created' },
  { value: 'customer.suspended', label: 'Customer suspended' },
  { value: 'payment.received', label: 'Payment received' },
  { value: 'payment.failed', label: 'Payment failed' },
  { value: 'payment.refunded', label: 'Payment refunded' },
  { value: 'user.created', label: 'User created' },
  { value: 'staff.created', label: 'Staff created' },
  { value: 'staff.updated', label: 'Staff updated' },
  { value: 'staff.suspended', label: 'Staff suspended' },
  { value: 'staff.reactivated', label: 'Staff reactivated' },
  { value: 'role.created', label: 'Role created' },
  { value: 'role.updated', label: 'Role updated' },
  { value: 'role.deleted', label: 'Role deleted' },
  { value: 'role.permission_changed', label: 'Permission changed' },
  { value: 'login.success', label: 'Login success' },
  { value: 'webhook.retried', label: 'Webhook retried' },
];

const ACTOR_OPTIONS: { value: AuditActorKind | 'all'; label: string }[] = [
  { value: 'all', label: 'All actors' },
  { value: 'staff', label: 'Staff' },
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
};

function actionColorClass(action: string): string {
  const verb = action.split('.').pop() ?? '';
  return ACTION_VERB_CLASS[verb] ?? 'text-foreground';
}

export default function AuditLogPage() {
  const dispatch = useAppDispatch();
  const accessToken = useAppSelector(selectAccessToken);
  const [action, setAction] = useState<AuditActionCode | 'all'>('all');
  const [actorKind, setActorKind] = useState<AuditActorKind | 'all'>('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(AUDIT_LOG_DEFAULT_PAGE_SIZE);
  const [isExporting, setIsExporting] = useState(false);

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
    search,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    page,
    pageSize,
  };
  const auditQ = useGetAuditLogQuery(filters);

  const rows = auditQ.data?.rows ?? [];
  const totalPages = auditQ.data?.totalPages ?? 1;
  const total = auditQ.data?.total ?? 0;

  const hasActiveFilters =
    search || action !== 'all' || actorKind !== 'all' || fromDate || toDate;

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const blob = await exportAuditLog(accessToken, filters);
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

  return (
    <>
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

      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search action, entity, actor…',
              width: 'w-[260px]',
            }}
            filters={
              <>
                <Select
                  value={action}
                  onValueChange={resetToFirstPage((v: string) => setAction(v as AuditActionCode | 'all'))}
                >
                  <SelectTrigger className="w-[200px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACTION_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={actorKind}
                  onValueChange={resetToFirstPage((v: string) => setActorKind(v as AuditActorKind | 'all'))}
                >
                  <SelectTrigger className="w-[140px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACTOR_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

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
                      setAction('all');
                      setActorKind('all');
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

      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            header={
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Entity Id</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Summary</TableHead>
                <TableHead>Before</TableHead>
                <TableHead>After</TableHead>
                <TableHead>Occurred</TableHead>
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
              <AuditTableRow key={entry.id} entry={entry} />
            ))}
          </DataTable>
        </CardContent>
        {!auditQ.isLoading && !auditQ.isError && rows.length > 0 ? (
          <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span>
                Page {page} of {totalPages} · {total.toLocaleString('en-US')} total
              </span>
              <Select
                value={String(pageSize)}
                onValueChange={resetToFirstPage((v: string) => setPageSize(Number(v)))}
              >
                <SelectTrigger className="h-7 w-[70px] text-xs" aria-label="Rows per page">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {AUDIT_LOG_PAGE_SIZE_OPTIONS.map((size) => (
                    <SelectItem key={size} value={String(size)}>
                      {size}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
              >
                <ChevronLeft className="h-4 w-4" />
                Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ) : null}
      </Card>
    </>
  );
}

// entry.before/after are already-JSON.stringify'd strings (see
// features/audit/api.ts's toFrontendEntry) — re-parse + re-indent just for
// display. Falls back to the raw string if it's ever not valid JSON.
function prettyJson(value: string | undefined): string | null {
  if (value === undefined) return null;
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

function DiffCell({ value }: { value: string | undefined }) {
  const pretty = prettyJson(value);
  if (pretty === null) return <TableCell className="text-muted-foreground">—</TableCell>;
  return (
    <TableCell>
      <pre
        className="max-w-[280px] whitespace-pre-wrap break-words rounded bg-muted p-1.5 text-[11px] text-muted-foreground"
        title={pretty}
      >
        {pretty}
      </pre>
    </TableCell>
  );
}

function AuditTableRow({ entry }: { entry: AuditLogEntry }) {
  const ActorIcon = ACTOR_ICON[entry.actorKind];
  return (
    <TableRow>
      <TableCell>
        <div className="flex items-center gap-2.5">
          <Avatar className="h-8 w-8">
            <AvatarFallback className={ACTOR_AVATAR_CLASS[entry.actorKind]}>
              <ActorIcon className="h-4 w-4" />
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-medium">{entry.actor}</div>
            <div className="text-[11px] capitalize text-muted-foreground">{entry.actorKind}</div>
          </div>
        </div>
      </TableCell>
      <TableCell>
        <code className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
          {entry.entityId ?? '—'}
        </code>
      </TableCell>
      <TableCell>
        <span className={`text-[13px] font-medium ${actionColorClass(entry.action)}`}>
          {entry.action}
        </span>
        <div className="text-[11px] text-muted-foreground">{entry.entity}</div>
      </TableCell>
      <TableCell className="max-w-[220px]">
        <div className="truncate text-[13px]" title={entry.summary}>
          {entry.summary}
        </div>
      </TableCell>
      <DiffCell value={entry.before} />
      <DiffCell value={entry.after} />
      <TableCell className="whitespace-nowrap text-muted-foreground">
        <div className="text-[13px]">{formatDate(entry.occurredAt, 'dd MMM yyyy')}</div>
        <div className="text-[11px]">{formatDate(entry.occurredAt, 'HH:mm')}</div>
      </TableCell>
    </TableRow>
  );
}
