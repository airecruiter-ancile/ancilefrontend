import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { selectAccessToken } from '@/features/auth/authSlice';
import {
  notificationsApi,
  toFrontendNotification,
  type BackendNotificationLogEntry,
} from '@/features/notifications/api';
import { toastPushed } from '@/features/ui/toastSlice';

// VITE_API_BASE_URL is '/api/v1' (relative, proxied) in local dev and an
// absolute URL in some remote setups — either way it's the API path, not a
// socket.io connection target. socket.io connects to an *origin* (host), so
// a relative value resolves to "same origin as the page", which is correct
// here: the backend serves the frontend build itself on one port (main.ts's
// useStaticAssets), and local dev's vite.config.ts proxies '/socket.io' to
// the same backend the '/api' proxy already targets.
function socketOrigin(): string | undefined {
  const base = import.meta.env.VITE_API_BASE_URL;
  if (!base) return undefined;
  try {
    return new URL(base).origin;
  } catch {
    return undefined; // relative path — same-origin connection
  }
}

const SEVERITY_TOAST_VARIANT = {
  info: 'info',
  success: 'success',
  warning: 'warning',
  danger: 'destructive',
} as const;

/**
 * Opens one app-wide WebSocket connection to the backend's `/notifications`
 * namespace (realtime-notifications.spec.md) and keeps it alive for as long
 * as the user is signed in. Mounted once in AppShell.tsx rather than on the
 * Notifications page itself, so a live event still shows a toast even when
 * the user is elsewhere in the app.
 *
 * On each pushed `notification` event: prepends it into the existing
 * `getNotifications` RTK Query cache directly (no refetch needed — the
 * payload is already the full server-shaped entry), invalidates the bell's
 * `SUMMARY` tag so its unread count/list refreshes live too, and surfaces a
 * toast via the app's one global toast surface.
 */
export function useNotificationSocket(): void {
  const dispatch = useAppDispatch();
  const accessToken = useAppSelector(selectAccessToken);

  useEffect(() => {
    if (!accessToken) return;

    const socket: Socket = io(`${socketOrigin() ?? ''}/notifications`, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
    });

    socket.on('notification', (raw: BackendNotificationLogEntry) => {
      const entry = toFrontendNotification(raw);

      // Patches the page-1 cache entry specifically — a newly-pushed
      // notification only ever belongs at the top of the first page; other
      // pages' cached entries (if any) are left untouched.
      dispatch(
        notificationsApi.util.updateQueryData('getNotifications', { page: 1 }, (draft) => {
          draft.rows.unshift(entry);
          draft.total += 1;
        }),
      );
      dispatch(notificationsApi.util.invalidateTags([{ type: 'Notification', id: 'SUMMARY' }]));

      dispatch(
        toastPushed({
          variant: SEVERITY_TOAST_VARIANT[entry.severity],
          message: `${entry.title} · ${entry.detail}`,
        }),
      );
    });

    return () => {
      socket.disconnect();
    };
  }, [accessToken, dispatch]);
}
