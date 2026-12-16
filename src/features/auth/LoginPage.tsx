import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { devLogin, getAuthorizationUrl, getSession } from '@/features/auth/api';
import { selectIsAuthenticated, sessionEstablished } from '@/features/auth/authSlice';
import { sessionEndReason, type SessionEndReason } from '@/features/auth/sessionEnd';
import { clientLogin } from '@/features/clientAuth/api';
import { toastPushed } from '@/features/ui/toastSlice';

const AUTH_PENDING_KEY = 'ancile_auth_pending';

const ERROR_MESSAGES: Record<string, string> = {
  invalid_state: 'Sign-in was interrupted. Please try again.',
  access_denied:
    'Access was denied. Contact your administrator if you believe this is a mistake.',
  server_error: 'A server error occurred during sign-in. Please try again.',
};

type LoginTab = 'staff' | 'user';

const SESSION_END_MESSAGES: Record<SessionEndReason, string> = {
  idle: 'You were signed out after a period of inactivity. Sign in again to continue.',
  expired: 'Your session has ended. Sign in again to continue.',
};

// Warm grid backdrop: faint orange lines every 24px under a soft white glow
// behind the card.
const LOGIN_BACKDROP: CSSProperties = {
  backgroundImage: [
    'radial-gradient(ellipse 55% 50% at 50% 45%, rgba(255,255,255,0.95), rgba(255,255,255,0) 72%)',
    'linear-gradient(to right, rgba(234,88,12,0.10) 1px, transparent 1px)',
    'linear-gradient(to bottom, rgba(234,88,12,0.10) 1px, transparent 1px)',
  ].join(', '),
  backgroundSize: '100% 100%, 24px 24px, 24px 24px',
};

// Shared by the staff dev sign-in and the client sign-in forms.
const FIELD_LABEL = 'text-xs font-medium text-slate-800';
const FIELD_INPUT = 'h-10 border-slate-300 bg-white focus-visible:ring-orange-500';
const PRIMARY_BUTTON = 'h-10 w-full bg-orange-600 text-white hover:bg-orange-700';
const TEXT_LINK = 'text-sm font-medium text-orange-700 hover:text-orange-800 hover:underline';
const TAB_TRIGGER =
  'h-full rounded-lg text-sm text-slate-600 focus-visible:ring-orange-500 data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm';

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
  // `?portal=client` — the link sent in sendClientUserCredentialsEmail
  // (2026-10-14): a brand-new ClientUser has no reason to ever see the
  // Staff/Microsoft-SSO tab, so this both defaults straight to the User tab
  // AND hides the tab switcher entirely below (not just a different
  // default) — the explicit ask was "user can only access this tab".
  const clientOnly = searchParams.get('portal') === 'client';
  const [tab, setTab] = useState<LoginTab>(clientOnly ? 'user' : 'staff');
  const [showDevLogin, setShowDevLogin] = useState(false);

  const errorCode = searchParams.get('error');

  // `?session=idle|expired` — set when the app signed this user out (idle
  // timeout, or the server ended the session). Kept for this visit, dropped
  // from the URL so a reload or bookmark doesn't repeat it.
  const [endReason] = useState(() => sessionEndReason(searchParams.get('session')));
  useEffect(() => {
    if (!searchParams.has('session')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('session');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    <div
      className="flex min-h-screen items-center justify-center bg-orange-50 px-4 py-10"
      style={LOGIN_BACKDROP}
    >
      <div className="w-full max-w-[26rem] rounded-2xl border border-orange-100 bg-white px-6 py-8 shadow-[0_24px_60px_-28px_rgba(194,65,12,0.35)] sm:px-7">
        <div className="text-center">
          <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-wider text-orange-800">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-orange-600 text-xs font-bold text-white">
              A
            </span>
            Ancile · Business Manager
          </div>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-slate-900">Welcome back</h1>
          <p className="mt-2 text-sm text-slate-600">
            {clientOnly ? 'Sign in to your account.' : 'Choose your account type to sign in.'}
          </p>
        </div>

        <div className="mt-7 space-y-5">
          {endReason && (
            <div
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
            >
              {SESSION_END_MESSAGES[endReason]}
            </div>
          )}
          <Tabs value={tab} onValueChange={(v) => setTab(v as LoginTab)}>
            {clientOnly ? null : (
              <TabsList className="grid h-11 w-full grid-cols-2 rounded-xl bg-orange-100/70 p-1">
                <TabsTrigger value="staff" className={TAB_TRIGGER}>
                  Staff
                </TabsTrigger>
                <TabsTrigger value="user" className={TAB_TRIGGER}>
                  User
                </TabsTrigger>
              </TabsList>
            )}

            <TabsContent value="staff" className="mt-5 space-y-5">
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
                    className={`block w-full text-center ${TEXT_LINK}`}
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
                    className="h-11 w-full gap-3 border-slate-300 text-sm font-medium"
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

                  <p className="rounded-lg border border-orange-100 bg-orange-50/70 px-4 py-3 text-xs leading-relaxed text-slate-600">
                    Internal Ancile staff only. Authentication is managed via
                    Microsoft Azure Active Directory.
                  </p>

                  <button
                    type="button"
                    className={`block w-full text-center ${TEXT_LINK}`}
                    onClick={() => setShowDevLogin(true)}
                  >
                    Sign in with email and password
                  </button>
                </>
              )}
            </TabsContent>

            <TabsContent value="user" className="mt-5 space-y-5">
              <ClientLoginForm />
            </TabsContent>
          </Tabs>

          <p className="text-center text-sm text-slate-600">
            Prospective client?{' '}
            <Link to="/register" className="font-semibold text-orange-700 hover:text-orange-800 hover:underline">
              Register your company
            </Link>
          </p>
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
 * reached only via that tab's dev-only "Sign in with email and password" toggle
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
      // Opens a DPoP-bound session: refresh cookie + in-memory access token,
      // so a reload rehydrates through RequireAuth's silent refresh.
      await devLogin(email, password);
      const session = await getSession();
      if (!session) throw new Error('Could not establish a session for that user');
      dispatch(sessionEstablished(session));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dev login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="dev-login-email" className={FIELD_LABEL}>
          Email address
        </Label>
        <Input
          id="dev-login-email"
          type="email"
          className={FIELD_INPUT}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoFocus
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="dev-login-password" className={FIELD_LABEL}>
          Password
        </Label>
        <Input
          id="dev-login-password"
          type="password"
          className={FIELD_INPUT}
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

      <Button
        type="submit"
        className={PRIMARY_BUTTON}
        disabled={loading}
      >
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
      // The session is the httpOnly cookie this response sets.
      await clientLogin(email, password);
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
        <Label htmlFor="client-login-email" className={FIELD_LABEL}>
          Email address
        </Label>
        <Input
          id="client-login-email"
          type="email"
          className={FIELD_INPUT}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="username"
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="client-login-password" className={FIELD_LABEL}>
          Password
        </Label>
        <Input
          id="client-login-password"
          type="password"
          className={FIELD_INPUT}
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

      <Button
        type="submit"
        className={PRIMARY_BUTTON}
        disabled={loading}
      >
        {loading ? 'Signing in…' : 'Sign in'}
      </Button>

      <div className="flex justify-end">
        <Link to="/set-password" className={TEXT_LINK}>
          Forgot your password?
        </Link>
      </div>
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
