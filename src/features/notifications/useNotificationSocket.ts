import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { selectIsAuthenticated } from '@/features/auth/authSlice';
import {
  notificationsApi,
  toFrontendNotification,
  type BackendNotificationLogEntry,
} from '@/features/notifications/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { baseApi } from '@/lib/api/baseApi';
import { createDpopProof, dpopSupported } from '@/lib/auth/dpop';
import { ensureFreshAccessToken } from '@/lib/auth/tokenManager';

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

/** `logs:changed` → the list queries to refetch. The client Logs tab's
 * summary counts all three logs, so every kind refreshes it too. */
const LOG_TAGS = {
  audit: [{ type: 'AuditLog', id: 'LIST' }],
  error: [{ type: 'ApiErrorLog', id: 'LIST' }],
  sync: [{ type: 'ApiIntegrationLog', id: 'LIST' }],
} as const;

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
 *
 * On `logs:changed` (`{ kind: 'audit' | 'error' | 'sync' }`, pushed when a
 * row is written): invalidates that log's list so an open Audit / Error /
 * Sync Log page shows the new row at once — polling is only the fallback.
 */
export function useNotificationSocket(): void {
  const dispatch = useAppDispatch();
  const authenticated = useAppSelector(selectIsAuthenticated);

  useEffect(() => {
    if (!authenticated) return;

    const socket: Socket = io(`${socketOrigin() ?? ''}/notifications`, {
      // Called on every (re)connect attempt: a current access token plus a
      // fresh DPoP proof for the handshake (dpop-session-security.spec.md).
      auth: (send) => {
        void socketAuth().then(send, () => send({}));
      },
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

    // A row was just written to the Audit / Error / Sync Log — any open
    // page showing that log refetches now (only mounted queries refetch).
    socket.on('logs:changed', ({ kind }: { kind: keyof typeof LOG_TAGS }) => {
      const tags = LOG_TAGS[kind];
      if (!tags) return;
      dispatch(
        baseApi.util.invalidateTags([...tags, { type: 'AuditLog', id: 'CLIENT_SUMMARY' }]),
      );
    });

    return () => {
      socket.disconnect();
    };
  }, [authenticated, dispatch]);
}

/** Handshake credentials: the access token and a proof for `GET <api origin>/socket.io/`. */
async function socketAuth(): Promise<Record<string, string>> {
  const token = await ensureFreshAccessToken();
  if (!token) return {};
  if (!dpopSupported()) return { token };
  const url = `${socketOrigin() ?? window.location.origin}/socket.io/`;
  return { token, dpop: await createDpopProof({ method: 'GET', url, accessToken: token }) };
}
