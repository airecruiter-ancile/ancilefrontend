import { useState } from 'react';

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useResolveSubscriptionConflictMutation } from '@/features/onboarding/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';

interface ResolveSubscriptionConflictDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerId: string;
  customerName: string;
  conflictReason: string | null;
}

/**
 * Staff-facing resolution for a Main-package conflict deferred by
 * external-admin onboarding (OnboardingService.activateExternalOnboarding)
 * — the mapped client already had an active Main package, so Subscription
 * creation was deferred rather than erroring. Staff picks whether the
 * deferred package stays Main (re-runs the same one-active-Main-package
 * guard server-side — still fails if the real conflict isn't cleared
 * elsewhere; no auto-resolution here) or is reclassified as an Add-on (no
 * exclusivity constraint, always succeeds).
 */
export function ResolveSubscriptionConflictDialog({
  open,
  onOpenChange,
  customerId,
  customerName,
  conflictReason,
}: ResolveSubscriptionConflictDialogProps) {
  const dispatch = useAppDispatch();
  const [choice, setChoice] = useState<'main' | 'addon'>('addon');
  const [resolveConflict, { isLoading }] = useResolveSubscriptionConflictMutation();

  const handleConfirm = async () => {
    try {
      await resolveConflict({ customerId, isMain: choice === 'main' }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${customerName}'s subscription created${choice === 'main' ? ' as Main package.' : ' as an Add-on package.'}`,
        }),
      );
      onOpenChange(false);
    } catch (err) {
      const parsed = parseApiError(
        err,
        'Could not resolve the conflict. If you picked Main, the other active Main package may need to be resolved first.',
      );
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Resolve subscription conflict</DialogTitle>
          <DialogDescription>
            {conflictReason ??
              'This client already has an active Main package. Choose how to proceed.'}
          </DialogDescription>
        </DialogHeader>

        <Select value={choice} onValueChange={(v) => setChoice(v as 'main' | 'addon')}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="addon">Reclassify as Add-on package</SelectItem>
            <SelectItem value="main">
              Keep as Main package (requires resolving the existing one first)
            </SelectItem>
          </SelectContent>
        </Select>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>
            Cancel
          </Button>
          <Button onClick={handleConfirm} disabled={isLoading}>
            {isLoading ? 'Resolving…' : 'Confirm'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
