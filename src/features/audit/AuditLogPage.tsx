import { Bot, Download, FileText, User } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { EmptyState } from '@/components/EmptyState';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { Badge, type BadgeProps } from '@/components/ui/badge';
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
import { Skeleton } from '@/components/ui/skeleton';
import { exportAuditLog, useGetAuditLogQuery } from '@/features/audit/api';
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

const ACTOR_VARIANT: Record<AuditActorKind, BadgeProps['variant']> = {
  staff: 'info',
  system: 'purple',
  automated: 'muted',
};

const ACTOR_ICON: Record<AuditActorKind, React.ComponentType<{ className?: string }>> = {
  staff: User,
  system: FileText,
  automated: Bot,
};

export default function AuditLogPage() {
  const dispatch = useAppDispatch();
  const accessToken = useAppSelector(selectAccessToken);
  const [action, setAction] = useState<AuditActionCode | 'all'>('all');
  const [actorKind, setActorKind] = useState<AuditActorKind | 'all'>('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  const filters = {
    action,
    actorKind,
    search,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
  };
  const auditQ = useGetAuditLogQuery(filters);

  const rows = auditQ.data ?? [];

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
              onChange: setSearch,
              placeholder: 'Search action, entity, actor…',
              width: 'w-[260px]',
            }}
            filters={
              <>
                <Select
                  value={action}
                  onValueChange={(v) => setAction(v as AuditActionCode | 'all')}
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
                  onValueChange={(v) => setActorKind(v as AuditActorKind | 'all')}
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
                    onChange={(e) => setFromDate(e.target.value)}
                    className="h-9 w-[150px]"
                    aria-label="From date"
                  />
                  <span className="text-xs text-muted-foreground">→</span>
                  <Input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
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
        <CardContent className="flex-1 overflow-auto p-0">
          {auditQ.isLoading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-14" />
              ))}
            </div>
          ) : auditQ.isError ? (
            <EmptyState
              title="Couldn't load audit log"
              action={
                <Button variant="outline" onClick={() => auditQ.refetch()}>
                  Retry
                </Button>
              }
            />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" />}
              title="No entries match those filters"
              description="Try widening the date range or clearing the action filter."
            />
          ) : (
            <ul className="divide-y">
              {rows.map((entry) => (
                <AuditRow key={entry.id} entry={entry} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function AuditRow({ entry }: { entry: AuditLogEntry }) {
  const ActorIcon = ACTOR_ICON[entry.actorKind];
  return (
    <li className="flex items-start justify-between gap-4 p-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium">
            {entry.action}
          </code>
          <span className="text-xs font-medium text-muted-foreground">
            {entry.entity}
          </span>
          <Badge variant={ACTOR_VARIANT[entry.actorKind]}>
            <ActorIcon className="mr-1 h-3 w-3" />
            {entry.actorKind}
          </Badge>
          {entry.clientId ? (
            <Link
              to={`/clients/${entry.clientId}`}
              className="text-xs font-medium text-primary hover:underline"
            >
              {entry.clientName ?? entry.clientId}
            </Link>
          ) : null}
        </div>
        <div className="mt-1 text-sm">{entry.summary}</div>
        {entry.before || entry.after ? (
          <div className="mt-1 text-xs text-muted-foreground">
            {entry.before ? (
              <>
                Before:{' '}
                <code className="rounded bg-muted px-1 py-0.5">
                  {entry.before}
                </code>{' '}
              </>
            ) : null}
            {entry.after ? (
              <>
                → After:{' '}
                <code className="rounded bg-muted px-1 py-0.5">
                  {entry.after}
                </code>
              </>
            ) : null}
          </div>
        ) : null}
        <div className="mt-1 text-xs text-muted-foreground">
          {entry.actor}
          {entry.ip ? ` · ${entry.ip}` : ''}
        </div>
      </div>
      <div className="shrink-0 text-right text-xs text-muted-foreground">
        {formatDate(entry.occurredAt, 'dd MMM yyyy')}
        <br />
        {formatDate(entry.occurredAt, 'HH:mm')}
      </div>
    </li>
  );
}
