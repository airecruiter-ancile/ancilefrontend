import { RefreshCw } from 'lucide-react';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { useSyncPackagesWithStripeMutation } from '@/features/products/api';
import { useSyncSubscriptionsWithStripeMutation } from '@/features/subscriptions/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { cn } from '@/lib/utils';

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/**
 * "Sync with Stripe" — pulls Stripe's current state into BM from the Stripe
 * account BM is connected to (live or sandbox keys); nothing is written to
 * Stripe. `subscriptions` refreshes every Stripe-linked subscription's
 * status, plan and billed amount (Subscriptions and Clients pages);
 * `packages` refreshes every Stripe-linked package, prices included, from
 * its Stripe Product (Packages and Products pages — a BM Product has no
 * Stripe counterpart of its own, its packages do).
 */
export function SyncWithStripeButton({ target }: { target: 'subscriptions' | 'packages' }) {
  const dispatch = useAppDispatch();
  const [syncSubscriptions, subscriptionsState] = useSyncSubscriptionsWithStripeMutation();
  const [syncPackages, packagesState] = useSyncPackagesWithStripeMutation();
  const isSyncing =
    target === 'subscriptions' ? subscriptionsState.isLoading : packagesState.isLoading;

  const handleClick = async () => {
    try {
      let updated: number;
      let failed = 0;
      const details: string[] = [];
      if (target === 'subscriptions') {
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
        ({ updated, failed } = result);
        if ((result.pricesUpdated ?? 0) > 0) {
          details.push(`${plural(result.pricesUpdated ?? 0, 'price')} taken from Stripe`);
        }
      }
      const noun = target === 'subscriptions' ? 'subscription' : 'package';
      const summary =
        updated === 0
          ? 'everything was already up to date'
          : `${plural(updated, noun)} updated${details.length > 0 ? ` (${details.join(', ')})` : ''}`;
      dispatch(
        toastPushed(
          failed === 0
            ? { variant: 'success', message: `Synced with Stripe — ${summary}.` }
            : {
                variant: 'warning',
                message: `Synced with Stripe — ${summary}; ${plural(failed, noun)} not found in the connected Stripe account.`,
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
