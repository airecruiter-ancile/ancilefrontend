import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyValue } from '@/components/EmptyValue';
import { useResumeSubscriptionMutation } from '@/features/subscriptions/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency } from '@/lib/format';
import type { Subscription } from '@/types/domain';

interface ResumeSubscriptionDialogProps {
  subscription: Subscription | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Resuming now charges the client's saved card immediately for one full
 * billing cycle (BRD pause/resume revision) — this confirm step exists so
 * that charge isn't triggered by a bare dropdown click with no chance to
 * back out, matching every other money-moving action in this app (Pause's
 * old refund, Cancel's charge-and-credit, Change Plan's upgrade).
 */
export function ResumeSubscriptionDialog({
  subscription,
  open,
  onOpenChange,
}: ResumeSubscriptionDialogProps) {
  const dispatch = useAppDispatch();
  const [resumeSubscription, { isLoading }] = useResumeSubscriptionMutation();

  const onConfirm = async () => {
    if (!subscription) return;
    try {
      await resumeSubscription({ id: subscription.id }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${subscription.clientName} · ${subscription.planName} resumed. Services re-enabled.`,
        }),
      );
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not resume the subscription — the card may have been declined. Please try again.',
        }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Resume subscription</DialogTitle>
          <DialogDescription>
            This immediately charges the client&apos;s saved card for one full
            billing cycle, then resumes billing on Stripe.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
          <div className="font-medium">
            {subscription?.clientName ?? <EmptyValue />} · {subscription?.planName ?? <EmptyValue />}
          </div>
          <div className="text-muted-foreground">
            {subscription
              ? `Charge: ${formatCurrency(subscription.amount)} / ${subscription.billingCycle}`
              : ''}
          </div>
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
          <Button type="button" onClick={onConfirm} disabled={isLoading}>
            {isLoading ? 'Charging…' : 'Charge & Resume'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
