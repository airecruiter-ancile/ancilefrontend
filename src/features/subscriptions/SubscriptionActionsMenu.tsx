import { PauseCircle, PlayCircle, SquarePen, XCircle } from 'lucide-react';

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
  const canCancel = !isTerminal;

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
              onClick={() => onEditRequested(subscription)}
            >
              <SquarePen className="h-4 w-4" />
              <span className="sr-only">Edit subscription</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Edit subscription</TooltipContent>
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
                onClick={() => onPauseRequested(subscription)}
              >
                <PauseCircle className="h-4 w-4" />
                <span className="sr-only">Pause subscription</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Pause subscription</TooltipContent>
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
                onClick={handleResume}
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
                onClick={() => onCancelRequested(subscription)}
              >
                <XCircle className="h-4 w-4" />
                <span className="sr-only">Cancel subscription</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Cancel subscription</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : null}
    </div>
  );
}
