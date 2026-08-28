import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Info,
  UserPlus,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  useGetNotificationTriggersQuery,
  useGetNotificationsQuery,
  useUpdateNotificationTriggerMutation,
} from '@/features/notifications/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
  NotificationCategory,
  NotificationEntry,
  NotificationSeverity,
} from '@/types/domain';

const SEVERITY: Record<
  NotificationSeverity,
  { icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  info: { icon: Info, className: 'bg-blue-50 text-blue-700' },
  success: { icon: CheckCircle2, className: 'bg-emerald-50 text-emerald-700' },
  warning: { icon: AlertTriangle, className: 'bg-amber-50 text-amber-700' },
  danger: { icon: AlertOctagon, className: 'bg-red-50 text-red-700' },
};

const CATEGORY_ICON: Record<
  NotificationCategory,
  React.ComponentType<{ className?: string }>
> = {
  payment: CreditCard,
  usage: AlertTriangle,
  onboarding: CheckCircle2,
  user: UserPlus,
  subscription: Bell,
  renewal: CalendarClock,
};

export default function NotificationsPage() {
  const dispatch = useAppDispatch();
  const notifQ = useGetNotificationsQuery();
  const triggersQ = useGetNotificationTriggersQuery();
  const [updateTrigger] = useUpdateNotificationTriggerMutation();

  const notifications = notifQ.data ?? [];
  const triggers = triggersQ.data ?? [];

  const handleToggle = async (id: string, description: string, next: boolean) => {
    try {
      await updateTrigger({ id, enabled: next }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${description} · ${next ? 'enabled' : 'disabled'}`,
        }),
      );
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not update trigger.',
        }),
      );
    }
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Notification log and email trigger configuration. Phase 1 is email only — in-app centre lands in Phase 2 per BRD §17."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Notifications' },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent notifications</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {notifQ.isLoading ? (
              <div className="space-y-3 p-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-14" />
                ))}
              </div>
            ) : notifications.length === 0 ? (
              <EmptyState
                icon={<Bell className="h-6 w-6" />}
                title="No recent notifications"
                description="Notifications fired by the system will appear here."
              />
            ) : (
              <ul className="divide-y">
                {notifications.map((n) => (
                  <NotificationRow key={n.id} entry={n} />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Notification triggers</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <p className="px-5 pb-3 text-xs text-muted-foreground">
              Configure which system events dispatch email notifications and to
              whom. Internal alerts respect RBAC — only staff with the relevant
              module permission receive them.
            </p>
            {triggersQ.isLoading ? (
              <div className="space-y-3 p-4">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-12" />
                ))}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Trigger</TableHead>
                    <TableHead>Recipients</TableHead>
                    <TableHead>Channel</TableHead>
                    <TableHead className="text-right">Enabled</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {triggers.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell>
                        <div className="text-sm font-medium">{t.description}</div>
                        <code className="text-[10px] text-muted-foreground">
                          {t.event}
                        </code>
                      </TableCell>
                      <TableCell className="text-xs">{t.recipients}</TableCell>
                      <TableCell className="text-xs capitalize">
                        {t.channel}
                      </TableCell>
                      <TableCell className="text-right">
                        <Switch
                          checked={t.enabled}
                          onCheckedChange={(next) =>
                            handleToggle(t.id, t.description, next)
                          }
                          aria-label={`Toggle ${t.description}`}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function NotificationRow({ entry }: { entry: NotificationEntry }) {
  const s = SEVERITY[entry.severity];
  const Category = CATEGORY_ICON[entry.category];

  return (
    <li className="flex items-start gap-3 p-4">
      <div
        className={cn(
          'grid h-9 w-9 shrink-0 place-items-center rounded-full',
          s.className,
        )}
        aria-hidden
      >
        <Category className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="text-sm font-medium">{entry.title}</div>
          <div className="shrink-0 text-xs text-muted-foreground">
            {formatDate(entry.occurredAt, 'dd MMM · HH:mm')}
          </div>
        </div>
        <div className="mt-0.5 text-xs text-muted-foreground">{entry.detail}</div>
        {entry.clientId ? (
          <Link
            to={`/clients/${entry.clientId}`}
            className="mt-1 inline-block text-[11px] font-medium text-primary hover:underline"
          >
            {entry.clientName ?? entry.clientId}
          </Link>
        ) : null}
      </div>
    </li>
  );
}
