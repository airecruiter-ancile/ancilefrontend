import { createDpopProof, dpopSupported, rememberDpopNonce } from '@/lib/auth/dpop';

/**
 * Staff access token — in memory only (dpop-session-security.spec.md,
 * "Frontend").
 *
 * The token lives in this module's closure: never in Redux (DevTools),
 * localStorage, sessionStorage or a URL. A reload starts with none and gets
 * one from POST /auth/refresh, which uses the HttpOnly refresh cookie plus a
 * DPoP proof from this browser's non-extractable key — so neither a stolen
 * cookie nor a stolen token works anywhere else.
 */

const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
/** Refresh this long before expiry so a request never leaves with a dying token. */
const EXPIRY_MARGIN_MS = 30_000;
const REFRESH_LOCK = 'ancile-bm-refresh';
/** The backend's SESSION_IDLE_TIMEOUT_SECONDS default, until a token response says otherwise. */
const DEFAULT_IDLE_TIMEOUT_SECONDS = 900;

export interface IssuedAccessToken {
  accessToken: string;
  tokenType: 'DPoP' | 'Bearer';
  /** Seconds until the access token expires. */
  expiresIn: number;
  /** Seconds without activity after which the server ends the session. */
  idleTimeoutSeconds?: number;
}

export type RefreshResult = 'refreshed' | 'signed-out' | 'offline';

let accessToken: string | null = null;
let tokenType: IssuedAccessToken['tokenType'] = 'DPoP';
let expiresAt = 0;
let issuedAt = 0;
let idleTimeoutSeconds = DEFAULT_IDLE_TIMEOUT_SECONDS;
let inflightRefresh: Promise<RefreshResult> | null = null;
// The server said "signed out" (no / refused refresh cookie): requests stop
// asking for a refresh before each call — on the public pages nobody is
// signed in, so that was a failed POST /auth/refresh per request. Cleared by
// a sign-in (setAccessToken); an explicit refreshAccessToken (session
// restore) still asks.
let knownSignedOut = false;
const listeners = new Set<(token: string | null) => void>();

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(issued: IssuedAccessToken): void {
  knownSignedOut = false;
  accessToken = issued.accessToken;
  tokenType = issued.tokenType;
  issuedAt = Date.now();
  expiresAt = issuedAt + issued.expiresIn * 1000;
  if (issued.idleTimeoutSeconds) idleTimeoutSeconds = issued.idleTimeoutSeconds;
  listeners.forEach((listener) => listener(accessToken));
}

/** When the current token was issued (0 when there is none) — each issue renewed the server session. */
export function tokenIssuedAt(): number {
  return issuedAt;
}

/** The server's idle limit, as the last token response reported it. */
export function sessionIdleTimeoutSeconds(): number {
  return idleTimeoutSeconds;
}

export function clearAccessToken(): void {
  accessToken = null;
  expiresAt = 0;
  issuedAt = 0;
  listeners.forEach((listener) => listener(null));
}

/** Called with the new token (or null) whenever it changes. Returns the unsubscribe. */
export function onAccessTokenChange(listener: (token: string | null) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * POST /auth/refresh — single-flight: concurrent callers in this tab share one
 * request, and other tabs wait on a Web Lock. The refresh cookie is shared by
 * every tab and single-use; two tabs presenting it at once would look like a
 * stolen token and end the session, so tabs must take turns (each then sends
 * the cookie the previous one rotated in).
 */
export function refreshAccessToken(): Promise<RefreshResult> {
  inflightRefresh ??= withRefreshLock(doRefresh).finally(() => {
    inflightRefresh = null;
  });
  return inflightRefresh;
}

/** A token good for at least another 30 s, refreshing first when needed; null when signed out. */
export async function ensureFreshAccessToken(): Promise<string | null> {
  if (accessToken && Date.now() < expiresAt - EXPIRY_MARGIN_MS) return accessToken;
  if (!accessToken && knownSignedOut) return null;
  const result = await refreshAccessToken();
  return result === 'refreshed' ? accessToken : null;
}

/**
 * `fetch` for the authenticated API: attaches `Authorization: DPoP <token>`
 * and a fresh proof (with `ath`), refreshing a token about to expire first.
 * A 401 refreshes once — concurrent 401s share that one refresh — and
 * retries the request once with the new token.
 */
export async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const original = new Request(absolute(input), init);
  const token = await ensureFreshAccessToken();
  const response = await dpopFetch(original.clone(), undefined, token);
  if (response.status !== 401 || token === null) return response;

  const retried = await refreshAccessToken();
  if (retried !== 'refreshed') return response;
  return dpopFetch(original, undefined, accessToken);
}

/**
 * `fetch` with a DPoP proof (and the access token, when given) and the
 * cookie-carrying `credentials: 'include'`. Answers a `use_dpop_nonce`
 * challenge by retrying once with the server's new nonce.
 */
export async function dpopFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
  token: string | null = null,
): Promise<Response> {
  const original = new Request(absolute(input), { ...init, credentials: 'include' });
  const send = async (): Promise<Response> => {
    const request = original.clone();
    const headers = new Headers(request.headers);
    if (dpopSupported()) {
      headers.set(
        'DPoP',
        await createDpopProof({ method: request.method, url: request.url, accessToken: token }),
      );
    }
    if (token) headers.set('Authorization', `${dpopSupported() ? 'DPoP' : tokenType} ${token}`);
    const response = await fetch(new Request(request, { headers, credentials: 'include' }));
    rememberDpopNonce(response.headers);
    return response;
  };

  const response = await send();
  // Retried once only — the nonce came with the challenge (rememberDpopNonce).
  return (await isNonceChallenge(response)) ? send() : response;
}

/** Ends this tab's in-memory session — the server side is revoked by POST /auth/logout. */
export function signOutLocally(): void {
  clearAccessToken();
}

/** A relative API path (`/api/v1/...`) resolved against the page, as `fetch` would. */
function absolute(input: RequestInfo | URL): RequestInfo | URL {
  return typeof input === 'string' ? new URL(input, window.location.href).toString() : input;
}

async function doRefresh(): Promise<RefreshResult> {
  let response: Response;
  try {
    response = await dpopFetch(`${BASE}/auth/refresh`, { method: 'POST' });
  } catch {
    return 'offline';
  }
  if (!response.ok) {
    clearAccessToken();
    knownSignedOut = true;
    return 'signed-out';
  }
  const body = (await response.json()) as { data: IssuedAccessToken };
  setAccessToken(body.data);
  return 'refreshed';
}

function withRefreshLock(run: () => Promise<RefreshResult>): Promise<RefreshResult> {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  // `request` resolves with the callback's own result once the lock is released
  // (typed as a promise of the promise; `then` flattens it).
  return locks ? locks.request(REFRESH_LOCK, run).then((result) => result) : run();
}

/** The server wants its nonce in the proof: 401 `WWW-Authenticate: DPoP error="use_dpop_nonce"`, or a 400 USE_DPOP_NONCE from an auth endpoint. */
async function isNonceChallenge(response: Response): Promise<boolean> {
  if (response.headers.get('WWW-Authenticate')?.includes('use_dpop_nonce')) return true;
  if (response.status !== 400) return false;
  try {
    const body = (await response.clone().json()) as { error?: { code?: string } };
    return body.error?.code === 'USE_DPOP_NONCE';
  } catch {
    return false;
  }
}

/** Tests only. */
export function resetTokenManagerForTests(): void {
  accessToken = null;
  expiresAt = 0;
  issuedAt = 0;
  idleTimeoutSeconds = DEFAULT_IDLE_TIMEOUT_SECONDS;
  inflightRefresh = null;
  knownSignedOut = false;
  listeners.clear();
}
