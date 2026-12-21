import { TicketPercent } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { AppAlert } from '@/components/AppAlert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import type { Coupon } from '@/features/billing/paymentLinkApi';
import { PaymentLinkCouponField } from '@/features/billing/PaymentLinkCouponField';
import { buildPaymentLinkPreview, describeCoupon, formatMoney } from '@/features/billing/paymentLinkPreview';
import {
  useApplyNextBillingCouponMutation,
  useGetNextBillingCouponQuery,
  useRemoveNextBillingCouponMutation,
} from '@/features/subscriptions/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { formatDate } from '@/lib/format';
import type { Subscription } from '@/types/domain';

interface NextBillingCouponDialogProps {
  subscription: Subscription | null;
  onOpenChange: (open: boolean) => void;
}

/**
 * A coupon for a subscription's next billing only — a one-time Stripe
 * coupon that comes off that one charge; later billings are full price.
 * One at a time: while one is waiting on the next billing it shows here
 * (with Remove), and another can be added once that billing has used it.
 */
export function NextBillingCouponDialog({ subscription, onOpenChange }: NextBillingCouponDialogProps) {
  const dispatch = useAppDispatch();
  const open = subscription !== null;
  const { data, isFetching, isError, refetch } = useGetNextBillingCouponQuery(subscription?.id ?? '', {
    skip: !open,
    refetchOnMountOrArgChange: true,
  });
  const [apply, { isLoading: applying }] = useApplyNextBillingCouponMutation();
  const [remove, { isLoading: removing }] = useRemoveNextBillingCouponMutation();
  const [picked, setPicked] = useState<Coupon | null>(null);

  useEffect(() => {
    if (open) setPicked(null);
  }, [open, subscription?.id]);

  if (!subscription) return null;

  const pending = data?.coupon ?? null;
  const shown = pending ?? picked;
  const nextInvoice = data?.nextInvoice ?? null;
  // Stripe's own preview of the next invoice when it has one (card fee
  // included); else the subscription's price.
  const baseCents = nextInvoice?.subtotalCents ?? Math.round(subscription.amount * 100);
  const preview = buildPaymentLinkPreview({
    lines: [{ description: 'Next billing', quantity: 1, unitCents: baseCents, recurring: true }],
    coupon: shown,
    currency: 'usd',
    interval: null,
  });
  // A coupon already on it: Stripe's exact figures. One just picked: worked out here.
  const exact = pending !== null && nextInvoice !== null;
  const discountCents = exact ? nextInvoice.discountCents : preview.discountCents;
  const totalCents = exact ? nextInvoice.totalCents : preview.totalCents;
  const nextBillingDate = data?.nextBillingDate ?? subscription.nextBillingDate ?? null;

  const handleApply = async () => {
    if (!picked) return;
    try {
      await apply({ id: subscription.id, couponId: picked.id }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `"${picked.name ?? picked.id}" will come off the next billing.`,
        }),
      );
      onOpenChange(false);
    } catch (err) {
      const error = parseApiError(err, 'Could not apply the coupon.');
      dispatch(toastPushed({ variant: 'destructive', message: error.message }));
    }
  };

  const handleRemove = async () => {
    try {
      await remove({ id: subscription.id }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: 'Coupon removed from the next billing.' }));
    } catch (err) {
      const error = parseApiError(err, 'Could not remove the coupon.');
      dispatch(toastPushed({ variant: 'destructive', message: error.message }));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Next Billing Coupon</DialogTitle>
          <DialogDescription>
            {`SUB-${subscription.subscriptionId}`} · {subscription.planName ?? 'Subscription'} — a
            discount on the next billing only; later billings are full price.
          </DialogDescription>
        </DialogHeader>

        {isFetching ? (
          <div className="space-y-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : isError ? (
          <AppAlert
            variant="warning"
            description={
              <span>
                Couldn't read this subscription's coupon from Stripe.{' '}
                <button type="button" className="font-medium underline" onClick={() => void refetch()}>
                  Retry
                </button>
              </span>
            }
          />
        ) : (
          <div className="space-y-4">
            {pending ? (
              <div className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm dark:border-emerald-900 dark:bg-emerald-950/40">
                <div className="flex gap-2">
                  <TicketPercent className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden />
                  <div>
                    <div className="font-medium">{pending.name ?? pending.id}</div>
                    <div className="text-xs text-muted-foreground">
                      {describeCoupon(pending)} — on the next billing. Add another once it's used.
                    </div>
                  </div>
                </div>
                <Button type="button" variant="outline" size="sm" disabled={removing} onClick={() => void handleRemove()}>
                  {removing ? 'Removing…' : 'Remove'}
                </Button>
              </div>
            ) : (
              <PaymentLinkCouponField
                label="One-time coupon"
                value={picked?.id ?? null}
                onChange={setPicked}
                currency="usd"
                recurring
                oneTimeOnly
              />
            )}

            <dl className="space-y-1.5 rounded-lg border bg-muted/40 p-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">
                  Next billing{nextBillingDate ? ` · ${formatDate(nextBillingDate)}` : ''}
                </dt>
                <dd className="tabular-nums">{formatMoney(baseCents, 'usd')}</dd>
              </div>
              {shown && !preview.couponNotApplicable ? (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <dt>{shown.name ?? shown.id}</dt>
                  <dd className="tabular-nums">−{formatMoney(discountCents, 'usd')}</dd>
                </div>
              ) : null}
              <div className="flex justify-between border-t pt-1.5 font-semibold">
                <dt>Charged then</dt>
                <dd className="tabular-nums">{formatMoney(totalCents, 'usd')}</dd>
              </div>
              <p className="text-xs text-muted-foreground">
                Later billings: {formatMoney(baseCents, 'usd')}, no discount.
                {exact ? " Stripe's figures for the next invoice." : ' Stripe works out the exact charge.'}
              </p>
            </dl>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {pending ? 'Close' : 'Cancel'}
          </Button>
          {!pending ? (
            <Button type="button" disabled={!picked || applying || isFetching} onClick={() => void handleApply()}>
              {applying ? 'Applying…' : 'Apply to next billing'}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
