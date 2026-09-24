import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { changeClientPassword, getFunnelSsoRedirectUrl } from '@/features/clientAuth/api';
import { useClientSession } from '@/features/clientAuth/RequireClientAuth';
import { clearStoredClientToken } from '@/features/clientAuth/clientTokenStorage';
import { toastPushed } from '@/features/ui/toastSlice';

/**
 * The ClientUser dashboard (2026-09-10) — deliberately minimal: two actions.
 * "Reset Password" is the one real, working piece; "Go" (2026-09-23) is the
 * BM -> Funnel SSO handoff (funnel-sso.spec.md) — was a placeholder
 * (`google.com`) until the backend endpoint existed to fill it.
 */
export default function ClientDashboardPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { session, accessToken } = useClientSession();
  const [resetOpen, setResetOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [openingFunnel, setOpeningFunnel] = useState(false);

  const handleOpenFunnel = async () => {
    setOpeningFunnel(true);
    try {
      const redirectUrl = await getFunnelSsoRedirectUrl(accessToken);
      // The token is only valid for a few seconds (funnel-sso.spec.md) —
      // navigate immediately rather than doing anything else with it.
      window.location.href = redirectUrl;
    } catch (err) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: err instanceof Error ? err.message : 'Could not open Funnel right now.',
        }),
      );
      setOpeningFunnel(false);
    }
  };

  const handleLogout = () => {
    clearStoredClientToken();
    navigate('/login');
  };

  const openReset = () => {
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
    setResetOpen(true);
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      await changeClientPassword(accessToken, newPassword);
      dispatch(toastPushed({ variant: 'success', message: 'Password updated.' }));
      setResetOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update your password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="flex h-16 items-center justify-between border-b bg-white px-6 shadow-sm">
        <h1 className="text-xl font-bold text-foreground">Dashboard</h1>
        <Button variant="outline" size="sm" onClick={handleLogout}>
          Logout
        </Button>
      </header>

      <div className="flex flex-col items-center px-4 py-16">
        <div className="w-full max-w-sm space-y-6 rounded-xl border bg-white p-8 shadow-sm">
          <div className="space-y-1 text-center">
            <h2 className="text-lg font-semibold text-foreground">Welcome, {session.name}</h2>
            <p className="text-sm text-muted-foreground">{session.email}</p>
          </div>

          <div className="space-y-3">
            <Button className="w-full" onClick={openReset}>
              Reset Password
            </Button>
            <Button
              variant="outline"
              className="w-full"
              onClick={handleOpenFunnel}
              disabled={openingFunnel}
            >
              {openingFunnel ? 'Opening Funnel…' : 'Go'}
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reset Password</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleReset} className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <Label htmlFor="reset-new-password">New Password</Label>
              <Input
                id="reset-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reset-confirm-password">Confirm Password</Label>
              <Input
                id="reset-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setResetOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
