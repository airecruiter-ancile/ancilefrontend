import { ArrowRight, CreditCard, Landmark, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  getAchSetupUrl,
  getCardPortalUrl,
  type ClientCardAccount,
} from '@/features/clientAuth/api';
import { cardBrandName, paymentMethodSummary } from '@/features/clientAuth/paymentMethodDisplay';
import { toastPushed } from '@/features/ui/toastSlice';
import { cn } from '@/lib/utils';

interface ManageCardDialogProps {
  accessToken: string;
  accounts: ClientCardAccount[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Open with this account selected (the dashboard's per-account button). */
  initialClientId?: string;
}

type Choice = 'card' | 'ach';

/**
 * "Manage payment method": pick how the account pays — a credit/debit card
 * (Stripe's card page; card payments carry the 3% card processing fee) or a
 * bank account (Stripe's ACH page: log in to the bank, or confirm two small
 * deposits; no processing fee, from the next billing date). The current
 * method is preselected and tagged "Current"; the footer button follows the
 * selection. Card and bank details are only ever entered on Stripe's pages.
 */
export function ManageCardDialog({
  accessToken,
  accounts,
  open,
  onOpenChange,
  initialClientId,
}: ManageCardDialogProps) {
  const dispatch = useAppDispatch();
  const [clientId, setClientId] = useState('');
  const [choice, setChoice] = useState<Choice>('card');
  const [opening, setOpening] = useState(false);

  const account = accounts.find((a) => a.clientId === clientId);
  const current = account?.paymentMethod.type ?? 'card';

  useEffect(() => {
    if (!open) return;
    const initial =
      accounts.find((a) => a.clientId === initialClientId) ?? accounts[0] ?? null;
    setClientId(initial?.clientId ?? '');
    setChoice(initial?.paymentMethod.type ?? 'card');
    setOpening(false);
  }, [open, accounts, initialClientId]);

  const pickAccount = (id: string) => {
    setClientId(id);
    setChoice(accounts.find((a) => a.clientId === id)?.paymentMethod.type ?? 'card');
  };

  const go = async () => {
    if (!account) return;
    setOpening(true);
    try {
      window.location.href =
        choice === 'card'
          ? await getCardPortalUrl(accessToken, account.clientId)
          : await getAchSetupUrl(accessToken, account.clientId);
    } catch (err) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: err instanceof Error ? err.message : 'Could not open the payment page.',
        }),
      );
      setOpening(false);
    }
  };

  const actionLabel =
    choice === 'card'
      ? current === 'card'
        ? 'Update card'
        : 'Switch to card'
      : current === 'ach'
        ? 'Update bank account'
        : 'Connect bank account';

  const options: {
    id: Choice;
    title: string;
    detail: string;
    Icon: typeof CreditCard;
  }[] = [
    {
      id: 'card',
      title: 'Credit or debit card',
      detail:
        account && current === 'card' && account.paymentMethod.last4
          ? `${cardBrandName(account.paymentMethod)} ending in ${account.paymentMethod.last4} · 3% processing fee`
          : '3% processing fee',
      Icon: CreditCard,
    },
    {
      id: 'ach',
      title: 'Bank account (ACH)',
      detail:
        account && current === 'ach'
          ? `${paymentMethodSummary(account.paymentMethod)} · No processing fee`
          : 'No processing fee · Connected securely by Stripe',
      Icon: Landmark,
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-md sm:rounded-3xl">
        <DialogHeader className="space-y-1 px-6 pb-1 pt-6 text-left">
          <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-md shadow-blue-600/30">
            <CreditCard className="h-4 w-4" />
          </span>
          <DialogTitle className="text-xl">Choose a payment method</DialogTitle>
          <DialogDescription>Select your preferred method for future payments.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3 px-6 py-5">
          {accounts.length > 1 ? (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Account</p>
              <div className="flex flex-wrap gap-2">
                {accounts.map((a) => (
                  <button
                    key={a.clientId}
                    type="button"
                    onClick={() => pickAccount(a.clientId)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      a.clientId === clientId
                        ? 'border-primary bg-primary/5 text-primary'
                        : 'border-border text-muted-foreground hover:bg-muted',
                    )}
                  >
                    {a.clientName}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div role="radiogroup" aria-label="Payment method" className="space-y-3">
            {options.map(({ id, title, detail, Icon }) => {
              const selected = choice === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setChoice(id)}
                  className={cn(
                    'flex w-full items-center gap-4 rounded-xl border p-4 text-left transition-all',
                    selected
                      ? 'border-primary/60 bg-primary/[0.04] ring-2 ring-primary/15'
                      : 'border-border hover:border-primary/30 hover:bg-muted/40',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                      id === 'ach' ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-blue-600',
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">{title}</span>
                      {current === id ? (
                        <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary">
                          Current
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span>
                  </span>
                  <span
                    aria-hidden
                    className={cn(
                      'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2',
                      selected ? 'border-primary' : 'border-muted-foreground/40',
                    )}
                  >
                    {selected ? <span className="h-1.5 w-1.5 rounded-full bg-primary" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t bg-muted/40 px-6 py-4">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Encrypted and PCI compliant
          </span>
          <Button onClick={() => void go()} disabled={!account || opening} className="shadow-sm">
            {opening ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Opening…
              </>
            ) : (
              <>
                {actionLabel}
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
