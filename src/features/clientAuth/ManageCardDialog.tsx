import { Building2, CreditCard } from 'lucide-react';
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
import { Label } from '@/components/ui/label';
import {
  getAchSetupUrl,
  getCardPortalUrl,
  type ClientCardAccount,
} from '@/features/clientAuth/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { cn } from '@/lib/utils';

interface ManageCardDialogProps {
  accessToken: string;
  accounts: ClientCardAccount[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * The client dashboard's "Manage Card": pick the account (when there's more
 * than one), then either
 * - **Card** — Stripe's hosted page to add/replace a card and choose the
 *   default (card payments carry the 3% card processing fee), or
 * - **Bank account (ACH)** — Stripe's hosted page to link a bank account
 *   (log in to the bank for instant verification, or confirm two small
 *   deposits). Once verified, every subscription is debited from it at the
 *   package price — no card processing fee — from the next billing date.
 * Card and bank details are only ever entered on Stripe's pages.
 */
export function ManageCardDialog({
  accessToken,
  accounts,
  open,
  onOpenChange,
}: ManageCardDialogProps) {
  const dispatch = useAppDispatch();
  const [clientId, setClientId] = useState<string>('');
  const [opening, setOpening] = useState<'card' | 'ach' | null>(null);

  useEffect(() => {
    if (open) {
      setClientId(accounts[0]?.clientId ?? '');
      setOpening(null);
    }
  }, [open, accounts]);

  const account = accounts.find((a) => a.clientId === clientId);
  const onAch = account?.paymentMethod.type === 'ach';

  const go = async (target: 'card' | 'ach') => {
    if (!account) return;
    setOpening(target);
    try {
      window.location.href =
        target === 'card'
          ? await getCardPortalUrl(accessToken, account.clientId)
          : await getAchSetupUrl(accessToken, account.clientId);
    } catch (err) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: err instanceof Error ? err.message : 'Could not open the payment page.',
        }),
      );
      setOpening(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Manage payment method</DialogTitle>
          <DialogDescription>
            Pay by card, or by bank account (ACH) with no card processing fee.
          </DialogDescription>
        </DialogHeader>

        {accounts.length > 1 ? (
          <div className="space-y-1.5">
            <Label>Account</Label>
            <div className="space-y-2">
              {accounts.map((a) => (
                <label
                  key={a.clientId}
                  className={cn(
                    'flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm',
                    a.clientId === clientId
                      ? 'border-primary bg-primary/5 text-primary'
                      : 'border-input hover:bg-muted/50',
                  )}
                >
                  <input
                    type="radio"
                    name="manage-card-account"
                    className="sr-only"
                    checked={a.clientId === clientId}
                    onChange={() => setClientId(a.clientId)}
                  />
                  {a.clientName}
                </label>
              ))}
            </div>
          </div>
        ) : null}

        {account ? (
          <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
            <span className="text-muted-foreground">Paying by </span>
            <span className="font-medium">
              {onAch
                ? `bank account (ACH) ${account.paymentMethod.label ?? ''}`.trim()
                : 'card'}
            </span>
          </div>
        ) : null}

        <div className="space-y-2">
          <Button
            className="h-auto w-full justify-start py-3 text-left"
            variant="outline"
            disabled={!account || opening !== null}
            onClick={() => void go('card')}
          >
            <CreditCard className="h-4 w-4 shrink-0" />
            <span className="flex flex-col items-start">
              <span>{opening === 'card' ? 'Opening…' : onAch ? 'Pay by card instead' : 'Update card'}</span>
              <span className="text-xs font-normal text-muted-foreground">
                Card payments include a 3% card processing fee.
              </span>
            </span>
          </Button>
          <Button
            className="h-auto w-full justify-start py-3 text-left"
            variant="outline"
            disabled={!account || opening !== null}
            onClick={() => void go('ach')}
          >
            <Building2 className="h-4 w-4 shrink-0" />
            <span className="flex flex-col items-start">
              <span>
                {opening === 'ach'
                  ? 'Opening…'
                  : onAch
                    ? 'Change bank account'
                    : 'Pay by bank account (ACH)'}
              </span>
              <span className="whitespace-normal text-xs font-normal text-muted-foreground">
                No card processing fee. Link your bank on Stripe&apos;s secure page — nothing is
                charged today; it applies from your next billing date.
              </span>
            </span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
