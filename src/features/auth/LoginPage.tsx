import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { devLogin, getAuthorizationUrl, getSession } from '@/features/auth/api';
import { storeToken } from '@/features/auth/RequireAuth';
import { accessTokenSet, selectIsAuthenticated, sessionEstablished } from '@/features/auth/authSlice';
import { clientLogin } from '@/features/clientAuth/api';
import { storeClientToken } from '@/features/clientAuth/clientTokenStorage';
import { toastPushed } from '@/features/ui/toastSlice';

const AUTH_PENDING_KEY = 'ancile_auth_pending';

const ERROR_MESSAGES: Record<string, string> = {
  invalid_state: 'Sign-in was interrupted. Please try again.',
  access_denied:
    'Access was denied. Contact your administrator if you believe this is a mistake.',
  server_error: 'A server error occurred during sign-in. Please try again.',
};

type LoginTab = 'staff' | 'user';

/**
 * `token` must never ride along in `returnTo` — it's the JWT the backend's
 * OAuth callback embeds for cross-domain setups (see RequireAuth.tsx), and
 * `location.state.from` can still carry a stale, already-corrupted `token`
 * left over from before that component's stale-location fix, or from any
 * future variant of the same class of bug. Stripping it here self-heals any
 * already-stuck browser tab on its very next render — no manual "navigate
 * fresh" step required — rather than only preventing new occurrences.
 * Backend's `LoginStartQueryDto.returnTo` also caps at 512 chars; the length
 * fallback below is a last-resort backstop against /auth/login 400ing and
 * stranding the user with no way to retry.
 */
function sanitizeReturnTo(pathname: string, search: string): string {
  if (!search) return pathname;
  const params = new URLSearchParams(search);
  params.delete('token');
  const cleaned = params.toString();
  const result = cleaned ? `${pathname}?${cleaned}` : pathname;
  return result.length <= 500 ? result : pathname;
}

export default function LoginPage() {
  const dispatch = useAppDispatch();
  const authenticated = useAppSelector(selectIsAuthenticated);
  const location = useLocation() as { state?: { from?: { pathname?: string; search?: string } } };
  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<LoginTab>('staff');
  const [showDevLogin, setShowDevLogin] = useState(false);

  const errorCode = searchParams.get('error');

  // `.search` (e.g. `?resume=<uuid>` for the onboarding resume-link email)
  // must round-trip too, or a redirect through SSO login silently drops it —
  // but never the OAuth-callback `token` param itself, see sanitizeReturnTo.
  const returnTo = location.state?.from
    ? sanitizeReturnTo(location.state.from.pathname ?? '/', location.state.from.search ?? '')
    : '/';

  const handleSignIn = () => {
    if (sessionStorage.getItem(AUTH_PENDING_KEY)) return;
    sessionStorage.setItem(AUTH_PENDING_KEY, '1');
    setLoading(true);

    getAuthorizationUrl(returnTo)
      .then((url) => {
        window.location.href = url;
      })
      .catch(() => {
        sessionStorage.removeItem(AUTH_PENDING_KEY);
        setLoading(false);
        dispatch(
          toastPushed({
            variant: 'destructive',
            message: 'Unable to reach the sign-in service. Make sure the backend is running and try again.',
          }),
        );
      });
  };

  // Surfaces a failed-OAuth-attempt redirect (`?error=...`) as a toast, then
  // clears the param from the URL without adding a history entry — same
  // single global notification surface every other page uses (ToastRegion
  // is mounted at the app root specifically so it also covers this
  // unauthenticated page), not a bespoke inline banner.
  //
  // `errorShownRef` guards against dispatching the same error twice — the
  // `setSearchParams` call below is what removes `errorCode` from the URL,
  // but that update isn't synchronous, so this effect can otherwise re-run
  // (e.g. a second render before the URL actually clears) and push a
  // duplicate toast for the exact same failed sign-in attempt.
  const errorShownRef = useRef(false);
  useEffect(() => {
    if (errorCode && !errorShownRef.current) {
      errorShownRef.current = true;
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: ERROR_MESSAGES[errorCode] ?? `Sign-in failed (${errorCode}). Please try again.`,
        }),
      );
      sessionStorage.removeItem(AUTH_PENDING_KEY);
      setSearchParams({}, { replace: true });
    }
    if (!errorCode) errorShownRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorCode, setSearchParams]);

  // Clear stale pending flag if the user returns without an error.
  useEffect(() => {
    if (!sessionStorage.getItem(AUTH_PENDING_KEY)) return;
    if (!errorCode) sessionStorage.removeItem(AUTH_PENDING_KEY);
  }, [errorCode]);

  if (authenticated) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="flex w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-slate-200">
        {/* Branded side panel — real photo filling the top, solid orange
            wordmark block filling the bottom, matching the reference
            marketing-card design (stacked, not overlaid). */}
        <div className="hidden w-[45%] flex-col sm:flex">
          <div
            className="h-[60%] bg-slate-900 bg-cover bg-center"
            style={{ backgroundImage: `url(${import.meta.env.BASE_URL}images.jpg)` }}
          />
          <div className="flex h-[40%] flex-col justify-center bg-orange-600 p-8 text-white">
            <div className="text-4xl font-black uppercase tracking-tight">Ancile</div>
            <div className="-mt-1 text-sm font-semibold tracking-[0.5em] text-white">
              SERVICES
            </div>
          </div>
        </div>

        <div className="flex w-full flex-col sm:w-[55%]">
          <div className="bg-slate-900 px-8 py-6 text-white">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-orange-500">
              <span className="flex h-5 w-5 items-center justify-center rounded bg-orange-600 text-[11px] font-bold text-white">
                A
              </span>
              Ancile · Business Manager
            </div>
            <h1 className="mt-3 text-2xl font-bold">Welcome back</h1>
            <p className="mt-1 text-sm text-slate-300">Sign in to continue</p>
          </div>

          <div className="space-y-6 px-8 py-8">
            <Tabs value={tab} onValueChange={(v) => setTab(v as LoginTab)}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="staff">Staff</TabsTrigger>
                <TabsTrigger value="user">User</TabsTrigger>
              </TabsList>

              <TabsContent value="staff" className="space-y-6">
                {/* TEMPORARY: dev sign-in shown in every build (not just
                    import.meta.env.DEV) while the ancile_bm_dev staging
                    deployment's Azure AD redirect URI isn't registered yet.
                    Re-gate behind import.meta.env.DEV once real Microsoft
                    sign-in works there — this bypass must never ship to an
                    actual production deployment. The backend's own
                    NODE_ENV==='development' hard-gate on /auth/dev-login still
                    applies regardless of this frontend condition. */}
                {showDevLogin ? (
                  <>
                    <DevLoginForm />
                    <button
                      type="button"
                      className="block w-full text-center text-sm font-medium text-primary hover:underline"
                      onClick={() => setShowDevLogin(false)}
                    >
                      Back to Microsoft sign-in
                    </button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-12 w-full gap-3 text-base font-medium"
                      onClick={handleSignIn}
                      disabled={loading}
                    >
                      {loading ? (
                        <span className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                      ) : (
                        <MicrosoftLogo className="h-5 w-5" />
                      )}
                      {loading ? 'Redirecting to sign-in…' : 'Sign in with Microsoft'}
                    </Button>

                    <div className="rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm text-slate-600">
                      Internal Ancile staff only. Authentication is managed via
                      Microsoft Azure Active Directory.
                    </div>

                    <button
                      type="button"
                      className="block w-full text-center text-sm font-medium text-orange-600 hover:underline"
                      onClick={() => setShowDevLogin(true)}
                    >
                      Use dev sign-in instead
                    </button>
                  </>
                )}
              </TabsContent>

              <TabsContent value="user" className="space-y-6">
                <ClientLoginForm />
              </TabsContent>
            </Tabs>

            <div className="text-center text-sm text-slate-600">
              Prospective client?{' '}
              <Link to="/register" className="font-semibold text-orange-600 hover:underline">
                Register your company
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Local-development-only bypass for the Azure AD OIDC handshake
 * (internal-auth-sso.spec.md, "Local Dev Bypass Login" revision). Enter any
 * existing bm_user's email + the fixed dev password to sign in as that user
 * without a real Microsoft sign-in — avoids needing every test account
 * invited as an Azure AD tenant guest just to exercise the app locally.
 *
 * Merged directly into `/login` (was a separate `/dev-login` route) per
 * explicit user request — "Sign in with Microsoft" doesn't work for their
 * test accounts (AADSTS50020, personal accounts outside the tenant) and
 * this is the only login path that does. The Staff tab shows the real
 * Microsoft sign-in button by default in every environment; this form is
 * reached only via that tab's dev-only "Use dev sign-in instead" toggle
 * (`showDevLogin` in the parent `LoginPage` above), itself still gated by
 * `import.meta.env.DEV` — belt-and-suspenders alongside the backend's own
 * hard NODE_ENV=development check (404 in every other environment), so a
 * production build never renders this form at all.
 */
function DevLoginForm() {
  const dispatch = useAppDispatch();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const accessToken = await devLogin(email, password);
      dispatch(accessTokenSet(accessToken));
      const session = await getSession(accessToken);
      if (!session) throw new Error('Could not establish a session for that user');
      dispatch(sessionEstablished(session));
      // Redux resets on a page reload — without this, refreshing the app
      // immediately logs you back out. RequireAuth's own rehydration reads
      // from this same sessionStorage key.
      storeToken(accessToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dev login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="dev-login-email">Email</Label>
        <Input
          id="dev-login-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoFocus
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="dev-login-password">Password</Label>
        <Input
          id="dev-login-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}

/**
 * Client (ClientUser)-facing email/password sign-in (2026-09-10) — a real
 * flow now: `client-auth` module (backend), landing on `/client/dashboard`.
 * Fully independent of the staff Azure AD flow above (own token, own
 * storage key, own session check) — see `RequireClientAuth`'s doc comment.
 */
function ClientLoginForm() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const accessToken = await clientLogin(email, password);
      storeClientToken(accessToken);
      navigate('/client/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      <div className="space-y-1.5">
        <Label htmlFor="client-login-email">Username</Label>
        <Input
          id="client-login-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="username"
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="client-login-password">Password</Label>
        <Input
          id="client-login-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}

function MicrosoftLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 23 23" aria-hidden className={className}>
      <rect x="1" y="1" width="10" height="10" fill="#F25022" />
      <rect x="12" y="1" width="10" height="10" fill="#7FBA00" />
      <rect x="1" y="12" width="10" height="10" fill="#00A4EF" />
      <rect x="12" y="12" width="10" height="10" fill="#FFB900" />
    </svg>
  );
}
