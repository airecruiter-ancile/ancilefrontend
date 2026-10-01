import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, ChevronDown, ChevronRight, Link2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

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
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useCancelSubscriptionMutation, useGetCancellationImpactQuery } from '@/features/subscriptions/api';
import {
  cancelSubscriptionSchema,
  type CancelSubscriptionInput,
} from '@/features/subscriptions/schemas';
import { toastPushed } from '@/features/ui/toastSlice';
import { daysUntilCalendar, formatCurrency, formatDate } from '@/lib/format';
import {
  CANCEL_REASON_LABEL,
  CANCEL_REASONS,
  type Subscription,
} from '@/types/domain';

/** Requirement: cancelling with fewer than this many days' notice before the
 * next charge forces an explicit Yes/No choice instead of cancelling
 * outright — subscription-cancellation-notice-period.spec.md. Mirrors the
 * backend's own NOTICE_PERIOD_DAYS constant; the backend re-validates
 * regardless of what this dialog decides. */
const NOTICE_PERIOD_DAYS = 10;

interface CancelSubscriptionDialogProps {
  subscription: Subscription | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Escape hatch out of cancellation — e.g. the client's next billing date
   * falls inside the notice window purely because it's due soon, and
   * pushing it out would solve that without cancelling anything. Closes
   * this dialog and hands the subscription off to the caller's own
   * ChangeNextBillingDateDialog. */
  onChangeBillingDateRequested: (s: Subscription) => void;
}

export function CancelSubscriptionDialog({
  subscription,
  open,
  onOpenChange,
  onChangeBillingDateRequested,
}: CancelSubscriptionDialogProps) {
  const dispatch = useAppDispatch();
  const [cancelSubscription, { isLoading }] = useCancelSubscriptionMutation();
  // subscription-cascading-cancellation.spec.md — fetched fresh each time
  // the dialog opens, mirroring the notice-period check's own live-data
  // convention. Empty/isMainPackage:false for an Add-on, so this banner
  // never renders when cancelling one directly.
  const { data: impact } = useGetCancellationImpactQuery(subscription?.id ?? '', {
    skip: !open || !subscription,
  });
  const affectedAddOns = impact?.isMainPackage ? impact.affectedAddOns : [];
  // Reason is optional and collapsed by default — expanded on demand via
  // the toggle below, not tied to whether a value has been picked yet.
  const [reasonExpanded, setReasonExpanded] = useState(false);

  const form = useForm<CancelSubscriptionInput>({
    resolver: zodResolver(cancelSubscriptionSchema),
    defaultValues: { reason: undefined, notes: '' },
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = form;

  useEffect(() => {
    if (!open) {
      reset({ reason: undefined, notes: '' });
      setReasonExpanded(false);
    }
  }, [open, reset]);

  const withinNoticeWindow =
    subscription?.nextBillingDate !== undefined &&
    subscription.nextBillingDate !== null &&
    daysUntilCalendar(subscription.nextBillingDate) < NOTICE_PERIOD_DAYS;

  const submitCancellation = async (
    values: CancelSubscriptionInput,
    action?: 'defer' | 'charge_and_credit' | 'reject',
  ) => {
    if (!subscription) return;
    try {
      const result = await cancelSubscription({
        id: subscription.id,
        reason: values.reason,
        notes: values.notes,
        ...(action !== undefined && { insufficientNoticeAction: action }),
      }).unwrap();

      const cascadeSuffix =
        affectedAddOns.length > 0
          ? ` ${affectedAddOns.length} add-on subscription${affectedAddOns.length === 1 ? '' : 's'} will cancel with it.`
          : '';

      if (action === 'defer' && result.pendingCancellation) {
        dispatch(
          toastPushed({
            variant: 'success',
            message: `Cancellation scheduled — ${subscription.clientName} won't be charged again; finalizes on ${formatDate(result.pendingCancellation.finalizeAt)}.${cascadeSuffix}`,
          }),
        );
      } else if (action === 'charge_and_credit' && result.pendingCancellation) {
        dispatch(
          toastPushed({
            variant: 'success',
            message: `Final cycle will be charged as scheduled; ${subscription.clientName} keeps access through ${formatDate(result.pendingCancellation.finalizeAt)} before the subscription is cancelled.${cascadeSuffix}`,
          }),
        );
      } else if (action === 'reject') {
        dispatch(
          toastPushed({
            variant: 'success',
            message: `Cancellation request rejected — ${subscription.clientName}'s subscription stays active with no changes.`,
          }),
        );
      }
      // Outright immediate cancel (no action): no local success toast —
      // subscription.cancelled is a real-time notification event; the
      // global toast from useNotificationSocket already confirms this
      // without a second one stacking on top.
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

  // Outside the notice window: the form's own submit cancels immediately,
  // exactly as before this feature existed.
  const onSubmit = (values: CancelSubscriptionInput) => submitCancellation(values);
  // Within it: Yes/No sit right on the same form (no extra click needed to
  // reveal them) — each re-runs validation/the zod transform itself rather
  // than reading raw, untransformed form state via getValues().
  const handleYes = handleSubmit((values) => submitCancellation(values, 'defer'));
  const handleNo = handleSubmit((values) => submitCancellation(values, 'charge_and_credit'));
  const handleKeepActive = handleSubmit((values) => submitCancellation(values, 'reject'));

  const handleChangeBillingDateInstead = () => {
    if (!subscription) return;
    onOpenChange(false);
    onChangeBillingDateRequested(subscription);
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

        {withinNoticeWindow && subscription?.nextBillingDate ? (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div>
                Client&apos;s next billing date is {formatDate(subscription.nextBillingDate)},
                which does not satisfy the required 10-day notice period.
              </div>
            </div>
          </div>
        ) : null}

        {affectedAddOns.length > 0 ? (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <div className="flex items-start gap-2">
              <Link2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div className="space-y-1.5">
                <p>
                  Cancelling this Main Package subscription will also cancel all
                  active Add-on subscriptions for this client after the notice
                  period.
                </p>
                <ul className="space-y-0.5">
                  {affectedAddOns.map((addOn) => (
                    <li key={addOn.id} className="flex items-center justify-between gap-2">
                      <span>{addOn.planName}</span>
                      <span className="text-amber-700">
                        {formatCurrency(addOn.amount)} / {addOn.billingCycle}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : null}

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

          <button
            type="button"
            onClick={handleChangeBillingDateInstead}
            className="text-xs font-medium text-primary hover:underline"
          >
            Change billing date instead of cancelling
          </button>

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setReasonExpanded((v) => !v)}
              className="flex items-center gap-1 text-sm font-medium text-foreground hover:text-primary"
              aria-expanded={reasonExpanded}
              aria-controls="cancel-reason-notes-fields"
            >
              {reasonExpanded ? (
                <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
              )}
              Reason &amp; notes (optional)
            </button>
            {reasonExpanded ? (
              <div id="cancel-reason-notes-fields" className="space-y-3">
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
                  <Label htmlFor="cancel-notes">Additional notes</Label>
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
              </div>
            ) : null}
          </div>

          {withinNoticeWindow ? (
            <>
              <p className="text-sm font-medium text-foreground">
                This is not a 10-day notice period. Do you want to cancel the subscription
                without charging the client?
              </p>
              <DialogFooter className="sm:justify-between">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={isLoading}
                >
                  Cancel
                </Button>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleKeepActive}
                    disabled={isLoading}
                  >
                    {isLoading ? 'Working…' : 'Keep Subscription Active'}
                  </Button>
                  <Button type="button" variant="outline" onClick={handleNo} disabled={isLoading}>
                    {isLoading ? 'Working…' : 'No'}
                  </Button>
                  <Button type="button" variant="destructive" onClick={handleYes} disabled={isLoading}>
                    {isLoading ? 'Working…' : 'Yes'}
                  </Button>
                </div>
              </DialogFooter>
            </>
          ) : (
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isLoading}
              >
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={isLoading}>
                {isLoading ? 'Cancelling…' : 'Cancel subscription'}
              </Button>
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
