import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';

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
import { Textarea } from '@/components/ui/textarea';
import { selectSession } from '@/features/auth/authSlice';
import { usePauseSubscriptionMutation } from '@/features/subscriptions/api';
import {
  pauseSubscriptionSchema,
  type PauseSubscriptionInput,
} from '@/features/subscriptions/schemas';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency } from '@/lib/format';
import type { Subscription } from '@/types/domain';

interface PauseSubscriptionDialogProps {
  subscription: Subscription | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function PauseSubscriptionDialog({
  subscription,
  open,
  onOpenChange,
}: PauseSubscriptionDialogProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const [pauseSubscription, { isLoading }] = usePauseSubscriptionMutation();

  const form = useForm<PauseSubscriptionInput>({
    resolver: zodResolver(pauseSubscriptionSchema),
    defaultValues: { reason: '' },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = form;

  useEffect(() => {
    if (!open) reset({ reason: '' });
  }, [open, reset]);

  const onSubmit = async (values: PauseSubscriptionInput) => {
    if (!subscription) return;
    try {
      await pauseSubscription({
        id: subscription.id,
        reason: values.reason,
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${subscription.clientName} · ${subscription.planName} paused. ATS and Funnel notified.`,
        }),
      );
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not pause the subscription. Please try again.',
        }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Pause subscription</DialogTitle>
          <DialogDescription>
            Pausing this subscription immediately suspends the linked ATS and
            Funnel services. Billing is halted until you resume it.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              A reason is mandatory per BRD-002 and is written to the audit log
              alongside the lifecycle change.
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
            <Label htmlFor="pause-reason">Reason for pause</Label>
            <Textarea
              id="pause-reason"
              rows={4}
              placeholder="e.g. Client requested pause for Q4 hiring freeze"
              aria-invalid={Boolean(errors.reason)}
              aria-describedby={errors.reason ? 'pause-reason-error' : undefined}
              {...register('reason')}
            />
            {errors.reason ? (
              <p
                id="pause-reason-error"
                className="text-xs font-medium text-destructive"
              >
                {errors.reason.message}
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
            <Button type="submit" disabled={isLoading}>
              {isLoading ? 'Pausing…' : 'Pause subscription'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
