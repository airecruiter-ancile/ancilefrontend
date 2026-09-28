import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';

/**
 * A step's intro sentence: on phones (below `sm`) clamped to two lines with a
 * "…Details" link sitting at the end of the second line that expands it (and
 * a "Less" link at the end of the expanded text), so a long description
 * doesn't push the form down; from `sm` up it always shows in full and the
 * links never render. "…Details" only appears when the text is actually cut
 * off (a short sentence that already fits shows no link).
 *
 * The link covers the tail of line two with a card-coloured gradient (the
 * step content always sits on `bg-card`), the usual "read more" treatment.
 */
export function CollapsibleDescription({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [isClamped, setIsClamped] = useState(false);
  const textRef = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;
    if (!open) setIsClamped(el.scrollHeight > el.clientHeight + 1);
  }, [open, children]);

  useEffect(() => {
    const el = textRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!open) setIsClamped(el.scrollHeight > el.clientHeight + 1);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [open]);

  return (
    <div className="relative mt-1">
      <p
        ref={textRef}
        className={cn(
          'text-xs leading-snug text-muted-foreground sm:text-sm sm:leading-normal',
          !open && 'line-clamp-2 sm:line-clamp-none',
        )}
      >
        {children}
        {open ? (
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-expanded
            className="ml-1 font-semibold text-primary sm:hidden"
          >
            Less
          </button>
        ) : null}
      </p>
      {!open && isClamped ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          className="absolute bottom-0 right-0 bg-gradient-to-l from-card from-75% to-transparent pl-6 text-xs font-semibold leading-snug text-primary sm:hidden"
        >
          …Details
        </button>
      ) : null}
    </div>
  );
}
