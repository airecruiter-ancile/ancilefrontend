// Spec: ancilebackend/.ai-context/specs/dpop-session-security.spec.md — "Frontend"
//
// Page reload / SSO landing on /form-builder: the session is rebuilt from the
// HttpOnly refresh cookie + DPoP proof alone — nothing read from, or written
// to, Web Storage or the URL.

import { configureStore } from '@reduxjs/toolkit';
import { render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { authReducer } from '@/features/auth/authSlice';
import { resetDpopStateForTests } from '@/lib/auth/dpop';
import { getAccessToken, resetTokenManagerForTests } from '@/lib/auth/tokenManager';

import { RequireAuth } from './RequireAuth';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const me = {
  id: 'usr-1',
  email: 'alice@ancile.services',
  displayName: 'Alice Example',
  status: 'ACTIVE',
  roles: [{ roleCode: 'ADMIN', roleName: 'Admin' }],
  lastLoginAt: null,
  permissions: ['forms:view'],
  isSuperAdmin: false,
};

function LoginProbe() {
  const location = useLocation();
  return <p>login page {location.search}</p>;
}

function renderAt(path: string) {
  const store = configureStore({ reducer: { auth: authReducer } });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/form-builder"
            element={
              <RequireAuth>
                <p>form builder</p>
              </RequireAuth>
            }
          />
          <Route path="/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
  return store;
}

describe('RequireAuth — silent refresh bootstrap', () => {
  let setItem: ReturnType<typeof vi.spyOn>;
  let requests: Request[];

  beforeEach(() => {
    resetTokenManagerForTests();
    resetDpopStateForTests();
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    localStorage.clear();
    requests = [];
    setItem = vi.spyOn(Storage.prototype, 'setItem');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('rebuilds the session on /form-builder from the refresh cookie + DPoP proof, storing no token anywhere', async () => {
    localStorage.setItem('ancile_access_token', 'legacy.jwt.from-old-release');
    setItem.mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        requests.push(request);
        return request.url.endsWith('/auth/refresh')
          ? json(200, { data: { accessToken: 'memory-only', tokenType: 'DPoP', expiresIn: 300 } })
          : json(200, { data: me });
      }),
    );

    const store = renderAt('/form-builder');

    expect(await screen.findByText('form builder')).toBeInTheDocument();
    expect(store.getState().auth.session?.email).toBe('alice@ancile.services');
    expect(requests[0]?.url).toMatch(/\/auth\/refresh$/);
    expect(requests[0]?.credentials).toBe('include');
    expect(requests[0]?.headers.get('DPoP')).toBeTruthy();
    expect(requests[1]?.headers.get('Authorization')).toBe('DPoP memory-only');
    expect(getAccessToken()).toBe('memory-only');
    // Zero tokens in Web Storage or URLs; the old persisted copy is gone.
    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage.getItem('ancile_access_token')).toBeNull();
    expect(JSON.stringify(store.getState())).not.toContain('memory-only');
    expect(requests.some((request) => request.url.includes('memory-only'))).toBe(false);
  });

  it('sends the visitor to /login when there is no live session (refresh refused)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(401, { error: { code: 'SESSION_EXPIRED' } })),
    );

    renderAt('/form-builder');

    expect(await screen.findByText(/login page/)).toBeInTheDocument();
    expect(getAccessToken()).toBeNull();
  });

  it('never reads a token from the URL (the old ?token= callback param is ignored)', async () => {
    const fetchMock = vi.fn<(request: Request) => Promise<Response>>(async () =>
      json(401, { error: { code: 'SESSION_EXPIRED' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderAt('/form-builder?token=attacker.supplied.jwt');

    await waitFor(() => expect(screen.getByText(/login page/)).toBeInTheDocument());
    const sent = fetchMock.mock.calls.map(([request]) => request);
    expect(sent.every((request) => request.headers.get('Authorization') === null)).toBe(true);
    expect(getAccessToken()).toBeNull();
  });
});
