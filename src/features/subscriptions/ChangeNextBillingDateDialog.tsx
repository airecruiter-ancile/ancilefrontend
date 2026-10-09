import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarClock } from 'lucide-react';
import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { EmptyValue } from '@/components/EmptyValue';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useChangeNextBillingDateMutation } from '@/features/subscriptions/api';
import {
  changeNextBillingDateSchema,
  type ChangeNextBillingDateInput,
} from '@/features/subscriptions/schemas';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDate } from '@/lib/format';
import type { Subscription } from '@/types/domain';

/** yyyy-MM-dd for the native `<input type="date">` value — without this,
 * the browser's calendar defaults to *today's* month, not the subscription's
 * actual current billing month, which is confusing when they're different. */
function toDateInputValue(value: string | null | undefined): string {
  if (!value) return '';
  return value.slice(0, 10);
}

interface ChangeNextBillingDateDialogProps {
  subscription: Subscription | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ChangeNextBillingDateDialog({
  subscription,
  open,
  onOpenChange,
}: ChangeNextBillingDateDialogProps) {
  const dispatch = useAppDispatch();
  const [changeNextBillingDate, { isLoading }] = useChangeNextBillingDateMutation();

  const form = useForm<ChangeNextBillingDateInput>({
    resolver: zodResolver(changeNextBillingDateSchema),
    defaultValues: { nextBillingDate: '' },
  });

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = form;

  const pickedDate = useWatch({ control, name: 'nextBillingDate' });
  const currentDate = toDateInputValue(subscription?.nextBillingDate);
  // No point calling the API (or hitting Stripe) to "change" the date to
  // what it already is.
  const isUnchanged = pickedDate === currentDate;

  useEffect(() => {
    if (open) {
      reset({ nextBillingDate: toDateInputValue(subscription?.nextBillingDate) });
    } else {
      reset({ nextBillingDate: '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reset]);

  const onSubmit = async (values: ChangeNextBillingDateInput) => {
    if (!subscription) return;
    try {
      await changeNextBillingDate({
        id: subscription.id,
        nextBillingDate: values.nextBillingDate,
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Next billing date for ${subscription.clientName} moved to ${formatDate(values.nextBillingDate)}.`,
        }),
      );
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not change the billing date. Please try again.',
        }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Change next billing date</DialogTitle>
          <DialogDescription>
            {subscription?.status === 'active'
              ? 'This subscription is already active on Stripe — the next charge moves to exactly this date, and every charge after that follows the same new schedule.'
              : 'No charge has happened yet, so this sets exactly when the first automatic charge will occur.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
            <div className="font-medium">
              {subscription?.clientName ?? <EmptyValue />} · {subscription?.planName ?? <EmptyValue />}
            </div>
            <div className="text-muted-foreground">
              Current next billing: {subscription?.nextBillingDate ? formatDate(subscription.nextBillingDate) : <EmptyValue />}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="next-billing-date">New next billing date</Label>
            <Input
              id="next-billing-date"
              type="date"
              aria-invalid={Boolean(errors.nextBillingDate)}
              aria-describedby={errors.nextBillingDate ? 'next-billing-date-error' : undefined}
              {...register('nextBillingDate')}
            />
            {errors.nextBillingDate ? (
              <p id="next-billing-date-error" className="text-xs font-medium text-destructive">
                {errors.nextBillingDate.message}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading || isUnchanged}>
              <CalendarClock className="h-4 w-4" />
              {isLoading ? 'Saving…' : 'Change date'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
