import { Bell, ChevronDown, Plus, SquarePen } from "lucide-react";
import { Fragment, useState } from "react";
import { Link } from "react-router-dom";

import { useAppDispatch } from "@/app/hooks";
import { EmptyState } from "@/components/EmptyState";
import { TableMessageRow } from "@/components/TableStates";
import { PageHeader } from "@/components/PageHeader";
import { DEFAULT_PAGE_SIZE, DisabledPaginationFooter, PaginationFooter } from "@/components/PaginationFooter";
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
import { AddTriggerDialog, type NewTriggerInput } from "@/features/notifications/AddTriggerDialog";
import { EditTriggerDialog, type EditTriggerInput } from "@/features/notifications/EditTriggerDialog";
import {
  useCreateNotificationTriggerMutation,
  useGetNotificationTriggersQuery,
  useGetNotificationsQuery,
  useUpdateNotificationTriggerChannelMutation,
  useUpdateNotificationTriggerContentMutation,
  useUpdateNotificationTriggerDescriptionMutation,
  useUpdateNotificationTriggerEnabledMutation,
  useUpdateNotificationTriggerRolesMutation,
} from "@/features/notifications/api";
import { CATEGORY_ICON, SEVERITY } from "@/features/notifications/notificationVisuals";
import { groupTriggers } from "@/features/notifications/triggerGroups";
import { toastPushed } from "@/features/ui/toastSlice";
import { isDuplicateConflict, parseApiError } from "@/lib/api/apiError";
import { formatDateTime } from "@/lib/format";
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
  const [updateDescription, { isLoading: isSavingDescription }] =
    useUpdateNotificationTriggerDescriptionMutation();
  const [updateContent, { isLoading: isSavingContent }] =
    useUpdateNotificationTriggerContentMutation();
  const [createTrigger, { isLoading: isCreatingTrigger }] =
    useCreateNotificationTriggerMutation();
  const isSavingEdit = isSavingRoles || isSavingDescription || isSavingContent;
  // Trigger sections the admin has folded away (by group key).
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
  const [editTarget, setEditTarget] = useState<NotificationTrigger | null>(
    null,
  );
  const [addingTrigger, setAddingTrigger] = useState(false);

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

  // Combined edit dialog — only fires a mutation per field that actually
  // changed from what the dialog opened with (editTarget), not all three
  // unconditionally, so e.g. just renaming the description doesn't also
  // issue a no-op channel/roles PATCH.
  const handleSaveEdit = async (input: EditTriggerInput) => {
    if (!editTarget) return;
    try {
      const calls: Promise<unknown>[] = [];
      if (input.description !== editTarget.description) {
        calls.push(updateDescription({ id: editTarget.id, description: input.description }).unwrap());
      }
      if (input.channel !== editTarget.channel) {
        calls.push(updateChannel({ id: editTarget.id, channel: input.channel }).unwrap());
      }
      const sameRoles =
        input.roleIds.length === editTarget.roleIds.length &&
        input.roleIds.every((id) => editTarget.roleIds.includes(id));
      if (!sameRoles) {
        calls.push(updateRoles({ id: editTarget.id, roleIds: input.roleIds }).unwrap());
      }
      const contentChanged =
        input.inAppTitleTemplate !== (editTarget.inAppTitleTemplate ?? "") ||
        input.inAppDetailTemplate !== (editTarget.inAppDetailTemplate ?? "") ||
        input.emailSubjectTemplate !== (editTarget.emailSubjectTemplate ?? "") ||
        input.emailBodyTemplate !== (editTarget.emailBodyTemplate ?? "");
      if (contentChanged) {
        calls.push(
          updateContent({
            id: editTarget.id,
            inAppTitleTemplate: input.inAppTitleTemplate,
            inAppDetailTemplate: input.inAppDetailTemplate,
            emailSubjectTemplate: input.emailSubjectTemplate,
            emailBodyTemplate: input.emailBodyTemplate,
          }).unwrap(),
        );
      }
      await Promise.all(calls);
      dispatch(
        toastPushed({
          variant: "success",
          message: `${input.description} · trigger updated`,
        }),
      );
      setEditTarget(null);
    } catch (err) {
      const parsed = parseApiError(err, "Could not update trigger.");
      dispatch(toastPushed({ variant: "destructive", message: parsed.message }));
    }
  };

  const handleCreateTrigger = async (input: NewTriggerInput) => {
    try {
      await createTrigger(input).unwrap();
      dispatch(
        toastPushed({
          variant: "success",
          message: `${input.description} · trigger created`,
        }),
      );
      setAddingTrigger(false);
    } catch (err) {
      const parsed = parseApiError(err, "Could not create trigger.");
      dispatch(
        toastPushed({
          variant: "destructive",
          message: isDuplicateConflict(parsed)
            ? `A trigger with event key "${input.eventKey}" already exists.`
            : parsed.message,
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

      {/* Side by side only from 2xl — below that the triggers table needs
          the full width. Each card keeps a usable height; the page scrolls
          when both don't fit. */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 2xl:grid-cols-2">
        <Card className="flex min-h-[420px] flex-col">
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
          ) : (
            <DisabledPaginationFooter pageSize={pageSize} />
          )}
        </Card>

        <Card className="flex min-h-[420px] flex-col">
          <CardHeader className="shrink-0 flex-row items-center justify-between space-y-0">
            <CardTitle>Notification triggers</CardTitle>
            <Button size="sm" onClick={() => setAddingTrigger(true)}>
              <Plus className="h-4 w-4" />
              Add trigger
            </Button>
          </CardHeader>
          <CardContent className="flex min-h-0 flex-1 flex-col p-0">
            <p className="shrink-0 px-5 pb-3 text-xs text-muted-foreground">
              Configure which system events notify staff, who gets notified,
              and whether delivery is by Email, Internal (the bell + feed on
              this page), or Both. Internal alerts respect RBAC — only staff
              with the relevant module permission receive them.
            </p>
            {/* One sideways scroller around both tables, so the header and
                rows keep their shared column widths on a narrow screen. */}
            <div className="min-h-0 flex-1 overflow-x-auto">
            <div className="flex h-full min-w-[740px] flex-col">
                {/* Column headers show while the triggers load; only the
                    rows below wait. */}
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
                  <TriggerColumns />
                  <TableHeader>
                    <TableRow>
                      <TableHead className="bg-muted/50">
                        Trigger
                      </TableHead>
                      <TableHead className="bg-muted/50">
                        Target Roles
                      </TableHead>
                      <TableHead className="bg-muted/50">
                        Channel
                      </TableHead>
                      <TableHead className="bg-muted/50 text-right">
                        Enabled
                      </TableHead>
                      <TableHead className="bg-muted/50 text-right">
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                </Table>
                {triggersQ.isLoading ? (
                  <div className="space-y-3 p-4">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Skeleton key={i} className="h-12" />
                    ))}
                  </div>
                ) : (
                <Table
                  wrapperClassName="min-h-0 flex-1"
                  className={triggers.length === 0 ? "h-full table-fixed" : "table-fixed"}
                >
                  <TriggerColumns />
                  <TableBody>
                    {triggers.length === 0 ? (
                      <TableMessageRow>
                        <EmptyState
                          variant="inline"
                          title="No notification triggers yet"
                          description="Add a trigger to notify staff when a system event happens."
                        />
                      </TableMessageRow>
                    ) : null}
                    {groupTriggers(triggers).map((group) => {
                      const collapsed = collapsedGroups.has(group.key);
                      return (
                        <Fragment key={group.key}>
                          <TableRow className="bg-muted/40 hover:bg-muted/40">
                            <TableCell colSpan={5} className="py-2">
                              <button
                                type="button"
                                className="flex w-full items-center gap-2 text-left"
                                aria-expanded={!collapsed}
                                onClick={() =>
                                  setCollapsedGroups((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(group.key)) next.delete(group.key);
                                    else next.add(group.key);
                                    return next;
                                  })
                                }
                              >
                                <ChevronDown
                                  className={`h-4 w-4 text-muted-foreground transition-transform ${collapsed ? '-rotate-90' : ''}`}
                                  aria-hidden
                                />
                                <span className="text-xs font-semibold uppercase tracking-wide">{group.label}</span>
                                <span className="text-xs text-muted-foreground">
                                  {group.items.length} trigger{group.items.length === 1 ? '' : 's'}
                                  {' · '}
                                  {group.items.filter((i) => i.enabled).length} enabled
                                </span>
                              </button>
                            </TableCell>
                          </TableRow>
                          {!collapsed && group.items.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell>
                          <div className="text-sm font-medium [overflow-wrap:anywhere]">
                            {t.description}
                          </div>
                          <code className="text-[10px] text-muted-foreground [overflow-wrap:anywhere]">
                            {t.event}
                          </code>
                        </TableCell>
                        <TableCell>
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
                        <TableCell>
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
                        <TableCell className="text-right">
                          <Switch
                            checked={t.enabled}
                            onCheckedChange={(next) =>
                              handleToggle(t.id, t.description, next)
                            }
                            aria-label={`Toggle ${t.description}`}
                          />
                        </TableCell>
                        <TableCell className="text-right">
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
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
                )}
            </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {editTarget && (
        <EditTriggerDialog
          key={editTarget.id}
          trigger={editTarget}
          open={!!editTarget}
          onOpenChange={(open) => {
            if (!open) setEditTarget(null);
          }}
          onSave={handleSaveEdit}
          saving={isSavingEdit}
        />
      )}

      <AddTriggerDialog
        open={addingTrigger}
        onOpenChange={setAddingTrigger}
        onSave={handleCreateTrigger}
        saving={isCreatingTrigger}
      />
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
            {formatDateTime(entry.createdAt, { short: true })}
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

/**
 * The trigger header and body are separate tables that must line up. Fixed
 * table layout takes its column widths from the first row — in the body
 * that's a full-width group row — so both tables declare them here.
 */
function TriggerColumns() {
  return (
    <colgroup>
      {['34%', '20%', '18%', '14%', '14%'].map((width, i) => (
        <col key={i} style={{ width }} />
      ))}
    </colgroup>
  );
}
