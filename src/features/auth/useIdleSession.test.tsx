// Spec: ancilebackend/.ai-context/specs/dpop-session-security.spec.md — "Idle timeout warning"

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IDLE_WARNING_MS, KEEP_ALIVE_INTERVAL_MS, useIdleSession } from './useIdleSession';

const token = vi.hoisted(() => ({ issuedAt: 0, refresh: vi.fn() }));

vi.mock('@/lib/auth/tokenManager', () => ({
  tokenIssuedAt: () => token.issuedAt,
  refreshAccessToken: token.refresh,
}));

const IDLE_SECONDS = 900;

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function pressKey() {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
  });
}

describe('useIdleSession', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    token.issuedAt = Date.now();
    token.refresh.mockReset().mockResolvedValue('refreshed');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows no warning until the last two minutes, then counts down', () => {
    const onTimeout = vi.fn();
    const { result } = renderHook(() => useIdleSession({ idleTimeoutSeconds: IDLE_SECONDS, onTimeout }));

    advance(IDLE_SECONDS * 1000 - IDLE_WARNING_MS - 2000);
    expect(result.current.secondsLeft).toBeNull();

    advance(3000);
    expect(result.current.secondsLeft).toBe(119);
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('signs out once the idle limit passes without activity', () => {
    const onTimeout = vi.fn();
    renderHook(() => useIdleSession({ idleTimeoutSeconds: IDLE_SECONDS, onTimeout }));

    advance(IDLE_SECONDS * 1000 + 1000);
    advance(5000);

    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it('activity restarts the idle clock', () => {
    const onTimeout = vi.fn();
    const { result } = renderHook(() => useIdleSession({ idleTimeoutSeconds: IDLE_SECONDS, onTimeout }));

    advance(IDLE_SECONDS * 1000 - 60_000);
    expect(result.current.secondsLeft).not.toBeNull();
    pressKey();
    advance(1000);

    expect(result.current.secondsLeft).toBeNull();
    advance(IDLE_SECONDS * 1000 - 10_000);
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('renews the server session in the background while the user is active', () => {
    renderHook(() => useIdleSession({ idleTimeoutSeconds: IDLE_SECONDS, onTimeout: vi.fn() }));

    advance(10_000);
    pressKey();
    advance(KEEP_ALIVE_INTERVAL_MS);

    expect(token.refresh).toHaveBeenCalledTimes(1);
  });

  it('does not renew the session for a user who is not active', () => {
    renderHook(() => useIdleSession({ idleTimeoutSeconds: IDLE_SECONDS, onTimeout: vi.fn() }));

    advance(5 * KEEP_ALIVE_INTERVAL_MS);

    expect(token.refresh).not.toHaveBeenCalled();
  });

  it('"Stay signed in" hides the warning and renews the session now', () => {
    const { result } = renderHook(() =>
      useIdleSession({ idleTimeoutSeconds: IDLE_SECONDS, onTimeout: vi.fn() }),
    );
    advance(IDLE_SECONDS * 1000 - 30_000);
    expect(result.current.secondsLeft).not.toBeNull();

    act(() => result.current.stayActive());

    expect(result.current.secondsLeft).toBeNull();
    expect(token.refresh).toHaveBeenCalledTimes(1);
  });
});
