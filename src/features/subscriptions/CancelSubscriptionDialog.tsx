import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, ChevronDown, ChevronRight, Link2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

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
import { DatePicker } from '@/components/ui/date-picker';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { useCancelSubscriptionMutation, useGetCancellationImpactQuery } from '@/features/subscriptions/api';
import { LifecycleRuleList } from '@/features/subscriptions/LifecycleRuleList';
import { OptionCard } from '@/features/subscriptions/OptionCard';
import {
  cancelSubscriptionSchema,
  type CancelSubscriptionInput,
} from '@/features/subscriptions/schemas';
import { toastPushed } from '@/features/ui/toastSlice';
import { daysUntilCalendar, formatCurrency, formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  CANCEL_REASON_LABEL,
  CANCEL_REASONS,
  type Subscription,
} from '@/types/domain';

type NoticeAction = 'defer' | 'charge_and_credit';

const CHARGE_AND_CREDIT_DAYS = 30;

function addDaysLocal(value: string | Date, days: number): Date {
  const d = new Date(value);
  d.setDate(d.getDate() + days);
  return d;
}

/** yyyy-MM-dd of the LOCAL calendar day (what the native date input and
 * the admin see). `toISOString().slice(0, 10)` gave the UTC day instead —
 * east of UTC (e.g. IST) local midnight is still the previous day in UTC,
 * so every default/min date came out one day early (found live
 * 2026-11-03: a Dec 3 + 30-day "Credit and Cancel" showed Jan 1, not Jan 2). */
function toLocalDateInputValue(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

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
}

export function CancelSubscriptionDialog({
  subscription,
  open,
  onOpenChange,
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
  // Which of the three within-notice-window options is highlighted —
  // defaults to the "Approve" card, mirroring today's destructive-by-default
  // "Yes" button so nothing about the default outcome changes, only how
  // it's chosen.
  const [selectedAction, setSelectedAction] = useState<NoticeAction>('defer');
  // Only used by 'charge_and_credit' ("Credit and Cancel") — the admin can
  // move the finalize date later than the default +30 days; the backend
  // re-validates it's strictly after nextBillingDate regardless. yyyy-MM-dd
  // for the native date input, reset to the default whenever the card
  // selection or the underlying subscription changes so a stale edit from a
  // previous open never silently carries over.
  const [customFinalizeDate, setCustomFinalizeDate] = useState('');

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
      setSelectedAction('defer');
      setCustomFinalizeDate('');
    }
  }, [open, reset]);

  const withinNoticeWindow =
    subscription?.nextBillingDate !== undefined &&
    subscription.nextBillingDate !== null &&
    daysUntilCalendar(subscription.nextBillingDate) < NOTICE_PERIOD_DAYS;

  // Main and Add-on cancellations share this one dialog, and per request
  // should look identical regardless of category — the Cancellation
  // Request summary, the three Administrator Decision cards, and the
  // Cancellation Logic table all render for both. Only `affectedAddOns`
  // above (empty for an Add-on) and the notice-window copy below still
  // differ by subscription, never the layout itself.
  const showRichLayout = subscription !== null;

  // "Approve Cancellation" mirrors the backend's own resolution exactly
  // (subscription.service.ts cancel()): with sufficient notice (nextBillingDate
  // is NOTICE_PERIOD_DAYS or more out), access continues through
  // nextBillingDate itself — already paid for, no extra padding on top.
  // With insufficient notice, it's capped at today + NOTICE_PERIOD_DAYS, same
  // as before. `withinNoticeWindow` already encodes exactly this same
  // boundary (`daysUntilCalendar(...) < NOTICE_PERIOD_DAYS`), so it's reused
  // here rather than re-deriving a second comparison.
  const deferFinalizeDate =
    withinNoticeWindow || !subscription?.nextBillingDate
      ? addDaysLocal(new Date(), NOTICE_PERIOD_DAYS)
      : new Date(subscription.nextBillingDate);

  // The cancellation date shown for "Approve Cancellation": the end of the
  // required notice period counted from today (e.g. requested 11-03 →
  // 11-13). Service still runs until `deferFinalizeDate` (the paid-through
  // next billing date, or this same date when that's sooner), with no
  // further charge.
  const noticeEndDate = addDaysLocal(new Date(), NOTICE_PERIOD_DAYS);

  // "Credit and Cancel" default, mirroring the same backend branch: sufficient
  // notice -> nextBillingDate + CHARGE_AND_CREDIT_DAYS (the final cycle
  // bills, then 30 more days' credited access); insufficient notice ->
  // today + NOTICE_PERIOD_DAYS (the same floor "Approve Cancellation" uses —
  // a renewal landing this soon doesn't earn the full 30-day window).
  // Recomputed fresh whenever "Credit and Cancel" is selected and no custom
  // date has been typed yet, so the field never opens blank.
  const defaultFinalizeDate = subscription?.nextBillingDate
    ? toLocalDateInputValue(
        withinNoticeWindow
          ? addDaysLocal(new Date(), NOTICE_PERIOD_DAYS)
          : addDaysLocal(subscription.nextBillingDate, CHARGE_AND_CREDIT_DAYS),
      )
    : '';
  // The floor the backend will actually validate a custom date against —
  // must mirror cancel()'s own validation exactly so the date picker's `min`
  // (and isCreditAndCancelDateInvalid below) never disagree with what the
  // backend will accept.
  const minFinalizeDate = subscription?.nextBillingDate
    ? toLocalDateInputValue(
        withinNoticeWindow
          ? addDaysLocal(new Date(), NOTICE_PERIOD_DAYS)
          : addDaysLocal(subscription.nextBillingDate, 1),
      )
    : undefined;
  useEffect(() => {
    if (selectedAction === 'charge_and_credit' && !customFinalizeDate && defaultFinalizeDate) {
      setCustomFinalizeDate(defaultFinalizeDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAction, defaultFinalizeDate]);

  // Blocks Confirm the same way the backend itself would reject the
  // request — empty, or not strictly after nextBillingDate — so a doomed
  // submit never reaches the API in the first place.
  const isCreditAndCancelDateInvalid =
    selectedAction === 'charge_and_credit' &&
    (!customFinalizeDate || (minFinalizeDate !== undefined && customFinalizeDate < minFinalizeDate));

  const submitCancellation = async (
    values: CancelSubscriptionInput,
    action?: 'defer' | 'charge_and_credit',
  ) => {
    if (!subscription) return;
    try {
      const result = await cancelSubscription({
        id: subscription.id,
        reason: values.reason,
        notes: values.notes,
        ...(action !== undefined && { insufficientNoticeAction: action }),
        ...(action === 'charge_and_credit' &&
          customFinalizeDate && { finalizeCancellationAt: customFinalizeDate }),
      }).unwrap();

      const cascadeSuffix =
        affectedAddOns.length > 0
          ? ` ${affectedAddOns.length} add-on subscription${affectedAddOns.length === 1 ? '' : 's'} will cancel with it.`
          : '';

      // Every cancellation now defers (no more immediate cancel) — always a
      // local success toast rather than relying on the real-time
      // subscription.cancelled notification, since that event no longer
      // fires at request time at all (only once the cron finalizes it days
      // later).
      if (action === 'charge_and_credit' && result.pendingCancellation) {
        dispatch(
          toastPushed({
            variant: 'success',
            message: `Final cycle will be charged as scheduled; ${subscription.clientName} keeps access through ${formatDate(result.pendingCancellation.finalizeAt)} before the subscription is cancelled.${cascadeSuffix}`,
          }),
        );
      } else if (result.pendingCancellation) {
        dispatch(
          toastPushed({
            variant: 'success',
            message: `Cancellation scheduled — ${subscription.clientName} won't be charged again; finalizes on ${formatDate(result.pendingCancellation.finalizeAt)}.${cascadeSuffix}`,
          }),
        );
      }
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

  // Every cancellation now defers by the 10-day notice period regardless of
  // how much notice was actually given (subscription-cancellation-notice-period.spec.md,
  // revised) — so whichever card is selected is always forwarded as-is, the
  // same for Main and Add-on cancellations. Confirm always re-runs
  // validation/the zod transform via handleSubmit rather than reading raw
  // form state.
  const handleConfirm = handleSubmit((values) => submitCancellation(values, selectedAction));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'max-h-[85vh] overflow-y-auto',
          showRichLayout ? 'sm:max-w-2xl' : 'sm:max-w-md',
        )}
      >
        <DialogHeader>
          <DialogTitle>Cancel subscription</DialogTitle>
          <DialogDescription>
            Cancellation terminates the Stripe subscription and turns off
            services. This action is permanent — a fresh subscription would need
            to be created to reinstate service.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleConfirm} className="space-y-5">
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

          {showRichLayout && subscription?.nextBillingDate ? (
            <section className="space-y-2">
              <p className="text-sm font-semibold text-foreground">Cancellation request</p>
              <Alert variant={withinNoticeWindow ? 'warning' : 'default'}>
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  {withinNoticeWindow ? (
                    <>
                      Cancellation was requested with{' '}
                      {Math.max(daysUntilCalendar(subscription.nextBillingDate), 0)} days&apos; notice
                      before the next billing date. Your policy requires {NOTICE_PERIOD_DAYS} days&apos;
                      notice. Administrator action is required.
                    </>
                  ) : (
                    <>
                      Cancellation was requested with{' '}
                      {Math.max(daysUntilCalendar(subscription.nextBillingDate), 0)} days&apos; notice
                      before the next billing date — at or above the required {NOTICE_PERIOD_DAYS} days,
                      so this can proceed without a forced renewal.
                    </>
                  )}
                </AlertDescription>
              </Alert>

              <LifecycleRuleList
                rows={[
                  { label: 'Cancellation requested', value: formatDate(new Date()) },
                  { label: 'Next billing date', value: formatDate(subscription.nextBillingDate) },
                  {
                    label: 'Notice provided',
                    value: `${Math.max(daysUntilCalendar(subscription.nextBillingDate), 0)} days`,
                  },
                  { label: 'Required notice', value: `${NOTICE_PERIOD_DAYS} days` },
                ]}
              />
            </section>
          ) : null}

          {affectedAddOns.length > 0 ? (
            <Alert variant="warning">
              <Link2 className="h-4 w-4" />
              <AlertDescription className="space-y-1.5">
                <p>
                  Cancelling this Main Package subscription will also cancel all
                  active Add-on subscriptions for this client after the notice
                  period.
                </p>
                <ul className="space-y-0.5">
                  {affectedAddOns.map((addOn) => (
                    <li key={addOn.id} className="flex items-center justify-between gap-2">
                      <span>{addOn.planName}</span>
                      <span className="text-amber-700 dark:text-amber-400">
                        {formatCurrency(addOn.amount)} / {addOn.billingCycle}
                      </span>
                    </li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}

          {showRichLayout && subscription ? <Separator /> : null}

          {showRichLayout && subscription ? (
            <section className="space-y-2.5">
              <div>
                <p className="text-sm font-semibold text-foreground">Administrator decision</p>
                <p className="text-xs text-muted-foreground">Choose how to handle this request.</p>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <OptionCard
                  title="Approve Cancellation"
                  description={
                    withinNoticeWindow
                      ? 'No charge going forward. Access continues for the 10-day notice period, then ends.'
                      : 'No charge going forward. Access continues through the already-paid-for billing period, then ends.'
                  }
                  icon={<AlertTriangle className="h-4 w-4" />}
                  selected={selectedAction === 'defer'}
                  onSelect={() => setSelectedAction('defer')}
                  rows={[
                    { label: 'Cancellation date', value: formatDate(noticeEndDate) },
                    { label: 'Access until', value: formatDate(deferFinalizeDate) },
                    { label: 'Next renewal', value: 'Not charged' },
                  ]}
                />

                <OptionCard
                  title="Credit and Cancel"
                  description="Allow the next renewal to bill, then cancel on a later date with extended access."
                  icon={<Link2 className="h-4 w-4" />}
                  selected={selectedAction === 'charge_and_credit'}
                  onSelect={() => setSelectedAction('charge_and_credit')}
                  rows={[
                    { label: 'Cancellation date', value: formatDate(noticeEndDate) },
                    {
                      label: 'Next renewal',
                      value: subscription ? `${formatCurrency(subscription.amount)} (billed)` : '—',
                    },
                    {
                      label: 'Access until',
                      value: customFinalizeDate
                        ? formatDate(customFinalizeDate)
                        : defaultFinalizeDate
                          ? formatDate(defaultFinalizeDate)
                          : '—',
                    },
                  ]}
                />
              </div>

              {selectedAction === 'defer' ? (
                <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
                  <p className="text-xs font-semibold text-foreground">Approve Cancellation — details</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Cancellation date</Label>
                      <div className="flex h-9 items-center rounded-md border bg-muted/40 px-3 text-sm">
                        {formatDate(noticeEndDate)}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Today + the required {NOTICE_PERIOD_DAYS}-day notice period.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Access until</Label>
                      <div className="flex h-9 items-center rounded-md border bg-muted/40 px-3 text-sm">
                        {formatDate(deferFinalizeDate)}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {withinNoticeWindow
                          ? 'The next billing date falls inside the notice period, so access runs to the end of the notice period instead. Nothing more is charged.'
                          : 'The client keeps using the already-paid-for period. The next renewal is not charged, and the subscription ends on this date.'}
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              {selectedAction === 'charge_and_credit' && subscription.nextBillingDate ? (
                <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
                  <p className="text-xs font-semibold text-foreground">
                    Credit and Cancel — details
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Cancellation date</Label>
                      <div className="flex h-9 items-center rounded-md border bg-muted/40 px-3 text-sm">
                        {formatDate(noticeEndDate)}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Today + the required {NOTICE_PERIOD_DAYS}-day notice period.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cancel-renew-cancel-date">Access until</Label>
                      <DatePicker
                        id="cancel-renew-cancel-date"
                        min={minFinalizeDate}
                        value={customFinalizeDate}
                        aria-invalid={isCreditAndCancelDateInvalid}
                        onChange={setCustomFinalizeDate}
                      />
                      {isCreditAndCancelDateInvalid ? (
                        <p className="text-xs font-medium text-destructive">
                          {withinNoticeWindow
                            ? `Must be after ${minFinalizeDate ? formatDate(minFinalizeDate) : 'the required notice period'}.`
                            : `Must be after the next billing date (${formatDate(subscription.nextBillingDate)}).`}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          {withinNoticeWindow
                            ? `Defaults to ${NOTICE_PERIOD_DAYS} days from today.`
                            : `Defaults to ${CHARGE_AND_CREDIT_DAYS} days after the renewal bills.`}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label>Refund treatment</Label>
                      <div className="flex h-9 items-center rounded-md border bg-muted/40 px-3 text-sm">
                        No refund — credited as access
                      </div>
                      <p className="text-xs text-muted-foreground">
                        The next renewal is billed in full; the client is credited with
                        access through the Access until date above instead of a refund.
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setReasonExpanded((v) => !v)}
                  className="flex items-center gap-1 text-xs font-medium text-foreground hover:text-primary"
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
                  <div id="cancel-reason-notes-fields" className="space-y-3 pt-1">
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
            </section>
          ) : null}

          {showRichLayout && subscription ? <Separator /> : null}

          {showRichLayout && subscription ? (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground">Cancellation logic</p>
              <LifecycleRuleList
                rows={[
                  { label: 'Every cancellation', value: `Finalizes after a ${NOTICE_PERIOD_DAYS}-day notice period` },
                  { label: 'Approve cancellation', value: 'No upcoming renewal' },
                  { label: 'Credit and Cancel', value: 'Renew once, access until selected date' },
                ]}
              />
            </div>
          ) : null}

          <DialogFooter className="sm:justify-between">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={selectedAction === 'defer' ? 'destructive' : 'default'}
              onClick={handleConfirm}
              disabled={isLoading || isCreditAndCancelDateInvalid}
            >
              {isLoading ? 'Working…' : 'Confirm'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
