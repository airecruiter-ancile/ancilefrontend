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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  useGetPausePreviewQuery,
  usePauseSubscriptionMutation,
} from '@/features/subscriptions/api';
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
  // Fetched fresh each time the dialog opens — `skip` while closed so it
  // never fires for a subscription that isn't actually being paused yet.
  const previewQ = useGetPausePreviewQuery(subscription?.id ?? '', {
    skip: !open || !subscription,
  });
  const preview = previewQ.data;

  const form = useForm<PauseSubscriptionInput>({
    resolver: zodResolver(pauseSubscriptionSchema),
    defaultValues: { reason: '', refundAmount: 0 },
  });

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = form;

  useEffect(() => {
    if (!open) {
      reset({ reason: '', refundAmount: 0 });
    }
  }, [open, reset]);

  // Once the preview resolves, default the field to the suggested credit —
  // matches RefundInvoiceDialog's own "default from the data, let staff
  // edit" pattern. `setValue` (not `reset`) so this never clobbers a reason
  // staff already started typing while the preview was still loading.
  useEffect(() => {
    if (open && preview?.eligible) {
      setValue('refundAmount', preview.suggestedAmountCents / 100);
    }
  }, [open, preview, setValue]);

  const onSubmit = async (values: PauseSubscriptionInput) => {
    if (!subscription) return;
    try {
      await pauseSubscription({
        id: subscription.id,
        reason: values.reason,
        refundAmountCents:
          values.refundAmount !== undefined ? Math.round(values.refundAmount * 100) : undefined,
      }).unwrap();
      // No local success toast — subscription.paused is a real-time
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
            Pausing this subscription immediately suspends the linked ATS and
            Funnel services. Billing is halted until you resume it.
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
                value: 'Retained',
              },
              {
                label: 'Next renewal',
                value: 'Blocked',
              },
              ...(subscription?.nextBillingDate
                ? [{ label: 'Access until', value: formatDate(subscription.nextBillingDate) }]
                : []),
              {
                label: 'Status after period ends',
                value: 'Paused',
              },
              {
                label: 'On resume',
                value: 'New billing period starts, full price charged',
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

          {preview?.eligible ? (
            <div className="space-y-1.5">
              <Label htmlFor="pause-refund-amount">
                Credit to client for unused time (optional)
              </Label>
              <Input
                id="pause-refund-amount"
                type="number"
                step="0.01"
                min="0"
                max={preview.maxAmountCents / 100}
                {...register('refundAmount')}
              />
              <p className="text-xs text-muted-foreground">
                Suggested: {formatCurrency(preview.suggestedAmountCents / 100)} for the remaining
                time in the current billing period. Issued as an immediate Stripe refund — clear
                to 0 to pause with no credit.
              </p>
              {errors.refundAmount ? (
                <p className="text-xs font-medium text-destructive">
                  {errors.refundAmount.message}
                </p>
              ) : null}
            </div>
          ) : null}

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
