import { Info } from 'lucide-react';

import { SourceBadge } from '@/components/SourceBadge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { changeSourceLabel, subscriptionEventLabel } from '@/lib/changeSource';
import { formatDate } from '@/lib/format';
import type { Subscription } from '@/types/domain';

/**
 * The Subscriptions list's Source cell — where the subscription was created,
 * with its latest change (what, from where, by whom, when) on hovering (or
 * focusing) the ⓘ icon next to it, the same way the Amount cell shows its
 * price breakdown.
 */
export function SubscriptionSource({ subscription }: { subscription: Subscription }) {
  const last = subscription.lastChange;
  const row = (label: string, value: string) => (
    <div className="flex justify-between gap-6">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );

  return (
    <span className="inline-flex items-center justify-center gap-1">
      <SourceBadge source={subscription.source} />
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="Show where this subscription was created and last changed"
            className="inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:text-foreground"
          >
            <Info className="h-3.5 w-3.5" aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent side="left" className="w-72 space-y-1 text-xs">
          <p className="mb-1 font-semibold">Created</p>
          {row('Source', changeSourceLabel(subscription.source) ?? '—')}
          <p className="mb-1 mt-2 font-semibold">Last change</p>
          {last ? (
            <>
              {row('Change', subscriptionEventLabel(last.event))}
              {row('Source', changeSourceLabel(last.source) ?? '—')}
              {row('Author', last.author ?? '—')}
              {row('When', last.at ? `${formatDate(last.at)} ${formatDate(last.at, 'hh:mm a')}` : '—')}
            </>
          ) : (
            <p className="text-muted-foreground">No change since it was created.</p>
          )}
        </TooltipContent>
      </Tooltip>
    </span>
  );
}
