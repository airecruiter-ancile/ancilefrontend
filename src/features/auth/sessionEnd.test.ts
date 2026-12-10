// Spec: ancilebackend/.ai-context/specs/dpop-session-security.spec.md — "Idle timeout warning"

import { describe, expect, it } from 'vitest';

import { formatCountdown, loginPath, sessionEndReason } from './sessionEnd';

describe('sessionEnd', () => {
  it('builds the login URL (under the app base path) with the reason the session ended', () => {
    const login = `${import.meta.env.BASE_URL}login`.replace(/\/{2,}/g, '/');
    expect(loginPath()).toBe(login);
    expect(loginPath('idle')).toBe(`${login}?session=idle`);
    expect(loginPath('expired')).toBe(`${login}?session=expired`);
  });

  it('reads only known reasons back from the URL', () => {
    expect(sessionEndReason('idle')).toBe('idle');
    expect(sessionEndReason('expired')).toBe('expired');
    expect(sessionEndReason('other')).toBeNull();
    expect(sessionEndReason(null)).toBeNull();
  });

  it('formats the countdown as m:ss', () => {
    expect(formatCountdown(120)).toBe('2:00');
    expect(formatCountdown(65)).toBe('1:05');
    expect(formatCountdown(9)).toBe('0:09');
  });
});
