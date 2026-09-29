import { PauseCircle, PlayCircle, RotateCwFadingClock, SquarePen, XCircle } from 'lucide-react';
import type { MouseEvent } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useResumeSubscriptionMutation } from '@/features/subscriptions/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDate } from '@/lib/format';
import type { Subscription } from '@/types/domain';

interface SubscriptionActionsMenuProps {
  subscription: Subscription;
  onEditRequested: (s: Subscription) => void;
  onPauseRequested: (s: Subscription) => void;
  onCancelRequested: (s: Subscription) => void;
}

/**
 * Row-level actions for a subscription — visible icon buttons with tooltips,
 * matching the Client Users page's established convention (BRD-009) rather
 * than a hidden dropdown menu. Edit opens `ChangeNextBillingDateDialog` (the
 * same details-modal ClientDetailPage's own "Change Billing Date" button
 * already uses — reused here rather than building a second one). Pause and
 * cancel open the confirmation dialogs (raised via props so the parent owns
 * the dialog state); resume fires directly because BRD-002 does not require
 * a reason to resume.
 */
export function SubscriptionActionsMenu({
  subscription,
  onEditRequested,
  onPauseRequested,
  onCancelRequested,
}: SubscriptionActionsMenuProps) {
  const dispatch = useAppDispatch();
  const [resumeSubscription, { isLoading: resuming }] =
    useResumeSubscriptionMutation();

  const isTerminal =
    subscription.status === 'cancelled' || subscription.status === 'expired';
  const canPause = subscription.status === 'active';
  const canResume =
    subscription.status === 'paused' || subscription.status === 'suspended';
  // A subscription already mid-way through the 10-day-notice deferred
  // cancellation flow (subscription-cancellation-notice-period.spec.md)
  // can't be re-cancelled — the backend itself rejects it — so the icon is
  // replaced by a muted note instead of just disappearing, so it's clear
  // why Cancel isn't offered here.
  const canCancel = !isTerminal && !subscription.pendingCancellation;

  // Radix Tooltip keeps a trigger's tooltip open as long as it holds focus,
  // and a mouse click leaves a <button> focused in Chromium — without this,
  // clicking Edit/Pause/Cancel opens its dialog while the row's tooltip
  // (bg-primary, z-[300] — intentionally above Dialog's z-[200] so a Select
  // rendered *inside* a dialog still shows above it) stays open floating
  // over the dialog, since the tooltip's trigger is now a hovered/focused
  // row element the dialog visually covers but doesn't blur.
  const handleActionClick = (e: MouseEvent<HTMLButtonElement>, action: () => void) => {
    e.currentTarget.blur();
    action();
  };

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
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  return (
    <div className="flex items-center justify-end gap-1">
      <TooltipProvider delayDuration={300}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8 text-black hover:bg-accent hover:text-black"
              disabled={!!subscription.pendingCancellation}
              onClick={(e) => handleActionClick(e, () => onEditRequested(subscription))}
            >
              <SquarePen className="h-4 w-4" />
              <span className="sr-only">Edit subscription</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {subscription.pendingCancellation ? 'Pending cancellation — editing is disabled' : 'Edit subscription'}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
      {canPause ? (
        <TooltipProvider delayDuration={300}>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-amber-600 hover:bg-amber-50 hover:text-amber-700"
                disabled={!!subscription.pendingCancellation}
                onClick={(e) => handleActionClick(e, () => onPauseRequested(subscription))}
              >
                <PauseCircle className="h-4 w-4" />
                <span className="sr-only">Pause subscription</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {subscription.pendingCancellation ? 'Pending cancellation — pausing is disabled' : 'Pause subscription'}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : null}
      {canResume ? (
        <TooltipProvider delayDuration={300}>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-green-600 hover:bg-green-50 hover:text-green-700"
                disabled={resuming}
                onClick={(e) => handleActionClick(e, handleResume)}
              >
                <PlayCircle className="h-4 w-4" />
                <span className="sr-only">Resume subscription</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>{resuming ? 'Resuming…' : 'Resume subscription'}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : null}
      {canCancel ? (
        <TooltipProvider delayDuration={300}>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                onClick={(e) => handleActionClick(e, () => onCancelRequested(subscription))}
              >
                <XCircle className="h-4 w-4" />
                <span className="sr-only">Cancel subscription</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Cancel subscription</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : subscription.pendingCancellation ? (
        <TooltipProvider delayDuration={300}>
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex h-8 w-8 items-center justify-center text-black">
                <RotateCwFadingClock className="h-4 w-4" />
                <span className="sr-only">Pending cancellation</span>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              Pending cancellation — finalizes {formatDate(subscription.pendingCancellation.finalizeAt)}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : null}
    </div>
  );
}
