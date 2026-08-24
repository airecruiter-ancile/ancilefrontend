import { MoreHorizontal, PauseCircle, PlayCircle, XCircle } from 'lucide-react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { selectSession } from '@/features/auth/authSlice';
import { useResumeSubscriptionMutation } from '@/features/subscriptions/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { Subscription } from '@/types/domain';

interface SubscriptionActionsMenuProps {
  subscription: Subscription;
  onPauseRequested: (s: Subscription) => void;
  onCancelRequested: (s: Subscription) => void;
}

/**
 * Row-level actions for a subscription. Pause and cancel open the confirmation
 * dialogs (raised via props so the parent owns the dialog state); resume
 * fires directly because BRD-002 does not require a reason to resume.
 */
export function SubscriptionActionsMenu({
  subscription,
  onPauseRequested,
  onCancelRequested,
}: SubscriptionActionsMenuProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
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
      await resumeSubscription({
        id: subscription.id,
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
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

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Actions for ${subscription.clientName} ${subscription.planName}`}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>Lifecycle</DropdownMenuLabel>
        {canPause ? (
          <DropdownMenuItem onSelect={() => onPauseRequested(subscription)}>
            <PauseCircle className="h-4 w-4 text-amber-600" />
            Pause subscription
          </DropdownMenuItem>
        ) : null}
        {canResume ? (
          <DropdownMenuItem onSelect={handleResume} disabled={resuming}>
            <PlayCircle className="h-4 w-4 text-emerald-600" />
            {resuming ? 'Resuming…' : 'Resume subscription'}
          </DropdownMenuItem>
        ) : null}
        {canCancel ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => onCancelRequested(subscription)}
              className="text-destructive focus:text-destructive"
            >
              <XCircle className="h-4 w-4" />
              Cancel subscription
            </DropdownMenuItem>
          </>
        ) : null}
        {isTerminal ? (
          <div className="px-2 py-1.5 text-xs text-muted-foreground">
            No actions available for a {subscription.status} subscription.
          </div>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
