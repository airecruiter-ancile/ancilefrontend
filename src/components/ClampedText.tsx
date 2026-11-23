import { Info } from 'lucide-react';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/** Longer than this, the cell shows two lines and the rest behind the ⓘ icon. */
const LONG_TEXT = 90;

/**
 * A log table's long text cell (summary, error message): at most two lines,
 * so every row keeps the same height and its columns line up, with the full
 * text on hovering (or focusing) the ⓘ icon — the way the Subscriptions list
 * shows a price breakdown.
 */
export function ClampedText({
  text,
  label,
  className = 'text-[13px]',
}: {
  text: string;
  /** What the ⓘ reveals, for screen readers ("summary", "error"). */
  label: string;
  className?: string;
}) {
  const long = text.length > LONG_TEXT;
  return (
    <div className="flex items-start gap-1">
      <div className={`line-clamp-2 min-w-0 break-words ${className}`}>{text}</div>
      {long ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={`Show the full ${label}`}
              className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:text-foreground"
            >
              <Info className="h-3.5 w-3.5" aria-hidden />
            </button>
          </TooltipTrigger>
          <TooltipContent side="left" className="max-w-md whitespace-pre-wrap break-words text-left text-xs">
            {text}
          </TooltipContent>
        </Tooltip>
      ) : null}
    </div>
  );
}
