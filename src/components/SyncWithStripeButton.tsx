import { RefreshCw } from 'lucide-react';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { useSyncInvoicesWithStripeMutation } from '@/features/billing/api';
import { useSyncPackagesWithStripeMutation } from '@/features/products/api';
import { useSyncSubscriptionsWithStripeMutation } from '@/features/subscriptions/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { cn } from '@/lib/utils';

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/**
 * "Sync with Stripe" — pulls Stripe's current state into BM from the Stripe
 * account BM is connected to (live or sandbox keys). `subscriptions`
 * refreshes every Stripe-linked subscription's status, plan and billed
 * amount (Subscriptions and Clients pages); `packages` works both ways — a
 * package whose Stripe Product isn't in the connected account gets one
 * there, then every package is refreshed, prices included, from its Product
 * (Packages and Products pages — a BM Product has no Stripe counterpart of
 * its own, its packages do); `invoices` brings every Stripe-linked
 * subscription's invoices into Invoice history (Billing page).
 */
export function SyncWithStripeButton({
  target,
}: {
  target: 'subscriptions' | 'packages' | 'invoices';
}) {
  const dispatch = useAppDispatch();
  const [syncSubscriptions, subscriptionsState] = useSyncSubscriptionsWithStripeMutation();
  const [syncPackages, packagesState] = useSyncPackagesWithStripeMutation();
  const [syncInvoices, invoicesState] = useSyncInvoicesWithStripeMutation();
  const isSyncing = {
    subscriptions: subscriptionsState.isLoading,
    packages: packagesState.isLoading,
    invoices: invoicesState.isLoading,
  }[target];

  const handleClick = async () => {
    try {
      let updated: number;
      let failed = 0;
      // What a "not found" count is of — invoices come per subscription.
      let failedNoun: string = target === 'packages' ? 'package' : 'subscription';
      const details: string[] = [];
      // Why things failed, when the API says (packages).
      let failureReasons: string[] = [];
      if (target === 'invoices') {
        const result = await syncInvoices().unwrap();
        updated = result.created + result.updated;
        failed = result.notInStripe + result.failed;
        failedNoun = 'subscription';
        if (result.created > 0) {
          details.push(`${result.created} new`);
        }
      } else if (target === 'subscriptions') {
        const result = await syncSubscriptions().unwrap();
        const amounts = result.amountCorrected ?? 0;
        updated =
          result.statusCorrected +
          result.planCorrected +
          (result.paymentMethodCorrected ?? 0) +
          amounts;
        failed = result.notInStripe ?? 0;
        if (amounts > 0) {
          details.push(`${plural(amounts, 'amount')} taken from Stripe`);
        }
      } else {
        const result = await syncPackages().unwrap();
        const created = result.created ?? 0;
        updated = result.updated + created;
        failed = result.failed;
        failureReasons = (result.failures ?? []).map((f) => `${f.name}: ${f.reason}`);
        if (created > 0) {
          details.push(`${plural(created, 'package')} added to the connected Stripe account`);
        }
        if ((result.pricesUpdated ?? 0) > 0) {
          details.push(`${plural(result.pricesUpdated ?? 0, 'price')} taken from Stripe`);
        }
      }
      const noun = { subscriptions: 'subscription', packages: 'package', invoices: 'invoice' }[
        target
      ];
      const summary =
        updated === 0
          ? 'everything was already up to date'
          : `${plural(updated, noun)} updated${details.length > 0 ? ` (${details.join(', ')})` : ''}`;
      dispatch(
        toastPushed(
          failed === 0
            ? { variant: 'success', message: `Synced with Stripe — ${summary}.` }
            : failureReasons.length > 0
              ? {
                  variant: 'warning',
                  message: `Synced with Stripe — ${summary}; ${plural(failed, failedNoun)} failed (${failureReasons.slice(0, 3).join('; ')}${failureReasons.length > 3 ? '; …' : ''}).`,
                }
              : {
                  variant: 'warning',
                  message: `Synced with Stripe — ${summary}; ${plural(failed, failedNoun)} not found in the connected Stripe account.`,
                },
        ),
      );
    } catch (err) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: parseApiError(err, 'Could not sync with Stripe. Please try again.').message,
        }),
      );
    }
  };

  return (
    <Button
      variant="outline"
      size="icon"
      className="h-9 w-9"
      onClick={handleClick}
      disabled={isSyncing}
      title={isSyncing ? 'Syncing with Stripe…' : 'Sync with Stripe'}
      aria-label={isSyncing ? 'Syncing with Stripe' : 'Sync with Stripe'}
    >
      <RefreshCw className={cn('h-4 w-4', isSyncing && 'animate-spin')} />
    </Button>
  );
}
