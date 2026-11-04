import { CreditCard } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  completeAchSetup,
  getClientCardAccounts,
  getFunnelSsoRedirectUrl,
  syncClientCard,
  type ClientCardAccount,
} from '@/features/clientAuth/api';
import { ManageCardDialog } from '@/features/clientAuth/ManageCardDialog';
import { useClientSession } from '@/features/clientAuth/RequireClientAuth';
import { clearStoredClientToken } from '@/features/clientAuth/clientTokenStorage';
import { toastPushed } from '@/features/ui/toastSlice';

/**
 * The ClientUser dashboard (2026-09-10) — deliberately minimal: two actions.
 * "Manage Card" (2026-11-04, replacing "Reset Password" — that stays
 * available through "Forgot password?" on the login page) lets the client
 * pay by card or by bank account (ACH) on Stripe's hosted pages — see
 * ManageCardDialog; this page finishes the switch when Stripe sends them back. "Go" (2026-09-23) is the BM -> Funnel SSO
 * handoff (funnel-sso.spec.md).
 */
export default function ClientDashboardPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { session, accessToken } = useClientSession();
  const [openingFunnel, setOpeningFunnel] = useState(false);
  const [cardAccounts, setCardAccounts] = useState<ClientCardAccount[] | null>(null);
  const [manageCardOpen, setManageCardOpen] = useState(false);

  const loadCardAccounts = useCallback(() => {
    getClientCardAccounts(accessToken)
      .then(setCardAccounts)
      .catch(() => setCardAccounts([]));
  }, [accessToken]);

  useEffect(() => {
    loadCardAccounts();
  }, [loadCardAccounts]);

  // Back from Stripe's card page (?card=<clientId>): move the subscriptions
  // onto the card now set as default, so the next renewal charges it.
  const returnedFromCardFor = searchParams.get('card');
  useEffect(() => {
    if (!returnedFromCardFor) return;
    setSearchParams({}, { replace: true });
    syncClientCard(accessToken, returnedFromCardFor)
      .then((updated) => {
        if (updated > 0) {
          dispatch(
            toastPushed({
              variant: 'success',
              message: 'Your card is updated — your subscriptions will be charged to it from now on.',
            }),
          );
        }
      })
      .catch((err: unknown) => {
        dispatch(
          toastPushed({
            variant: 'destructive',
            message: err instanceof Error ? err.message : 'Could not update your subscriptions to the new card.',
          }),
        );
      });
  }, [accessToken, dispatch, returnedFromCardFor, setSearchParams]);

  // Back from Stripe's ACH page (?ach=<checkout session id>&account=<clientId>).
  const returnedFromAchSession = searchParams.get('ach');
  const returnedFromAchAccount = searchParams.get('account');
  useEffect(() => {
    if (!returnedFromAchSession || !returnedFromAchAccount) return;
    setSearchParams({}, { replace: true });
    completeAchSetup(accessToken, returnedFromAchAccount, returnedFromAchSession)
      .then((outcome) => {
        if (outcome.status === 'active') {
          dispatch(
            toastPushed({
              variant: 'success',
              message: `You now pay by bank account${outcome.last4 ? ` ending ${outcome.last4}` : ''} — no card processing fee from your next billing date.`,
            }),
          );
        } else if (outcome.status === 'pending_verification') {
          dispatch(
            toastPushed({
              variant: 'info',
              message:
                "Almost done — Stripe is sending two small deposits to your bank account. Confirm them using the link in Stripe's email and we'll switch you to bank payment automatically.",
            }),
          );
        } else {
          dispatch(
            toastPushed({
              variant: 'destructive',
              message: 'Your bank account could not be linked. Please try again.',
            }),
          );
        }
        loadCardAccounts();
      })
      .catch((err: unknown) => {
        dispatch(
          toastPushed({
            variant: 'destructive',
            message:
              err instanceof Error ? err.message : 'Could not finish switching to bank payment (ACH).',
          }),
        );
      });
  }, [
    accessToken,
    dispatch,
    loadCardAccounts,
    returnedFromAchAccount,
    returnedFromAchSession,
    setSearchParams,
  ]);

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

  const noCardAccount = cardAccounts !== null && cardAccounts.length === 0;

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
            <Button
              className="w-full"
              onClick={() => setManageCardOpen(true)}
              disabled={cardAccounts === null || noCardAccount}
            >
              <CreditCard className="h-4 w-4" />
              Manage Card
            </Button>
            {noCardAccount ? (
              <p className="text-center text-xs text-muted-foreground">
                No card on file to manage. Only the account&apos;s primary contact can manage its card.
              </p>
            ) : null}
            <Button
              variant="outline"
              className="w-full"
              onClick={handleOpenFunnel}
              disabled={openingFunnel}
            >
              {openingFunnel ? 'Redirecting...' : 'Go'}
            </Button>
          </div>
        </div>
      </div>

      <ManageCardDialog
        accessToken={accessToken}
        accounts={cardAccounts ?? []}
        open={manageCardOpen}
        onOpenChange={setManageCardOpen}
      />
    </div>
  );
}
