import { useEffect, useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Badge } from '@/components/ui/badge';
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
import { Textarea } from '@/components/ui/textarea';
import { selectSession } from '@/features/auth/authSlice';
import {
  useApproveRegistrationMutation,
  useRejectRegistrationMutation,
} from '@/features/registrations/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency, formatDate } from '@/lib/format';
import type { RegistrationRequest } from '@/types/domain';

interface ReviewRegistrationDialogProps {
  request: RegistrationRequest | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ReviewRegistrationDialog({
  request,
  open,
  onOpenChange,
}: ReviewRegistrationDialogProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const [approveReg, { isLoading: isApproving }] =
    useApproveRegistrationMutation();
  const [rejectReg, { isLoading: isRejecting }] =
    useRejectRegistrationMutation();
  const [rejectionReason, setRejectionReason] = useState('');

  useEffect(() => {
    if (!open) setRejectionReason('');
  }, [open]);

  if (!request) return null;

  const handleApprove = async () => {
    try {
      await approveReg({
        id: request.id,
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${request.companyName} approved — client activation queued.`,
        }),
      );
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not approve registration.',
        }),
      );
    }
  };

  const handleReject = async () => {
    if (rejectionReason.trim().length < 4) {
      dispatch(
        toastPushed({
          variant: 'warning',
          message: 'Provide a rejection reason for the audit trail.',
        }),
      );
      return;
    }
    try {
      await rejectReg({
        id: request.id,
        reason: rejectionReason.trim(),
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${request.companyName} registration rejected.`,
        }),
      );
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not reject registration.',
        }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Review registration — {request.companyName}</DialogTitle>
          <DialogDescription>
            Submitted {formatDate(request.submittedAt, 'dd MMM · HH:mm')} · Ref{' '}
            {request.id}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <h4 className="mb-2 text-sm font-semibold">Company details</h4>
            <dl className="space-y-1.5 text-sm">
              <Row label="Company">{request.companyName}</Row>
              <Row label="Contact">{request.contactName}</Row>
              <Row label="Email">
                <a
                  href={`mailto:${request.contactEmail}`}
                  className="text-primary hover:underline"
                >
                  {request.contactEmail}
                </a>
              </Row>
              {request.contactPhone ? (
                <Row label="Phone">{request.contactPhone}</Row>
              ) : null}
              {request.address ? (
                <Row label="Address">{request.address}</Row>
              ) : null}
            </dl>
          </div>

          <div>
            <h4 className="mb-2 text-sm font-semibold">Subscription & payment</h4>
            <dl className="space-y-1.5 text-sm">
              <Row label="Product">{request.productSelected}</Row>
              {request.planName ? (
                <Row label="Plan">{request.planName}</Row>
              ) : null}
              <Row label="Cycle">{request.billingCycle}</Row>
              <Row label="Amount">
                {formatCurrency(request.amount)}/{request.billingCycle === 'annual' ? 'yr' : 'mo'}
              </Row>
              <Row label="Payment">
                <Badge
                  variant={
                    request.paymentStatus === 'paid'
                      ? 'success'
                      : request.paymentStatus === 'failed'
                        ? 'destructive'
                        : 'warning'
                  }
                >
                  {request.paymentStatus === 'paid'
                    ? `Paid ${formatCurrency(request.amount)}`
                    : request.paymentStatus}
                </Badge>
              </Row>
            </dl>
          </div>
        </div>

        <div>
          <h4 className="mb-2 text-sm font-semibold">Onboarding form responses</h4>
          <div className="rounded-md border">
            <dl className="divide-y">
              {request.formResponses.map((f) => (
                <div
                  key={f.label}
                  className="grid grid-cols-3 gap-3 px-3 py-2 text-sm"
                >
                  <dt className="text-muted-foreground">{f.label}</dt>
                  <dd className="col-span-2 font-medium">{f.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {request.status === 'pending' ? (
          <div className="space-y-1.5">
            <Label htmlFor="reject-reason">Rejection reason (required to reject)</Label>
            <Textarea
              id="reject-reason"
              rows={2}
              placeholder="Explain why this registration cannot be approved"
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
            />
          </div>
        ) : (
          <div className="rounded-md border bg-muted/40 p-3 text-xs">
            <div className="font-medium">
              Already {request.status}
              {request.reviewedBy ? ` by ${request.reviewedBy}` : ''}
            </div>
            {request.rejectionReason ? (
              <div className="mt-1 text-muted-foreground">
                Reason: {request.rejectionReason}
              </div>
            ) : null}
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isApproving || isRejecting}
          >
            Close
          </Button>
          {request.status === 'pending' ? (
            <>
              <Button
                variant="destructive"
                onClick={handleReject}
                disabled={isApproving || isRejecting}
              >
                {isRejecting ? 'Rejecting…' : 'Reject'}
              </Button>
              <Button onClick={handleApprove} disabled={isApproving || isRejecting}>
                {isApproving ? 'Approving…' : 'Approve & activate'}
              </Button>
            </>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="col-span-2 font-medium">{children}</dd>
    </div>
  );
}
