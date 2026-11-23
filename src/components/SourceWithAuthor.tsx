import { Info } from 'lucide-react';
import type { ReactNode } from 'react';

import { SourceBadge } from '@/components/SourceBadge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { changeSourceLabel } from '@/lib/changeSource';

/**
 * A log row's Source cell: the source badge, and — when someone is known —
 * an ⓘ icon showing who it was (the author) on hover or focus, the same way
 * the Subscriptions list shows a price breakdown or a last change.
 */
export function SourceWithAuthor({
  source,
  author,
  badge,
}: {
  source: string | null;
  author: string | null;
  /** Shown in place of the plain source badge (e.g. a queue message's direction). */
  badge?: ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1">
      {badge ?? <SourceBadge source={source} />}
      {author ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={`Show who made this: ${author}`}
              className="inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:text-foreground"
            >
              <Info className="h-3.5 w-3.5" aria-hidden />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-xs space-y-1 text-left text-xs">
            <div className="flex justify-between gap-6">
              <span className="opacity-80">Source</span>
              <span className="text-right">{changeSourceLabel(source) ?? '—'}</span>
            </div>
            <div className="flex justify-between gap-6">
              <span className="opacity-80">Author</span>
              <span className="break-all text-right">{author}</span>
            </div>
          </TooltipContent>
        </Tooltip>
      ) : null}
    </span>
  );
}
