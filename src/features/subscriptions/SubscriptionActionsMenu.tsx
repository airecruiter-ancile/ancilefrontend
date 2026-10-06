import {
  Ban,
  CalendarClock,
  EllipsisVertical,
  Pause,
  Play,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

import { useAppDispatch } from '@/app/hooks';
import { EmptyValue } from '@/components/EmptyValue';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Can } from '@/features/auth/Can';
import { useResumeSubscriptionMutation } from '@/features/subscriptions/api';
import type { ChangePlanIntent } from '@/features/subscriptions/ChangePlanDialog';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDate } from '@/lib/format';
import type { Subscription } from '@/types/domain';

interface SubscriptionActionsMenuProps {
  subscription: Subscription;
  onEditRequested: (s: Subscription) => void;
  onPauseRequested: (s: Subscription) => void;
  onCancelRequested: (s: Subscription) => void;
  onChangePlanRequested: (s: Subscription, intent: ChangePlanIntent) => void;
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
  onCancelRequested,
  onChangePlanRequested,
}: SubscriptionActionsMenuProps) {
  const dispatch = useAppDispatch();
  const [resumeSubscription, { isLoading: resuming }] = useResumeSubscriptionMutation();

  const isTerminal =
    subscription.status === 'cancelled' || subscription.status === 'expired';
  const canPause = subscription.status === 'active';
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
  const showChangePlan = subscription.isMainPackage === true && !subscription.pendingPlanChange;
  const changePlanBlockedReason =
    subscription.status !== 'active'
      ? `Only available once the subscription is active (currently ${subscription.status}).`
      : subscription.pendingCancellation
        ? 'A cancellation is already scheduled for this subscription.'
        : null;
  // A subscription already mid-way through the 10-day-notice deferred
  // cancellation flow (subscription-cancellation-notice-period.spec.md)
  // can't be re-cancelled — the backend itself rejects it — so Cancel is
  // replaced by the pending-cancellation indicator instead of just
  // disappearing, so it's clear why it isn't offered here.
  const canCancel = !isTerminal && !subscription.pendingCancellation;
  const showPendingPlanChangeIndicator =
    subscription.isMainPackage === true && !!subscription.pendingPlanChange;
  const showPendingCancellationIndicator = !canCancel && !!subscription.pendingCancellation;

  const handleResume = async () => {
    try {
      await resumeSubscription({ id: subscription.id }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${subscription.clientName} · ${subscription.planName} resumed. Services re-enabled.`,
        }),
      );
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not resume the subscription. Please try again.',
        }),
      );
    }
  };

  if (isTerminal) {
    return <EmptyValue />;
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
          <Can permission="subscriptions:change-billing-date">
            <DropdownMenuItem
              disabled={!!subscription.pendingCancellation}
              onClick={() => onEditRequested(subscription)}
            >
              <CalendarClock className="mr-2 h-4 w-4" />
              Change Billing Date
            </DropdownMenuItem>
          </Can>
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
                  <TrendingUp className="mr-2 h-4 w-4" />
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
                  <TrendingDown className="mr-2 h-4 w-4" />
                  Downgrade Package
                </DropdownMenuItem>
              </Can>
            </>
          )}
          {canPause && (
            <Can permission="subscriptions:pause">
              <DropdownMenuItem
                disabled={!!subscription.pendingCancellation}
                onClick={() => onPauseRequested(subscription)}
              >
                <Pause className="mr-2 h-4 w-4" />
                Pause Subscription
              </DropdownMenuItem>
            </Can>
          )}
          {canResume && (
            <Can permission="subscriptions:resume">
              <DropdownMenuItem disabled={resuming} onClick={handleResume}>
                <Play className="mr-2 h-4 w-4" />
                {resuming ? 'Resuming…' : 'Resume Subscription'}
              </DropdownMenuItem>
            </Can>
          )}
          {canCancel && (
            <Can permission="subscriptions:cancel">
              <DropdownMenuItem
                className="text-red-600 focus:bg-red-50 focus:text-red-700"
                onClick={() => onCancelRequested(subscription)}
              >
                <Ban className="mr-2 h-4 w-4" />
                Cancel Subscription
              </DropdownMenuItem>
            </Can>
          )}
          {showPendingCancellationIndicator && subscription.pendingCancellation && (
            <DropdownMenuItem disabled className="text-muted-foreground">
              Scheduled for cancellation — finalizes {formatDate(subscription.pendingCancellation.finalizeAt)}
            </DropdownMenuItem>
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
