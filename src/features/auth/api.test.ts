// Spec: ancilebackend/.ai-context/specs/internal-auth-sso.spec.md
// Revision: Local Dev Bypass Login
//
// RED PHASE — devLogin does not exist yet on first run.

import { afterEach, describe, expect, it, vi } from 'vitest';

import { devLogin } from './api';

function mockFetchOnce(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('devLogin (Local Dev Bypass Login revision)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('POSTs email/password to /auth/dev-login and returns the token', async () => {
    const fetchMock = mockFetchOnce(200, { data: { accessToken: 'signed.jwt.token' } });

    const token = await devLogin('alice@ancile.com', '123456');

    expect(token).toBe('signed.jwt.token');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/auth\/dev-login$/);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ email: 'alice@ancile.com', password: '123456' });
  });

  it('throws with the backend message on failure (e.g. wrong password)', async () => {
    mockFetchOnce(401, { message: 'Invalid credentials' });

    await expect(devLogin('alice@ancile.com', 'wrong')).rejects.toThrow('Invalid credentials');
  });
});
