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
 * "Sync with Stripe" — pulls Stripe's current state into BM; nothing is
 * written to Stripe. `subscriptions` refreshes every Stripe-linked
 * subscription's status and plan (Subscriptions and Clients pages);
 * `packages` refreshes every Stripe-linked package from its Stripe Product
 * (Packages and Products pages — a BM Product has no Stripe counterpart of
 * its own, its packages do).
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
      if (target === 'subscriptions') {
        const result = await syncSubscriptions().unwrap();
        updated =
          result.statusCorrected + result.planCorrected + (result.paymentMethodCorrected ?? 0);
      } else {
        ({ updated, failed } = await syncPackages().unwrap());
      }
      const summary =
        updated === 0
          ? 'everything was already up to date'
          : `${plural(updated, target === 'subscriptions' ? 'subscription' : 'package')} updated`;
      dispatch(
        toastPushed(
          failed === 0
            ? { variant: 'success', message: `Synced with Stripe — ${summary}.` }
            : {
                variant: 'warning',
                message: `Synced with Stripe — ${summary}; ${failed} could not be read from Stripe.`,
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
