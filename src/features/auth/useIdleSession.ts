import { useCallback, useEffect, useRef, useState } from 'react';

import { refreshAccessToken, tokenIssuedAt } from '@/lib/auth/tokenManager';

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
/** While the user is active, the server session is renewed at most this often. */
export const KEEP_ALIVE_INTERVAL_MS = 60_000;
/** How long before the idle limit the warning appears. */
export const IDLE_WARNING_MS = 2 * 60_000;
/** Tabs tell each other about activity at most this often. */
const ACTIVITY_BROADCAST_MS = 15_000;
const TICK_MS = 1000;
const ACTIVITY_CHANNEL = 'ancile-bm-activity';

interface ActivityMessage {
  type: 'activity';
  at: number;
}

export interface IdleSessionOptions {
  idleTimeoutSeconds: number;
  /** Called once when the idle limit is reached. */
  onTimeout: () => void;
}

export interface IdleSession {
  /** Seconds until sign-out while the warning is due, otherwise null. */
  secondsLeft: number | null;
  /** "Stay signed in": counts as activity and renews the session now. */
  stayActive: () => void;
}

function openActivityChannel(onActivity: (at: number) => void): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  const channel = new BroadcastChannel(ACTIVITY_CHANNEL);
  channel.onmessage = (event: MessageEvent<ActivityMessage>) => {
    if (event.data?.type === 'activity') onActivity(event.data.at);
  };
  return channel;
}

/**
 * Inactivity tracking for the signed-in app (dpop-session-security.spec.md,
 * "Idle timeout warning"). Clicks, key presses, scrolling and touches in any
 * of the app's tabs count as activity.
 *
 * The server ends a session whose refresh token goes unused for its idle
 * limit, and typing in the form builder makes no API call — so while the
 * user is active the session is renewed in the background (at most once a
 * minute). After `idleTimeoutSeconds` without activity `onTimeout` runs, with
 * a warning during the last two minutes. The browser's clock runs out a
 * little before the server's, so the user sees why they were signed out.
 */
export function useIdleSession({ idleTimeoutSeconds, onTimeout }: IdleSessionOptions): IdleSession {
  const lastActivity = useRef(Date.now());
  const lastLocalActivity = useRef(Date.now());
  const lastBroadcast = useRef(0);
  const keepAliveInFlight = useRef(false);
  const timedOut = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  const keepAlive = useCallback(() => {
    if (keepAliveInFlight.current) return;
    keepAliveInFlight.current = true;
    // A refused refresh surfaces through the next API call (the session-expired path).
    void refreshAccessToken()
      .catch(() => undefined)
      .finally(() => {
        keepAliveInFlight.current = false;
      });
  }, []);

  const markActive = useCallback((at: number) => {
    lastActivity.current = Math.max(lastActivity.current, at);
    lastLocalActivity.current = Math.max(lastLocalActivity.current, at);
    if (at - lastBroadcast.current >= ACTIVITY_BROADCAST_MS) {
      lastBroadcast.current = at;
      channel.current?.postMessage({ type: 'activity', at } satisfies ActivityMessage);
    }
  }, []);

  useEffect(() => {
    channel.current = openActivityChannel((at) => {
      lastActivity.current = Math.max(lastActivity.current, at);
    });
    const onActivity = () => markActive(Date.now());
    ACTIVITY_EVENTS.forEach((name) =>
      window.addEventListener(name, onActivity, { passive: true, capture: true }),
    );

    const timer = window.setInterval(() => {
      const now = Date.now();
      const remaining = idleTimeoutSeconds * 1000 - (now - lastActivity.current);
      if (remaining <= 0) {
        if (!timedOut.current) {
          timedOut.current = true;
          onTimeoutRef.current();
        }
        return;
      }
      setSecondsLeft(remaining <= IDLE_WARNING_MS ? Math.ceil(remaining / 1000) : null);

      // Renew the server session for activity in this tab since the current token was issued.
      const issuedAt = tokenIssuedAt();
      if (issuedAt > 0 && lastLocalActivity.current > issuedAt && now - issuedAt >= KEEP_ALIVE_INTERVAL_MS) {
        keepAlive();
      }
    }, TICK_MS);

    return () => {
      window.clearInterval(timer);
      ACTIVITY_EVENTS.forEach((name) =>
        window.removeEventListener(name, onActivity, { capture: true }),
      );
      channel.current?.close();
      channel.current = null;
    };
  }, [idleTimeoutSeconds, keepAlive, markActive]);

  const stayActive = useCallback(() => {
    markActive(Date.now());
    setSecondsLeft(null);
    keepAlive();
  }, [keepAlive, markActive]);

  return { secondsLeft, stayActive };
}
