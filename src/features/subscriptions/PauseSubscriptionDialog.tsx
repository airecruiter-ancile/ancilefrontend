import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { usePauseSubscriptionMutation } from '@/features/subscriptions/api';
import { LifecycleRuleList } from '@/features/subscriptions/LifecycleRuleList';
import {
  pauseSubscriptionSchema,
  type PauseSubscriptionInput,
} from '@/features/subscriptions/schemas';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency, formatDate } from '@/lib/format';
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
    if (!open) {
      reset({ reason: '' });
    }
  }, [open, reset]);

  const onSubmit = async (values: PauseSubscriptionInput) => {
    if (!subscription) return;
    try {
      await pauseSubscription({ id: subscription.id, reason: values.reason }).unwrap();
      // No local success toast — subscription.pause_scheduled is a real-time
      // notification event; the global toast from useNotificationSocket
      // already confirms this without a second one stacking on top.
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
            Pausing takes effect at the end of the current billing period —
            access and billing continue normally until then. The subscription
            moves to Paused automatically once the period ends.
          </DialogDescription>
        </DialogHeader>

        <Alert variant="warning">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            A reason is mandatory per BRD-002 and is written to the audit log
            alongside the lifecycle change.
          </AlertDescription>
        </Alert>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
            <div className="font-medium">
              {subscription?.clientName ?? <EmptyValue />} · {subscription?.planName ?? <EmptyValue />}
            </div>
            <div className="text-muted-foreground">
              {subscription
                ? `${formatCurrency(subscription.amount)} / ${subscription.billingCycle}`
                : ''}
            </div>
          </div>

          <LifecycleRuleList
            rows={[
              {
                label: 'Current paid access',
                value: 'Retained through period end',
              },
              {
                label: 'Pause takes effect',
                value: subscription?.nextBillingDate
                  ? formatDate(subscription.nextBillingDate)
                  : 'End of current period',
              },
              {
                label: 'Status until then',
                value: 'Active',
              },
              {
                label: 'On resume',
                value: 'New billing period starts, full price charged immediately',
              },
            ]}
          />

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
