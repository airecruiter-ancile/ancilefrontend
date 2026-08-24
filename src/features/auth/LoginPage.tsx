import { Navigate, useLocation, useNavigate } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  selectIsAuthenticated,
  sessionEstablished,
  stubSession,
} from '@/features/auth/authSlice';

/**
 * Phase 1 stubbed sign-in. Real MSAL / Entra ID integration is deferred to
 * Phase 2. The "Sign in with Microsoft" button restores the stubbed Super
 * Admin session and bounces to the page the user was trying to reach.
 */
export default function LoginPage() {
  const authenticated = useAppSelector(selectIsAuthenticated);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation() as { state?: { from?: { pathname?: string } } };

  if (authenticated) {
    return <Navigate to="/" replace />;
  }

  const redirectTo = location.state?.from?.pathname ?? '/';

  const handleSignIn = () => {
    dispatch(sessionEstablished(stubSession));
    navigate(redirectTo, { replace: true });
  };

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
          >
            <MicrosoftLogo className="h-5 w-5" />
            Sign in with Microsoft
          </Button>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            Internal Ancile users only. Authentication is managed via Microsoft
            Azure Active Directory. Client users access the Funnel application
            separately and do not log in here.
          </div>

          <div className="text-center text-sm text-slate-600">
            Prospective client?{' '}
            <a
              href="https://ancile.example.com/register"
              className="font-semibold text-primary hover:underline"
            >
              Register your company
            </a>
          </div>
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
