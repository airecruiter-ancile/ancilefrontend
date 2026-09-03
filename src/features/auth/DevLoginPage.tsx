import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { devLogin, getSession } from '@/features/auth/api';
import { accessTokenSet, selectIsAuthenticated, sessionEstablished } from '@/features/auth/authSlice';

/**
 * Local-development-only bypass for the Azure AD OIDC handshake
 * (internal-auth-sso.spec.md, "Local Dev Bypass Login" revision). Enter any
 * existing bm_user's email + the fixed dev password to sign in as that user
 * without a real Microsoft sign-in — avoids needing every test account
 * invited as an Azure AD tenant guest just to exercise the app locally.
 *
 * Self-gated with `import.meta.env.DEV` — belt-and-suspenders alongside the
 * backend's own hard NODE_ENV=development check (which returns 404 for
 * every other environment).
 */
export default function DevLoginPage() {
  const authenticated = useAppSelector(selectIsAuthenticated);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!import.meta.env.DEV) {
    return <Navigate to="/login" replace />;
  }

  if (authenticated) {
    return <Navigate to="/" replace />;
  }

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
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dev login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-slate-200">
        <div className="bg-slate-900 px-8 py-6 text-white">
          <div className="text-xs font-semibold uppercase tracking-widest text-amber-400">
            Local dev only
          </div>
          <h1 className="mt-2 text-2xl font-bold">Dev bypass login</h1>
          <p className="mt-1 text-sm text-slate-300">
            Skips Azure AD. Only works against a backend running with NODE_ENV=development.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-8 py-6">
          <div className="space-y-1.5">
            <Label htmlFor="dev-login-email">Staff email (must already exist in the DB)</Label>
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
            <Label htmlFor="dev-login-password">Dev password</Label>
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
      </div>
    </div>
  );
}
