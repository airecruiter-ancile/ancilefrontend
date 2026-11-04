import {
  AlertTriangle,
  ArrowRight,
  Check,
  CreditCard,
  ExternalLink,
  Landmark,
  Loader2,
  LogOut,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react';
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
  type ClientPastDueInvoice,
} from '@/features/clientAuth/api';
import { AchVerificationPanel } from '@/features/clientAuth/AchVerificationPanel';
import { ManageCardDialog } from '@/features/clientAuth/ManageCardDialog';
import { PastDueBanner } from '@/features/clientAuth/PastDueBanner';
import { RepaymentDialog } from '@/features/clientAuth/RepaymentDialog';
import { cardBrandName, cardExpiry } from '@/features/clientAuth/paymentMethodDisplay';
import { useClientSession } from '@/features/clientAuth/RequireClientAuth';
import { clearStoredClientToken } from '@/features/clientAuth/clientTokenStorage';
import { toastPushed } from '@/features/ui/toastSlice';

function greeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/**
 * The ClientUser dashboard (2026-09-10; redesigned 2026-11-04): an account
 * overview band, the primary payment method — card or bank account (ACH),
 * as Stripe has it on file — with "Manage payment method" to change it on
 * Stripe's hosted pages (ManageCardDialog), and the member/security cards.
 * This page finishes the switch when Stripe sends them back (?card= /
 * ?ach=). The header's "Recruiting dashboard" link is the BM -> Funnel SSO
 * handoff (funnel-sso.spec.md).
 */
export default function ClientDashboardPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { session, accessToken } = useClientSession();
  const [openingFunnel, setOpeningFunnel] = useState(false);
  const [cardAccounts, setCardAccounts] = useState<ClientCardAccount[] | null>(null);
  const [manageFor, setManageFor] = useState<string | null>(null);
  // The failed invoice "Update Payment Method & Pay Now" is open for — a
  // snapshot, so the success screen stays up after the reload drops it.
  const [repay, setRepay] = useState<{
    account: ClientCardAccount;
    invoice: ClientPastDueInvoice;
  } | null>(null);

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
        loadCardAccounts();
      })
      .catch((err: unknown) => {
        dispatch(
          toastPushed({
            variant: 'destructive',
            message: err instanceof Error ? err.message : 'Could not update your subscriptions to the new card.',
          }),
        );
      });
  }, [accessToken, dispatch, loadCardAccounts, returnedFromCardFor, setSearchParams]);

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

  const pastDue = (cardAccounts ?? []).flatMap((a) => a.pastDueInvoices);
  const suspended = pastDue.some((invoice) => invoice.subscriptionStatus === 'SUSPENDED');

  const firstName = session.name.trim().split(/\s+/)[0] ?? session.name;
  const initial = (session.name.trim()[0] ?? '?').toUpperCase();

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      {/* -- Header ------------------------------------------------------ */}
      <header className="relative z-10 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-sm font-bold text-white shadow-md shadow-blue-600/30">
              A
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold text-slate-900">Ancile</span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-blue-500/80">
                Client Portal
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleOpenFunnel}
              disabled={openingFunnel}
              className="hidden text-slate-600 md:inline-flex"
            >
              {openingFunnel ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ExternalLink className="h-4 w-4" />
              )}
              Recruiting dashboard
            </Button>
            <div className="hidden items-center gap-2.5 sm:flex">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-sm font-semibold text-blue-600">
                {initial}
              </span>
              <span className="leading-tight">
                <span className="block text-xs font-semibold text-slate-900">{session.name}</span>
                <span className="block text-[11px] text-blue-500/80">{session.email}</span>
              </span>
            </div>
            <span className="hidden h-8 w-px bg-slate-200 sm:block" aria-hidden />
            <Button variant="outline" size="sm" onClick={handleLogout} className="rounded-lg">
              Log out
              <LogOut className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </header>

      {/* -- Overview band ---------------------------------------------- */}
      <section className="relative overflow-hidden bg-gradient-to-r from-[#0a1430] via-[#0d1f4d] to-[#14327a] pb-28 text-white">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(to_right,white_1px,transparent_1px),linear-gradient(to_bottom,white_1px,transparent_1px)] [background-size:44px_44px] [mask-image:linear-gradient(to_right,black,transparent_70%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-blue-500/25 blur-3xl"
        />
        <div className="relative mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-10 sm:px-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/80">
              <Sparkles className="h-3 w-3" />
              Account overview
            </span>
            <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
              {greeting(new Date())}, {firstName}
            </h1>
            <p className="mt-2 text-sm text-white/75 sm:text-base">
              {pastDue.length > 0
                ? 'Your latest payment did not go through. Update your payment method and pay now to keep your account active.'
                : 'Everything looks good. Your account is active and payment details are up to date.'}
            </p>
          </div>
          {pastDue.length > 0 ? (
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <span className="leading-tight">
                <span className="block text-xs font-semibold">
                  {suspended ? 'Account suspended' : 'Payment overdue'}
                </span>
                <span className="block text-[11px] text-white/60">Action needed</span>
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/30">
                <Check className="h-4 w-4" />
              </span>
              <span className="leading-tight">
                <span className="block text-xs font-semibold">Account active</span>
                <span className="block text-[11px] text-white/60">All systems operational</span>
              </span>
            </div>
          )}
        </div>
      </section>

      {/* -- Cards (overlapping the band) -------------------------------- */}
      <main className="relative mx-auto -mt-20 w-full max-w-6xl flex-1 space-y-5 px-4 pb-10 sm:px-6">
        {cardAccounts ? (
          <PastDueBanner
            accounts={cardAccounts}
            showAccountName={cardAccounts.length > 1}
            onPay={(account, invoice) => setRepay({ account, invoice })}
          />
        ) : null}
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            {cardAccounts === null ? (
              <div className="h-80 animate-pulse rounded-2xl bg-white shadow-xl shadow-slate-900/5" />
            ) : cardAccounts.length === 0 ? (
              <div className="rounded-2xl bg-white p-6 text-sm text-slate-500 shadow-xl shadow-slate-900/5">
                No payment method on file to manage. Only your account&apos;s primary contact can
                manage payment.
              </div>
            ) : (
              cardAccounts.map((account) => (
                <PaymentMethodPanel
                  key={account.clientId}
                  account={account}
                  holderName={session.name}
                  email={session.email}
                  showAccountName={cardAccounts.length > 1}
                  onManage={() => setManageFor(account.clientId)}
                  verificationSlot={
                    account.achVerification ? (
                      <AchVerificationPanel
                        accessToken={accessToken}
                        account={account}
                        verification={account.achVerification}
                        onVerified={loadCardAccounts}
                      />
                    ) : null
                  }
                />
              ))
            )}
          </div>

          <div className="space-y-5">
            <section className="rounded-2xl bg-white p-5 shadow-xl shadow-slate-900/5 sm:p-6">
              <div className="flex items-start justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-500">
                  <UserRound className="h-4 w-4" />
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Member
                </span>
              </div>
              <p className="mt-4 text-base font-semibold text-slate-900">{session.name}</p>
              <p className="truncate text-sm text-blue-500/90">{session.email}</p>
              <div className="mt-4 grid grid-cols-2 border-t border-slate-100 pt-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                    Account
                  </p>
                  <p className="mt-1 text-sm font-medium text-slate-800">Active</p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                    Security
                  </p>
                  <p className="mt-1 text-sm font-medium text-slate-800">Protected</p>
                </div>
              </div>
            </section>

            <section className="rounded-2xl bg-gradient-to-br from-[#0b1736] to-[#0f2a3a] p-5 text-white shadow-xl shadow-slate-900/10 sm:p-6">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-300 ring-1 ring-emerald-400/20">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <p className="mt-5 text-base font-semibold">Secure by design</p>
              <p className="mt-2 text-xs leading-relaxed text-white/65">
                Your payment details are encrypted and processed securely by Stripe. We never store
                your full card or bank account number.
              </p>
              <div className="mt-4 flex items-center gap-1.5 border-t border-white/10 pt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
                <Check className="h-3.5 w-3.5" />
                PCI compliant
              </div>
            </section>

            <Button
              variant="outline"
              className="w-full bg-white md:hidden"
              onClick={handleOpenFunnel}
              disabled={openingFunnel}
            >
              <ExternalLink className="h-4 w-4" />
              Recruiting dashboard
            </Button>
          </div>
        </div>

        <footer className="mt-10 flex flex-col gap-2 border-t border-slate-200 pt-6 text-xs text-slate-400 sm:flex-row sm:justify-between">
          <span>© {new Date().getFullYear()} Ancile. All rights reserved.</span>
          <span>Your privacy and security are our priority.</span>
        </footer>
      </main>

      <ManageCardDialog
        accessToken={accessToken}
        accounts={cardAccounts ?? []}
        open={manageFor !== null}
        initialClientId={manageFor ?? undefined}
        onOpenChange={(open) => {
          if (!open) setManageFor(null);
        }}
      />
      {repay ? (
        <RepaymentDialog
          accessToken={accessToken}
          account={repay.account}
          invoice={repay.invoice}
          onOpenChange={(open) => {
            if (!open) setRepay(null);
          }}
          onPaid={loadCardAccounts}
        />
      ) : null}
    </div>
  );
}

function PaymentMethodPanel({
  account,
  holderName,
  email,
  showAccountName,
  onManage,
  verificationSlot,
}: {
  account: ClientCardAccount;
  holderName: string;
  email: string;
  showAccountName: boolean;
  onManage: () => void;
  /** Microdeposit verification form, when a bank account awaits it. */
  verificationSlot?: React.ReactNode;
}) {
  const pm = account.paymentMethod;
  const ach = pm.type === 'ach';
  const expiry = cardExpiry(pm);
  const expiryLong =
    pm.expMonth && pm.expYear
      ? new Date(pm.expYear, pm.expMonth - 1, 1).toLocaleDateString('en-US', {
          month: 'long',
          year: 'numeric',
        })
      : null;

  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow-xl shadow-slate-900/5 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:px-6">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            Payment details{showAccountName ? ` · ${account.clientName}` : ''}
          </p>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">Primary payment method</h2>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Ready to use
        </span>
      </div>

      <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-2 md:items-center">
        {/* Visual card */}
        {ach ? (
          <div className="relative aspect-[1.6/1] overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-emerald-900 p-5 text-white shadow-lg shadow-emerald-900/25">
            <div aria-hidden className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
            <div className="relative flex h-full flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15">
                  <Landmark className="h-5 w-5" />
                </span>
                <ShieldCheck className="h-4 w-4 text-white/60" />
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-100/80">
                  Connected account
                </p>
                <p className="mt-1 text-xl font-bold">
                  {pm.bankName ?? 'Bank account'}
                  {pm.last4 ? ` •••• ${pm.last4}` : ''}
                </p>
                <p className="text-xs text-emerald-100/80">ACH payments · No processing fee</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="relative aspect-[1.6/1] overflow-hidden rounded-2xl bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-900 p-5 text-white shadow-lg shadow-blue-900/30">
            <div aria-hidden className="absolute -right-12 -top-16 h-44 w-44 rounded-full border border-white/10" />
            <div aria-hidden className="absolute -bottom-20 left-20 h-44 w-44 rounded-full border border-white/10" />
            <div className="relative flex h-full flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="h-7 w-9 rounded-md bg-gradient-to-br from-amber-200 to-amber-400 shadow-inner" />
                <span className="text-lg font-extrabold italic tracking-tight">
                  {cardBrandName(pm).toUpperCase()}
                </span>
              </div>
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/60">
                  Card number
                </p>
                <p className="mt-1 font-mono text-base tracking-[0.18em] sm:text-lg">
                  •••• •••• •••• {pm.last4 ?? '••••'}
                </p>
              </div>
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/60">
                    Cardholder
                  </p>
                  <p className="text-xs font-semibold uppercase">{holderName}</p>
                </div>
                <div className="text-right">
                  <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/60">
                    Expires
                  </p>
                  <p className="text-xs font-semibold">{expiry ?? '••/••'}</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Details */}
        <div>
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              {ach ? <Landmark className="h-4 w-4" /> : <CreditCard className="h-4 w-4" />}
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold text-slate-900">
                {ach
                  ? 'Bank account (ACH)'
                  : pm.last4
                    ? `${cardBrandName(pm)} ending in ${pm.last4}`
                    : cardBrandName(pm)}
              </span>
              <span className="block text-xs text-slate-400">
                {ach ? 'Connected securely' : expiryLong ? `Expires ${expiryLong}` : 'Saved securely'}
              </span>
            </span>
          </div>
          <dl className="space-y-3 border-b border-slate-100 py-4 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">Payment status</dt>
              <dd className="flex items-center gap-1 font-medium text-emerald-600">
                <Check className="h-3.5 w-3.5" />
                Verified
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">Processing fee</dt>
              <dd className="font-medium text-slate-800">{ach ? 'No fee' : '3%'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="shrink-0 text-slate-500">Billing email</dt>
              <dd className="truncate font-medium text-slate-800">{email}</dd>
            </div>
          </dl>
          <Button onClick={onManage} className="group mt-4 h-10 w-full shadow-md shadow-blue-600/20">
            Manage payment method
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Button>
        </div>
      </div>
      {verificationSlot}
    </section>
  );
}
