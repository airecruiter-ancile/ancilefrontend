// Spec: ancilebackend/.ai-context/specs/dpop-session-security.spec.md — "Frontend"

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resetDpopStateForTests } from './dpop';
import {
  authFetch,
  ensureFreshAccessToken,
  getAccessToken,
  refreshAccessToken,
  resetTokenManagerForTests,
  sessionIdleTimeoutSeconds,
  setAccessToken,
  tokenIssuedAt,
} from './tokenManager';

const API = 'https://uat.bm-api.example.com/api/v1';

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function proofPayload(request: Request): Record<string, unknown> {
  const part = (request.headers.get('DPoP') ?? '').split('.')[1] ?? '';
  const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as Record<
    string,
    unknown
  >;
}

/** A fake backend: `/auth/refresh` issues tokens `t1`, `t2`, …; `handler` answers the rest. */
function fakeBackend(handler: (request: Request) => Response | Promise<Response>) {
  const requests: Request[] = [];
  let issued = 0;
  const fetchMock = vi.fn(async (request: Request) => {
    requests.push(request.clone());
    if (request.url.endsWith('/auth/refresh')) {
      issued += 1;
      return json(200, { data: { accessToken: `t${issued}`, tokenType: 'DPoP', expiresIn: 300 } });
    }
    return handler(request);
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    requests,
    refreshCalls: () => requests.filter((r) => r.url.endsWith('/auth/refresh')).length,
  };
}

describe('tokenManager — in-memory DPoP access token', () => {
  let setItem: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    resetTokenManagerForTests();
    resetDpopStateForTests();
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    setItem = vi.spyOn(Storage.prototype, 'setItem');
  });

  afterEach(() => {
    // Zero tokens in localStorage/sessionStorage, whatever the test did.
    expect(setItem).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends `Authorization: DPoP <token>` with a proof bound to that token (ath), cookies included', async () => {
    setAccessToken({ accessToken: 'live-token', tokenType: 'DPoP', expiresIn: 300 });
    const backend = fakeBackend(() => json(200, { data: [] }));

    await authFetch(`${API}/form-templates?page=1`);

    const [request] = backend.requests;
    expect(request?.headers.get('Authorization')).toBe('DPoP live-token');
    expect(request?.credentials).toBe('include');
    expect(proofPayload(request!)).toMatchObject({
      htm: 'GET',
      htu: `${API}/form-templates`,
    });
    expect(proofPayload(request!).ath).toBeTruthy();
    expect(request?.url).not.toContain('live-token');
  });

  it('silent refresh on load: no token yet → POST /auth/refresh (cookie + proof) first', async () => {
    const backend = fakeBackend(() => json(200, { data: {} }));

    await authFetch(`${API}/auth/me`);

    expect(backend.requests[0]?.url).toMatch(/\/api\/v1\/auth\/refresh$/);
    expect(backend.requests[0]?.method).toBe('POST');
    expect(backend.requests[0]?.headers.get('DPoP')).toBeTruthy();
    expect(backend.requests[0]?.headers.get('Authorization')).toBeNull();
    expect(backend.requests[1]?.headers.get('Authorization')).toBe('DPoP t1');
    expect(getAccessToken()).toBe('t1');
  });

  it('single-flight: concurrent 401s trigger exactly one /auth/refresh, then each request retries once', async () => {
    setAccessToken({ accessToken: 'expired-on-server', tokenType: 'DPoP', expiresIn: 300 });
    const backend = fakeBackend((request) =>
      request.headers.get('Authorization') === 'DPoP t1'
        ? json(200, { data: 'ok' })
        : json(401, { error: { code: 'UNAUTHENTICATED' } }, {
            'WWW-Authenticate': 'DPoP error="invalid_token"',
          }),
    );

    const responses = await Promise.all([
      authFetch(`${API}/a`),
      authFetch(`${API}/b`),
      authFetch(`${API}/c`, { method: 'POST', body: JSON.stringify({ x: 1 }) }),
    ]);

    expect(backend.refreshCalls()).toBe(1);
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200]);
    // The retried POST still carries its body.
    const retriedPost = backend.requests.filter((r) => r.url.endsWith('/c')).at(-1)!;
    expect(await retriedPost.json()).toEqual({ x: 1 });
  });

  it('answers a use_dpop_nonce challenge by retrying once with the server nonce', async () => {
    setAccessToken({ accessToken: 'live-token', tokenType: 'DPoP', expiresIn: 300 });
    let calls = 0;
    const backend = fakeBackend(() => {
      calls += 1;
      return calls === 1
        ? json(401, { error: { code: 'USE_DPOP_NONCE' } }, {
            'WWW-Authenticate': 'DPoP error="use_dpop_nonce"',
            'DPoP-Nonce': 'nonce-from-server',
          })
        : json(200, { data: 'ok' });
    });

    const response = await authFetch(`${API}/clients`);

    expect(response.status).toBe(200);
    expect(backend.refreshCalls()).toBe(0);
    expect(proofPayload(backend.requests[1]!).nonce).toBe('nonce-from-server');
  });

  it('a refused refresh (idle timeout, revoked, reuse) signs this tab out', async () => {
    setAccessToken({ accessToken: 'old', tokenType: 'DPoP', expiresIn: 300 });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(401, { error: { code: 'SESSION_EXPIRED' } })),
    );

    await expect(refreshAccessToken()).resolves.toBe('signed-out');
    expect(getAccessToken()).toBeNull();
  });

  it('a network failure during refresh is "offline", not a sign-out', async () => {
    setAccessToken({ accessToken: 'still-good', tokenType: 'DPoP', expiresIn: 300 });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(refreshAccessToken()).resolves.toBe('offline');
    expect(getAccessToken()).toBe('still-good');
  });

  it('refreshes ahead of expiry instead of sending a token about to die', async () => {
    setAccessToken({ accessToken: 'nearly-expired', tokenType: 'DPoP', expiresIn: 20 });
    fakeBackend(() => json(200, {}));

    await expect(ensureFreshAccessToken()).resolves.toBe('t1');
  });

  it('serialises refreshes across tabs with a Web Lock', async () => {
    const request = vi.fn((_name: string, run: () => Promise<unknown>) => run());
    vi.stubGlobal('navigator', { ...navigator, locks: { request } });
    fakeBackend(() => json(200, {}));

    await refreshAccessToken();

    expect(request).toHaveBeenCalledWith('ancile-bm-refresh', expect.any(Function));
  });

  // 2026-12-21, found live: on the public registration pages (nobody signed
  // in) every API call was preceded by a POST /auth/refresh that 401'd.
  it('once refused, requests stop trying to refresh — until a sign-in', async () => {
    const requests: Request[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        requests.push(request);
        return request.url.endsWith('/auth/refresh')
          ? json(401, { error: { code: 'UNAUTHENTICATED' } })
          : json(200, { data: [] });
      }),
    );
    const refreshes = () => requests.filter((r) => r.url.endsWith('/auth/refresh')).length;

    await authFetch(`${API}/external/packages/catalog`);
    await authFetch(`${API}/external/package-categories/dropdown`);
    await authFetch(`${API}/external/form-templates`);

    expect(refreshes()).toBe(1);
    expect(requests.filter((r) => !r.url.endsWith('/auth/refresh'))).toHaveLength(3);

    // An explicit refresh (session restore) still goes out, and a sign-in
    // brings the normal refresh-ahead-of-expiry back.
    await refreshAccessToken();
    expect(refreshes()).toBe(2);
    setAccessToken({ accessToken: 'signed-in', tokenType: 'DPoP', expiresIn: 20 });
    await ensureFreshAccessToken();
    expect(refreshes()).toBe(3);
  });

  it('remembers when the token was issued and the server idle limit (for the idle warning)', () => {
    expect(tokenIssuedAt()).toBe(0);
    expect(sessionIdleTimeoutSeconds()).toBe(900);

    const before = Date.now();
    setAccessToken({ accessToken: 't', tokenType: 'DPoP', expiresIn: 300, idleTimeoutSeconds: 600 });

    expect(tokenIssuedAt()).toBeGreaterThanOrEqual(before);
    expect(sessionIdleTimeoutSeconds()).toBe(600);
  });
});
