import { Info } from 'lucide-react';
import { useState } from 'react';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/**
 * A question's help text behind an ⓘ button next to its label. Clicking
 * toggles a small popup; Escape or a click elsewhere closes it. The text also
 * stays in the page, visually hidden, under `describedById` — the id the
 * control's `aria-describedby` points at — so screen readers read it with the
 * field whether or not the popup is open.
 */
export function FieldHelp({
  text,
  label,
  describedById,
}: {
  text: string;
  label: string;
  describedById: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <span id={describedById} className="sr-only">
        {text}
      </span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`${open ? 'Hide' : 'Show'} help for ${label}`}
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <Info className="h-3.5 w-3.5" aria-hidden />
          </button>
        </PopoverTrigger>
        {/* Portalled with fixed positioning: never clipped by the form card. */}
        <PopoverContent
          role="tooltip"
          side="bottom"
          align="center"
          sideOffset={4}
          collisionPadding={8}
          className="w-auto max-w-[min(16rem,calc(100vw-16px))] whitespace-pre-line px-3 py-2 text-xs"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          {text}
        </PopoverContent>
      </Popover>
    </>
  );
}
