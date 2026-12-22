import {
  Ban,
  CalendarClock,
  EllipsisVertical,
  Pause,
  Play,
  TrendingDown,
  RotateCcw,
  TicketPercent,
  TrendingUp,
} from 'lucide-react';

import { useAppDispatch } from '@/app/hooks';
import { EmptyValue } from '@/components/EmptyValue';
import { SUBSCRIPTION_STATUS_LABEL } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Can } from '@/features/auth/Can';
import {
  useRevertScheduledDowngradeMutation,
  useUndoCancelSubscriptionMutation,
} from '@/features/subscriptions/api';
import type { ChangePlanIntent } from '@/features/subscriptions/ChangePlanDialog';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { formatDate } from '@/lib/format';
import type { Subscription } from '@/types/domain';

interface SubscriptionActionsMenuProps {
  subscription: Subscription;
  onEditRequested: (s: Subscription) => void;
  onPauseRequested: (s: Subscription) => void;
  onResumeRequested: (s: Subscription) => void;
  onCancelRequested: (s: Subscription) => void;
  onChangePlanRequested: (s: Subscription, intent: ChangePlanIntent) => void;
  /** "Link to Stripe" for a subscription migrated from ATS — even a
   * cancelled one (its Stripe history can still be linked). */
  onLinkToStripeRequested?: (s: Subscription) => void;
  /** "Next billing coupon" — a one-time coupon on the next billing only. */
  onCouponRequested?: (s: Subscription) => void;
  /** Reviewing a client's request (from the Dashboard): only that request's
   * action is offered — today 'cancel', for a client's cancellation request. */
  onlyAction?: 'cancel';
}

/**
 * Row-level actions for a subscription — a single ellipsis trigger opening
 * a dropdown menu of whichever actions apply to this row's current status
 * (Change Billing Date, Upgrade Package, Downgrade Package, Pause, Resume,
 * Cancel), same consolidated pattern as ClientDetailPage's own Subscriptions
 * tab. Upgrade and Downgrade are two separate menu items (not one combined
 * "Upgrade / Downgrade" action) — each opens the same ChangePlanDialog with
 * a different `intent`, which pre-filters the plan list and adjusts the
 * dialog's copy; the backend still independently decides which one actually
 * happened from the real prices at submit time.
 * Pending-cancellation / pending-plan-change are status INFO, not actions,
 * replacing the action they respectively block (Cancel / Upgrade-Downgrade).
 * Pending-plan-change still surfaces as its own icon+tooltip next to the
 * ellipsis; pending-cancellation surfaces as a disabled info row inside the
 * dropdown itself instead, so the Actions column stays visually uniform
 * (single ellipsis trigger, no standalone icon) across every row status.
 */
export function SubscriptionActionsMenu({
  subscription,
  onEditRequested,
  onPauseRequested,
  onResumeRequested,
  onCancelRequested,
  onChangePlanRequested,
  onLinkToStripeRequested,
  onCouponRequested,
  onlyAction,
}: SubscriptionActionsMenuProps) {
  const dispatch = useAppDispatch();
  const [revertScheduledDowngrade, { isLoading: revertingDowngrade }] =
    useRevertScheduledDowngradeMutation();
  const [undoCancel, { isLoading: undoingCancel }] = useUndoCancelSubscriptionMutation();
  const isTerminal =
    subscription.status === 'cancelled' || subscription.status === 'expired';
  // 2026-10-12 — while a downgrade is scheduled, the ONLY action offered is
  // "Cancel Scheduled Downgrade" itself: the backend now rejects Change
  // Billing Date (would desync the Stripe Schedule's phase-1 end_date from
  // the real billing date), Pause, and Cancel Subscription outright while
  // pendingPlanChangePlanId is set (see subscription.service.ts's own guards
  // on changeNextBillingDate/pause/cancel) — Upgrade/Downgrade were already
  // hidden entirely for this state. Matching that here rather than letting
  // staff hit a 400 on an action that visually looked available.
  const hasPendingPlanChange = !!subscription.pendingPlanChange;
  // A pause already pending (BRD pause/resume revision — deferred to period
  // end, see pendingPause) blocks scheduling a second one — same guard
  // shape as pendingCancellation below.
  const canPause =
    subscription.status === 'active' && !subscription.pendingPause && !hasPendingPlanChange;
  // A coupon comes off the next Stripe charge — only a live, Stripe-billed
  // subscription that isn't ending has one.
  const canAddCoupon =
    (subscription.status === 'active' || subscription.status === 'payment_failed') &&
    !!subscription.stripeSubscriptionId &&
    !subscription.pendingCancellation;
  const canResume =
    subscription.status === 'paused' || subscription.status === 'suspended';
  // Distinct from Change Billing Date — Upgrade/Downgrade mutates the
  // subscription's actual Plan/price, so it only makes sense from the same
  // ACTIVE + no-pending-cancellation state the backend itself requires
  // (resolveUpdatePlanTarget). Main-only
  // (subscription-plan-upgrade-downgrade.spec.md) — hidden entirely for an
  // Add-on. Also hidden once a downgrade is already scheduled (only one
  // pending plan change at a time) — the TrendingDown indicator takes its
  // place.
  //
  // Shown (not hidden) for every other Main-package row, even when the
  // backend would reject it right now (status !== active, or a
  // cancellation pending) — staff reported not being able to tell why the
  // action was simply missing for a PENDING row. Visually disabled (matching
  // Pause/Change Billing Date's own treatment of the same pending-cancellation
  // state, see `disabled={!!changePlanBlockedReason}` below) whenever blocked,
  // with the toast on click as a defensive fallback rather than the primary
  // "explain why" mechanism.
  // 2026-10-27 — also hidden while a pause is already scheduled
  // (pendingPause): Upgrade/Downgrade mutate the live Plan/price, which
  // makes no sense to offer on a subscription that's about to stop billing
  // at period end — same "only one pending lifecycle change at a time"
  // reasoning hasPendingPlanChange already enforces elsewhere in this file.
  const showChangePlan =
    subscription.isMainPackage === true &&
    !subscription.pendingPlanChange &&
    !subscription.pendingPause &&
    subscription.status !== 'paused';
  // 2026-12-17 — the plan is changed in Stripe, so a subscription with no
  // Stripe subscription can't be (UAT: "This client has no Stripe customer on
  // file." on a migrated one); said up front, with what to do.
  const notOnStripeReason = subscription.stripeSubscriptionId
    ? null
    : subscription.source === 'ATS_MIGRATION'
      ? 'Link to Stripe first to upgrade or downgrade.'
      : "Not billed in Stripe — the plan can't be changed here.";
  const changePlanBlockedReason =
    subscription.status !== 'active'
      ? `Only available once the subscription is active (currently ${SUBSCRIPTION_STATUS_LABEL[subscription.status]}).`
      : subscription.pendingCancellation
        ? 'A cancellation is already scheduled for this subscription.'
        : notOnStripeReason;
  // A subscription already mid-way through the 10-day-notice deferred
  // cancellation flow (subscription-cancellation-notice-period.spec.md)
  // can't be re-cancelled — the backend itself rejects it — so Cancel is
  // replaced by the pending-cancellation indicator instead of just
  // disappearing, so it's clear why it isn't offered here. Hidden
  // (not just disabled) once actually 'paused' (Resume Subscription is the
  // only action offered on a paused row — see the render below) or while a
  // pause is already scheduled (pendingPause) — cancel() itself rejects the
  // latter on the backend (subscription.service.ts's own pauseRequestedAt
  // guard, same reasoning as its pendingPlanChangePlanId guard just above
  // it there).
  const showCancel =
    !isTerminal &&
    subscription.status !== 'paused' &&
    !subscription.pendingCancellation &&
    !subscription.pendingPause &&
    !hasPendingPlanChange;
  // 'pending' still SHOWS Cancel (same "don't just disappear the action,
  // staff should be able to tell it exists but isn't available yet"
  // reasoning showChangePlan's own comment gives) but DISABLED — nothing's
  // been charged yet to cancel a real commitment on.
  const canCancel = showCancel && subscription.status !== 'pending';
  const showPendingPlanChangeIndicator =
    subscription.isMainPackage === true && !!subscription.pendingPlanChange;
  const showPendingCancellationIndicator = !showCancel && !!subscription.pendingCancellation;
  // BRD pause/resume revision — pause is deferred to period end, so an
  // ACTIVE subscription can be "pending pause" while still showing Active
  // everywhere else. Surfaced the same disabled-info-row way the
  // cancellation indicator above is, so staff can see one is scheduled
  // without it looking like the row is simply missing the action.
  const showPendingPauseIndicator =
    subscription.status === 'active' && !!subscription.pendingPause;

  // BRD §7.2 — cancel an already-scheduled downgrade before its effective
  // date; current plan/price continue unchanged (backend releases the
  // Stripe Schedule and clears pendingPlanChange*).
  const handleRevertDowngrade = async () => {
    try {
      await revertScheduledDowngrade({ id: subscription.id }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${subscription.clientName} · scheduled downgrade cancelled. Current plan continues.`,
        }),
      );
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not cancel the scheduled downgrade. Please try again.',
        }),
      );
    }
  };

  // Before the cancel date, a scheduled cancellation can be withdrawn —
  // the subscription carries on as if it was never cancelled.
  const canUndoCancel =
    showPendingCancellationIndicator &&
    !!subscription.pendingCancellation &&
    new Date(subscription.pendingCancellation.finalizeAt).getTime() > Date.now();

  const handleUndoCancel = async () => {
    try {
      await undoCancel({ id: subscription.id }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${subscription.clientName} · cancellation withdrawn. The subscription carries on.`,
        }),
      );
    } catch (err) {
      const error = parseApiError(err, 'Could not withdraw the cancellation. Please try again.');
      dispatch(toastPushed({ variant: 'destructive', message: error.message }));
    }
  };

  const canLinkToStripe =
    subscription.source === 'ATS_MIGRATION' && onLinkToStripeRequested !== undefined;
  const linkToStripeItem = canLinkToStripe ? (
    <Can permission="billing:edit">
      <DropdownMenuItem onClick={() => onLinkToStripeRequested(subscription)}>
        {subscription.stripeSubscriptionId ? 'Stripe link…' : 'Link to Stripe…'}
      </DropdownMenuItem>
    </Can>
  ) : null;

  if (isTerminal) {
    // A migrated, cancelled subscription can still be linked to its Stripe history.
    return canLinkToStripe ? (
      <Can permission="billing:edit" fallback={<EmptyValue />}>
      <div className="flex items-center justify-end gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Subscription actions">
              <EllipsisVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">{linkToStripeItem}</DropdownMenuContent>
        </DropdownMenu>
      </div>
      </Can>
    ) : (
      <EmptyValue />
    );
  }

  if (onlyAction === 'cancel') {
    // Why Cancel can't be offered right now, when it can't.
    const cancelBlockedReason = hasPendingPlanChange
      ? 'Cancel the scheduled downgrade first (from the full actions menu).'
      : subscription.pendingPause
        ? 'A pause is scheduled — it has to be withdrawn first.'
        : subscription.status === 'paused'
          ? 'The subscription is paused — resume it first.'
          : subscription.status === 'pending'
            ? 'Nothing has been charged yet.'
            : null;
    return (
      <div className="flex items-center justify-end gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              aria-label="Subscription actions"
            >
              <EllipsisVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              Client asked to cancel
            </DropdownMenuLabel>
            {canCancel ? (
              <Can permission="subscriptions:cancel">
                <DropdownMenuItem
                  className="text-red-600 focus:bg-red-50 focus:text-red-700"
                  onClick={() => onCancelRequested(subscription)}
                >
                  <Ban className="h-4 w-4" />
                  Cancel Subscription
                </DropdownMenuItem>
              </Can>
            ) : (
              <DropdownMenuItem disabled className="text-xs text-muted-foreground">
                {cancelBlockedReason ?? "Cancel isn't available right now."}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-end gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            aria-label="Subscription actions"
          >
            <EllipsisVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {linkToStripeItem}
          {/* 2026-10-27 — hidden entirely once a pause is scheduled or the
              subscription is already paused (nothing left to bill until it
              resumes, same reasoning showChangePlan's own doc comment
              gives); disabled (not hidden) for 'pending' — the row exists
              and has a real next-billing-date to move, just nothing
              charged on it yet, same treatment pendingCancellation already
              gets below. */}
          {!hasPendingPlanChange && !subscription.pendingPause && subscription.status !== 'paused' && (
            <Can permission="subscriptions:change-billing-date">
              <DropdownMenuItem
                disabled={!!subscription.pendingCancellation || subscription.status === 'pending'}
                onClick={() => onEditRequested(subscription)}
              >
                <CalendarClock className="h-4 w-4" />
                Change Billing Date
              </DropdownMenuItem>
            </Can>
          )}
          {canAddCoupon && onCouponRequested && (
            <Can permission="billing:edit">
              <DropdownMenuItem onClick={() => onCouponRequested(subscription)}>
                <TicketPercent className="h-4 w-4" />
                Next Billing Coupon
              </DropdownMenuItem>
            </Can>
          )}
          {showChangePlan && (
            <>
              <Can permission="subscriptions:upgrade">
                <DropdownMenuItem
                  disabled={!!changePlanBlockedReason}
                  onClick={() => {
                    if (changePlanBlockedReason) {
                      dispatch(toastPushed({ variant: 'info', message: changePlanBlockedReason }));
                      return;
                    }
                    onChangePlanRequested(subscription, 'upgrade');
                  }}
                >
                  <TrendingUp className="h-4 w-4" />
                  Upgrade Package
                </DropdownMenuItem>
              </Can>
              <Can permission="subscriptions:downgrade">
                <DropdownMenuItem
                  disabled={!!changePlanBlockedReason}
                  onClick={() => {
                    if (changePlanBlockedReason) {
                      dispatch(toastPushed({ variant: 'info', message: changePlanBlockedReason }));
                      return;
                    }
                    onChangePlanRequested(subscription, 'downgrade');
                  }}
                >
                  <TrendingDown className="h-4 w-4" />
                  Downgrade Package
                </DropdownMenuItem>
              </Can>
              {subscription.status === 'active' &&
                !subscription.pendingCancellation &&
                notOnStripeReason && (
                  <Can
                    permission="subscriptions:upgrade"
                    fallback={
                      <Can permission="subscriptions:downgrade">
                        <DropdownMenuItem disabled className="text-xs text-muted-foreground">
                          {notOnStripeReason}
                        </DropdownMenuItem>
                      </Can>
                    }
                  >
                    <DropdownMenuItem disabled className="text-xs text-muted-foreground">
                      {notOnStripeReason}
                    </DropdownMenuItem>
                  </Can>
                )}
            </>
          )}
          {canPause && (
            <Can permission="subscriptions:pause">
              <DropdownMenuItem
                disabled={!!subscription.pendingCancellation}
                onClick={() => onPauseRequested(subscription)}
              >
                <Pause className="h-4 w-4" />
                Pause Subscription
              </DropdownMenuItem>
            </Can>
          )}
          {canResume && (
            <Can permission="subscriptions:resume">
              <DropdownMenuItem onClick={() => onResumeRequested(subscription)}>
                <Play className="h-4 w-4" />
                Resume Subscription
              </DropdownMenuItem>
            </Can>
          )}
          {showCancel && (
            <Can permission="subscriptions:cancel">
              <DropdownMenuItem
                disabled={!canCancel}
                className="text-red-600 focus:bg-red-50 focus:text-red-700"
                onClick={() => onCancelRequested(subscription)}
              >
                <Ban className="h-4 w-4" />
                Cancel Subscription
              </DropdownMenuItem>
            </Can>
          )}
          {showPendingCancellationIndicator && subscription.pendingCancellation && (
            <DropdownMenuItem disabled className="text-muted-foreground">
              Scheduled for cancellation — finalizes {formatDate(subscription.pendingCancellation.finalizeAt)}
            </DropdownMenuItem>
          )}
          {canUndoCancel && (
            <Can permission="subscriptions:cancel">
              <DropdownMenuItem disabled={undoingCancel} onClick={() => void handleUndoCancel()}>
                <RotateCcw className="h-4 w-4" />
                {undoingCancel ? 'Withdrawing…' : "Don't Cancel Subscription"}
              </DropdownMenuItem>
            </Can>
          )}
          {showPendingPauseIndicator && subscription.pendingPause && (
            <DropdownMenuItem disabled className="text-muted-foreground">
              Scheduled for pause — pauses {formatDate(subscription.pendingPause.finalizeAt)}
            </DropdownMenuItem>
          )}
          {showPendingPlanChangeIndicator && subscription.pendingPlanChange && (
            <Can permission="subscriptions:downgrade">
              <DropdownMenuItem disabled={revertingDowngrade} onClick={handleRevertDowngrade}>
                <TrendingUp className="h-4 w-4" />
                {revertingDowngrade ? 'Cancelling…' : 'Cancel Scheduled Downgrade'}
              </DropdownMenuItem>
            </Can>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {showPendingPlanChangeIndicator && subscription.pendingPlanChange ? (
        <TooltipProvider delayDuration={300}>
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex h-8 w-8 items-center justify-center text-blue-600">
                <TrendingDown className="h-4 w-4" />
                <span className="sr-only">Downgrade scheduled</span>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              Downgrade to {subscription.pendingPlanChange.planName} scheduled — effective{' '}
              {formatDate(subscription.pendingPlanChange.effectiveAt)}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : null}
    </div>
  );
}
