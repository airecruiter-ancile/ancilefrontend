// sessionStorage key for the ClientUser bearer token — deliberately a
// different key from RequireAuth's staff `ancile_access_token`, so a staff
// session and a client session can coexist in the same browser tab without
// overwriting each other.
const CLIENT_JWT_KEY = 'ancile_client_access_token';

export function storeClientToken(token: string): void {
  try {
    sessionStorage.setItem(CLIENT_JWT_KEY, token);
  } catch {
    // ignore — worst case, a page reload requires signing in again
  }
}

export function getStoredClientToken(): string | null {
  try {
    return sessionStorage.getItem(CLIENT_JWT_KEY);
  } catch {
    return null;
  }
}

export function clearStoredClientToken(): void {
  try {
    sessionStorage.removeItem(CLIENT_JWT_KEY);
  } catch {
    // ignore
  }
}
