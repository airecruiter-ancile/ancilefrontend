import { Bell, SquarePen } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { useAppDispatch } from "@/app/hooks";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { DEFAULT_PAGE_SIZE, PaginationFooter } from "@/components/PaginationFooter";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { EditTriggerRolesDialog } from "@/features/notifications/EditTriggerRolesDialog";
import {
  useGetNotificationTriggersQuery,
  useGetNotificationsQuery,
  useUpdateNotificationTriggerChannelMutation,
  useUpdateNotificationTriggerEnabledMutation,
  useUpdateNotificationTriggerRolesMutation,
} from "@/features/notifications/api";
import { CATEGORY_ICON, SEVERITY } from "@/features/notifications/notificationVisuals";
import { toastPushed } from "@/features/ui/toastSlice";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { NotificationEntry, NotificationTrigger } from "@/types/domain";

const ROLE_CHIP_VARIANTS: NonNullable<BadgeProps["variant"]>[] = [
  "secondary",
  "info",
  "purple",
  "success",
  "warning",
];

function roleChipVariant(name: string): BadgeProps["variant"] {
  let hash = 0;
  for (let i = 0; i < name.length; i++)
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return ROLE_CHIP_VARIANTS[hash % ROLE_CHIP_VARIANTS.length];
}

const CHANNEL_LABEL: Record<NotificationTrigger["channel"], string> = {
  email: "Email",
  inapp: "Internal",
  both: "Both",
};

export default function NotificationsPage() {
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const notifQ = useGetNotificationsQuery({ page, pageSize });
  const triggersQ = useGetNotificationTriggersQuery();
  const [updateEnabled] = useUpdateNotificationTriggerEnabledMutation();
  const [updateChannel] = useUpdateNotificationTriggerChannelMutation();
  const [updateRoles, { isLoading: isSavingRoles }] =
    useUpdateNotificationTriggerRolesMutation();
  const [editTarget, setEditTarget] = useState<NotificationTrigger | null>(
    null,
  );

  const notifications = notifQ.data?.rows ?? [];
  const triggers = triggersQ.data ?? [];

  const handleToggle = async (
    id: string,
    description: string,
    next: boolean,
  ) => {
    try {
      await updateEnabled({ id, enabled: next }).unwrap();
      dispatch(
        toastPushed({
          variant: "success",
          message: `${description} · ${next ? "enabled" : "disabled"}`,
        }),
      );
    } catch {
      dispatch(
        toastPushed({
          variant: "destructive",
          message: "Could not update trigger.",
        }),
      );
    }
  };

  const handleChannelChange = async (
    id: string,
    description: string,
    channel: NotificationTrigger["channel"],
  ) => {
    try {
      await updateChannel({ id, channel }).unwrap();
      dispatch(
        toastPushed({
          variant: "success",
          message: `${description} · channel set to ${CHANNEL_LABEL[channel]}`,
        }),
      );
    } catch {
      dispatch(
        toastPushed({
          variant: "destructive",
          message: "Could not update channel.",
        }),
      );
    }
  };

  const handleSaveRoles = async (roleIds: string[]) => {
    if (!editTarget) return;
    try {
      await updateRoles({ id: editTarget.id, roleIds }).unwrap();
      dispatch(
        toastPushed({
          variant: "success",
          message: `${editTarget.description} · target roles updated`,
        }),
      );
      setEditTarget(null);
    } catch {
      dispatch(
        toastPushed({
          variant: "destructive",
          message: "Could not update target roles.",
        }),
      );
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="Notifications"
        description="Notification log and trigger configuration. Email and in-app delivery are both live — set each event's channel below."
        breadcrumbs={[
          { label: "Dashboard", href: "/" },
          { label: "Notifications" },
        ]}
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="flex min-h-0 flex-col">
          <CardHeader className="shrink-0">
            <CardTitle>Recent notifications</CardTitle>
          </CardHeader>
          <CardContent className="flex-1 overflow-y-auto p-0">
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
          {!notifQ.isLoading && notifQ.data && notifications.length > 0 ? (
            <PaginationFooter
              page={notifQ.data.page}
              totalPages={notifQ.data.totalPages}
              total={notifQ.data.total}
              onPageChange={setPage}
              pageSize={pageSize}
              onPageSizeChange={resetToFirstPage(setPageSize)}
            />
          ) : null}
        </Card>

        <Card className="flex min-h-0 flex-col">
          <CardHeader className="shrink-0">
            <CardTitle>Notification triggers</CardTitle>
          </CardHeader>
          <CardContent className="flex min-h-0 flex-1 flex-col p-0">
            <p className="shrink-0 px-5 pb-3 text-xs text-muted-foreground">
              Configure which system events notify staff, who gets notified,
              and whether delivery is by Email, Internal (the bell + feed on
              this page), or Both. Internal alerts respect RBAC — only staff
              with the relevant module permission receive them.
            </p>
            {triggersQ.isLoading ? (
              <div className="space-y-3 p-4">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-12" />
                ))}
              </div>
            ) : (
              <>
                {/* Header rendered as its own non-scrolling table, column
                    widths pinned via table-fixed + explicit percentages so
                    they stay aligned with the body table below. `position:
                    sticky` on a <thead>/<th> inside a real HTML <table> is
                    unreliable across browsers (it doesn't consistently
                    reserve space, causing the header to render overlapping
                    the first body row) — splitting into two tables sharing
                    fixed column widths sidesteps that entirely. */}
                <Table
                  wrapperClassName="shrink-0 overflow-visible"
                  className="table-fixed"
                >
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[32%] bg-muted/50">
                        Trigger
                      </TableHead>
                      <TableHead className="w-[22%] bg-muted/50">
                        Target Roles
                      </TableHead>
                      <TableHead className="w-[14%] bg-muted/50">
                        Channel
                      </TableHead>
                      <TableHead className="w-[16%] bg-muted/50 text-right">
                        Enabled
                      </TableHead>
                      <TableHead className="w-[16%] bg-muted/50 text-right">
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                </Table>
                <Table
                  wrapperClassName="min-h-0 flex-1"
                  className="table-fixed"
                >
                  <TableBody>
                    {triggers.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="w-[32%]">
                          <div className="text-sm font-medium">
                            {t.description}
                          </div>
                          <code className="text-[10px] text-muted-foreground">
                            {t.event}
                          </code>
                        </TableCell>
                        <TableCell className="w-[22%]">
                          <div className="flex flex-wrap gap-1">
                            {t.roleNames.length === 0 ? (
                              <span className="text-xs text-muted-foreground">
                                —
                              </span>
                            ) : (
                              t.roleNames.map((name) => (
                                <Badge
                                  key={name}
                                  variant={roleChipVariant(name)}
                                  className="normal-case"
                                >
                                  {name}
                                </Badge>
                              ))
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="w-[14%]">
                          <Select
                            value={t.channel}
                            onValueChange={(next: NotificationTrigger["channel"]) =>
                              handleChannelChange(t.id, t.description, next)
                            }
                          >
                            <SelectTrigger
                              className="h-8 text-xs"
                              aria-label={`${t.description} · delivery channel`}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="email">{CHANNEL_LABEL.email}</SelectItem>
                              <SelectItem value="inapp">{CHANNEL_LABEL.inapp}</SelectItem>
                              <SelectItem value="both">{CHANNEL_LABEL.both}</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="w-[16%] text-right">
                          <Switch
                            checked={t.enabled}
                            onCheckedChange={(next) =>
                              handleToggle(t.id, t.description, next)
                            }
                            aria-label={`Toggle ${t.description}`}
                          />
                        </TableCell>
                        <TableCell className="w-[16%] text-right">
                          <TooltipProvider delayDuration={300}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-8 w-8"
                                  onClick={() => setEditTarget(t)}
                                >
                                  <SquarePen className="h-4 w-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Edit target roles</TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {editTarget && (
        <EditTriggerRolesDialog
          key={editTarget.id}
          trigger={editTarget}
          open={!!editTarget}
          onOpenChange={(open) => {
            if (!open) setEditTarget(null);
          }}
          onSave={handleSaveRoles}
          saving={isSavingRoles}
        />
      )}
    </div>
  );
}

function NotificationRow({ entry }: { entry: NotificationEntry }) {
  const s = SEVERITY[entry.severity];
  const Category = CATEGORY_ICON[entry.category];

  return (
    <li className="flex items-start gap-3 p-4">
      <div
        className={cn(
          "grid h-9 w-9 shrink-0 place-items-center rounded-full",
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
            {formatDate(entry.createdAt, "dd MMM · HH:mm")}
          </div>
        </div>
        <div className="mt-0.5 text-xs text-muted-foreground">
          {entry.detail}
        </div>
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
