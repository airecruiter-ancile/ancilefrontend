import { zodResolver } from '@hookform/resolvers/zod';
import { AlertOctagon } from 'lucide-react';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { selectSession } from '@/features/auth/authSlice';
import { useCancelSubscriptionMutation } from '@/features/subscriptions/api';
import {
  cancelSubscriptionSchema,
  type CancelSubscriptionInput,
} from '@/features/subscriptions/schemas';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency } from '@/lib/format';
import {
  CANCEL_REASON_LABEL,
  CANCEL_REASONS,
  type Subscription,
} from '@/types/domain';

interface CancelSubscriptionDialogProps {
  subscription: Subscription | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CancelSubscriptionDialog({
  subscription,
  open,
  onOpenChange,
}: CancelSubscriptionDialogProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const [cancelSubscription, { isLoading }] = useCancelSubscriptionMutation();

  const form = useForm<CancelSubscriptionInput>({
    resolver: zodResolver(cancelSubscriptionSchema),
    defaultValues: { reason: 'client_request', notes: '' },
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = form;

  useEffect(() => {
    if (!open) reset({ reason: 'client_request', notes: '' });
  }, [open, reset]);

  const onSubmit = async (values: CancelSubscriptionInput) => {
    if (!subscription) return;
    try {
      await cancelSubscription({
        id: subscription.id,
        reason: values.reason,
        notes: values.notes,
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${subscription.clientName} · ${subscription.planName} cancelled. Stripe subscription closed.`,
        }),
      );
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not cancel the subscription. Please try again.',
        }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cancel subscription</DialogTitle>
          <DialogDescription>
            Cancellation terminates the Stripe subscription and turns off
            services. This action is permanent — a fresh subscription would need
            to be created to reinstate service.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
          <div className="flex items-start gap-2">
            <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              Both the reason code and (where relevant) notes are written to the
              audit log against your BM user.
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
            <div className="font-medium">
              {subscription?.clientName ?? '—'} · {subscription?.planName ?? '—'}
            </div>
            <div className="text-muted-foreground">
              {subscription
                ? `${formatCurrency(subscription.amount)} / ${subscription.billingCycle}`
                : ''}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cancel-reason">Reason</Label>
            <Controller
              name="reason"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="cancel-reason">
                    <SelectValue placeholder="Select a reason" />
                  </SelectTrigger>
                  <SelectContent>
                    {CANCEL_REASONS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {CANCEL_REASON_LABEL[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.reason ? (
              <p className="text-xs font-medium text-destructive">
                {errors.reason.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cancel-notes">Additional notes (optional)</Label>
            <Textarea
              id="cancel-notes"
              rows={3}
              placeholder="Any context for the audit log"
              {...register('notes')}
            />
            {errors.notes ? (
              <p className="text-xs font-medium text-destructive">
                {errors.notes.message}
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
              Keep active
            </Button>
            <Button type="submit" variant="destructive" disabled={isLoading}>
              {isLoading ? 'Cancelling…' : 'Cancel subscription'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
