import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';

import { useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { getAuthorizationUrl } from '@/features/auth/api';
import { selectIsAuthenticated } from '@/features/auth/authSlice';

const AUTH_PENDING_KEY = 'ancile_auth_pending';

const ERROR_MESSAGES: Record<string, string> = {
  invalid_state: 'Sign-in was interrupted. Please try again.',
  access_denied:
    'Access was denied. Contact your administrator if you believe this is a mistake.',
  server_error: 'A server error occurred during sign-in. Please try again.',
};

export default function LoginPage() {
  const authenticated = useAppSelector(selectIsAuthenticated);
  const location = useLocation() as { state?: { from?: { pathname?: string; search?: string } } };
  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const errorCode = searchParams.get('error');
  const errorMessage = errorCode
    ? (ERROR_MESSAGES[errorCode] ?? `Sign-in failed (${errorCode}). Please try again.`)
    : null;

  // `.search` (e.g. `?resume=<uuid>` for the onboarding resume-link email)
  // must round-trip too, or a redirect through SSO login silently drops it.
  const returnTo = location.state?.from
    ? `${location.state.from.pathname ?? '/'}${location.state.from.search ?? ''}`
    : '/';

  const handleSignIn = () => {
    if (sessionStorage.getItem(AUTH_PENDING_KEY)) return;
    sessionStorage.setItem(AUTH_PENDING_KEY, '1');
    setLoading(true);
    setApiError(null);

    getAuthorizationUrl(returnTo)
      .then((url) => {
        window.location.href = url;
      })
      .catch(() => {
        sessionStorage.removeItem(AUTH_PENDING_KEY);
        setLoading(false);
        setApiError(
          'Unable to reach the sign-in service. Make sure the backend is running and try again.',
        );
      });
  };

  // Clear the error param from the URL without adding a history entry.
  useEffect(() => {
    if (errorCode) {
      sessionStorage.removeItem(AUTH_PENDING_KEY);
      setSearchParams({}, { replace: true });
    }
  }, [errorCode, setSearchParams]);

  // Clear stale pending flag if the user returns without an error.
  useEffect(() => {
    if (!sessionStorage.getItem(AUTH_PENDING_KEY)) return;
    if (!errorCode) sessionStorage.removeItem(AUTH_PENDING_KEY);
  }, [errorCode]);

  // Auto-initiate SSO on mount — skip in development (RequireAuth injects the
  // stub session when the backend is unreachable, so this page is never reached
  // in local dev) and skip when returning from a failed OAuth attempt.
  useEffect(() => {
    if (import.meta.env.DEV) return;
    if (errorCode) return;
    if (sessionStorage.getItem(AUTH_PENDING_KEY)) return;
    handleSignIn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (authenticated) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-slate-200">
        <div className="bg-slate-900 px-8 py-8 text-white">
          <div className="text-xs font-semibold uppercase tracking-widest text-sky-400">
            Ancile · Business Manager
          </div>
          <h1 className="mt-3 text-3xl font-bold">Welcome back</h1>
          <p className="mt-2 text-sm text-slate-300">Internal staff sign-in portal</p>
        </div>

        <div className="space-y-6 px-8 py-8">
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

          {(errorMessage ?? apiError) !== null && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {errorMessage ?? apiError}
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            Internal Ancile users only. Authentication is managed via Microsoft
            Azure Active Directory. Client users access the Funnel application
            separately and do not log in here.
          </div>

          <div className="text-center text-sm text-slate-600">
            Prospective client?{' '}
            <Link to="/register" className="font-semibold text-primary hover:underline">
              Register your company
            </Link>
          </div>

          {import.meta.env.DEV && (
            <div className="text-center text-xs text-slate-400">
              <a href="/dev-login" className="hover:underline">
                Dev bypass login (local only)
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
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
