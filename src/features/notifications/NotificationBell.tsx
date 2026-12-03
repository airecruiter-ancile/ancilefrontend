import { Bell, CheckCheck, Mail, MailOpen } from "lucide-react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  useGetNotificationSummaryQuery,
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
} from "@/features/notifications/api";
import { CATEGORY_ICON, SEVERITY } from "@/features/notifications/notificationVisuals";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Bell icon + unread-count badge + a dropdown of the 5 latest unread
 * notifications (notification-center.spec.md). Backed by
 * `GET notification-log/summary`, kept live by `useNotificationSocket`
 * invalidating its cache tag on every pushed WebSocket event — no polling.
 */
export function NotificationBell() {
  const { data } = useGetNotificationSummaryQuery();
  const [markRead] = useMarkNotificationReadMutation();
  const [markAllRead, { isLoading: isMarkingAll }] = useMarkAllNotificationsReadMutation();

  const unreadCount = data?.unreadCount ?? 0;
  const latest = data?.latest ?? [];
  const badgeLabel = unreadCount > 9 ? "9+" : String(unreadCount);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span
              className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-none text-white"
              aria-hidden
            >
              {badgeLabel}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" sideOffset={8} className="w-80 p-0">
        <div className="flex items-center justify-between px-3 py-2">
          <span className="text-sm font-semibold">Notifications</span>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-auto gap-1 p-0 text-xs font-medium text-primary hover:bg-transparent hover:underline"
              disabled={isMarkingAll}
              onClick={() => markAllRead()}
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all as read
            </Button>
          )}
        </div>
        <DropdownMenuSeparator className="m-0" />

        {latest.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">
            You&apos;re all caught up.
          </div>
        ) : (
          <ul className="max-h-80 overflow-y-auto py-1">
            {latest.map((n) => {
              const s = SEVERITY[n.severity];
              const Category = CATEGORY_ICON[n.category];
              return (
                <li key={n.id} className="flex items-start gap-2 px-3 py-2 hover:bg-accent">
                  <div
                    className={cn(
                      "grid h-8 w-8 shrink-0 place-items-center rounded-full",
                      s.className,
                    )}
                    aria-hidden
                  >
                    <Category className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium leading-tight">{n.title}</div>
                    <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                      {n.detail}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {formatDateTime(n.createdAt, { short: true })}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    aria-label={`Mark "${n.title}" as read`}
                    onClick={() => markRead(n.id)}
                  >
                    {n.isRead ? (
                      <MailOpen className="h-4 w-4" />
                    ) : (
                      <Mail className="h-4 w-4" />
                    )}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}

        <DropdownMenuSeparator className="m-0" />
        <DropdownMenuItem
          asChild
          className="justify-center rounded-none py-2 text-sm font-medium text-primary"
        >
          <Link to="/notifications">View all notifications</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
