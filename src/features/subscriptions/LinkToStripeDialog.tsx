import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import { useAppDispatch } from "@/app/hooks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  type StripeLinkCandidate,
  useGetStripeLinkCandidatesQuery,
  useLinkSubscriptionToStripeMutation,
  useUnlinkSubscriptionFromStripeMutation,
} from "@/features/subscriptions/api";
import { toastPushed } from "@/features/ui/toastSlice";
import { parseApiError } from "@/lib/api/apiError";
import { formatCurrencyExact, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Subscription } from "@/types/domain";

const STATUS_BADGE: Record<
  string,
  { label: string; variant: "success" | "warning" | "secondary" }
> = {
  active: { label: "Active", variant: "success" },
  trialing: { label: "Trial", variant: "success" },
  past_due: { label: "Past due", variant: "warning" },
  unpaid: { label: "Unpaid", variant: "warning" },
  paused: { label: "Paused", variant: "warning" },
  canceled: { label: "Canceled", variant: "secondary" },
  incomplete_expired: { label: "Expired", variant: "secondary" },
};

interface LinkToStripeDialogProps {
  subscription: Subscription | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * "Link to Stripe" for a subscription migrated from ATS: every Stripe
 * subscription (live or ended) under the client's emails, to pick the one it
 * really is — needed when branches share one contact email, so the automatic
 * link couldn't tell them apart. One another BM subscription already has can
 * be moved here (confirmed); a current link can be undone.
 */
export function LinkToStripeDialog({
  subscription,
  open,
  onOpenChange,
}: LinkToStripeDialogProps) {
  const dispatch = useAppDispatch();
  const { data, isFetching, isError, refetch } =
    useGetStripeLinkCandidatesQuery(subscription?.id ?? "", {
      skip: !open || !subscription,
    });
  const [link, linkState] = useLinkSubscriptionToStripeMutation();
  const [unlink, unlinkState] = useUnlinkSubscriptionFromStripeMutation();
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmMove, setConfirmMove] = useState(false);

  useEffect(() => {
    if (open) {
      setSelected(null);
      setConfirmMove(false);
    }
  }, [open, subscription?.id]);

  const candidates = data?.candidates ?? [];
  const chosen =
    candidates.find((c) => c.stripeSubscriptionId === selected) ?? null;
  const busy = linkState.isLoading || unlinkState.isLoading;
  const canLink =
    chosen !== null && !chosen.current && (!chosen.linkedTo || confirmMove);

  const handleLink = async () => {
    if (!subscription || !chosen) return;
    try {
      await link({
        id: subscription.id,
        stripeSubscriptionId: chosen.stripeSubscriptionId,
        ...(chosen.linkedTo && { move: true }),
      }).unwrap();
      dispatch(
        toastPushed({
          variant: "success",
          message: `${subscription.clientName} linked to Stripe subscription ${chosen.stripeSubscriptionId}.`,
        }),
      );
      onOpenChange(false);
    } catch (err) {
      dispatch(
        toastPushed({
          variant: "destructive",
          message: parseApiError(err, "Could not link the subscription.")
            .message,
        }),
      );
    }
  };

  const handleUnlink = async () => {
    if (!subscription) return;
    try {
      await unlink({ id: subscription.id }).unwrap();
      dispatch(
        toastPushed({
          variant: "success",
          message: `${subscription.clientName} unlinked from Stripe.`,
        }),
      );
      onOpenChange(false);
    } catch (err) {
      dispatch(
        toastPushed({
          variant: "destructive",
          message: parseApiError(err, "Could not unlink the subscription.")
            .message,
        }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Link to Stripe</DialogTitle>
          <DialogDescription>
            {subscription?.clientName} · {subscription?.planName}. Pick the
            Stripe subscription this one really is — its status, amount and
            billing then come from Stripe.
          </DialogDescription>
        </DialogHeader>

        {data && data.emails.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            Looked up in Stripe: {data.emails.join(", ")}
          </p>
        ) : null}

        <div
          className="max-h-[50vh] space-y-2 overflow-y-auto"
          role="radiogroup"
          aria-label="Stripe subscriptions"
        >
          {isFetching ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Looking
              up Stripe…
            </p>
          ) : isError ? (
            <div className="flex items-center justify-between text-sm text-destructive">
              Could not read Stripe.
              <Button
                size="sm"
                variant="outline"
                onClick={() => void refetch()}
              >
                Retry
              </Button>
            </div>
          ) : data && data.emails.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              This client has no email on file to look up in Stripe.
            </p>
          ) : candidates.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No Stripe subscription found for this client&apos;s email.
            </p>
          ) : (
            candidates.map((c) => (
              <CandidateRow
                key={c.stripeSubscriptionId}
                candidate={c}
                selected={selected === c.stripeSubscriptionId}
                onSelect={() => {
                  setSelected(c.stripeSubscriptionId);
                  setConfirmMove(false);
                }}
              />
            ))
          )}
        </div>

        {chosen?.linkedTo ? (
          <label className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={confirmMove}
              onChange={(e) => setConfirmMove(e.target.checked)}
            />
            Move it from {chosen.linkedTo.clientName} to this client —{" "}
            {chosen.linkedTo.clientName}
            &apos;s subscription will no longer be linked to Stripe.
          </label>
        ) : null}

        <DialogFooter className="gap-2 sm:justify-between">
          {subscription?.stripeSubscriptionId ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void handleUnlink()}
            >
              Unlink from Stripe
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void handleLink()}
              disabled={!canLink || busy}
            >
              {linkState.isLoading ? "Linking…" : "Link"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CandidateRow({
  candidate: c,
  selected,
  onSelect,
}: {
  candidate: StripeLinkCandidate;
  selected: boolean;
  onSelect: () => void;
}) {
  const badge = STATUS_BADGE[c.status] ?? {
    label: c.status,
    variant: "secondary" as const,
  };
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={`${badge.label} ${c.stripeSubscriptionId}`}
      disabled={c.current}
      onClick={onSelect}
      className={cn(
        "w-full rounded-md border p-3 text-left text-sm transition-colors",
        selected ? "border-primary bg-primary/5" : "hover:bg-accent",
        c.current && "cursor-default opacity-80",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs">{c.stripeSubscriptionId}</span>
        <div className="flex items-center gap-1">
          {c.current ? <Badge variant="secondary">Current link</Badge> : null}
          <Badge variant={badge.variant}>{badge.label}</Badge>
        </div>
      </div>
      <div className="mt-1 text-xs text-muted-foreground">
        {formatCurrencyExact(c.amount)}
        {c.interval ? ` / ${c.interval}` : ""} · started{" "}
        {formatDate(c.startDate)}
        {c.canceledAt ? ` · canceled ${formatDate(c.canceledAt)}` : ""}
        {c.currentPeriodEnd && !c.canceledAt
          ? ` · renews ${formatDate(c.currentPeriodEnd)}`
          : ""}
      </div>
      {c.linkedTo ? (
        <div className="mt-1 text-xs text-amber-700">
          Linked to {c.linkedTo.clientName}
        </div>
      ) : null}
      {c.customerLinkedTo && !c.linkedTo ? (
        <div className="mt-1 text-xs text-muted-foreground">
          Stripe customer shared with {c.customerLinkedTo} — links by
          subscription only.
        </div>
      ) : null}
    </button>
  );
}
