import { useEffect, type RefObject } from 'react';

/**
 * Resets a scrollable region's scroll position to the top whenever the
 * viewport resizes (phone rotation, a browser window resize, or DevTools'
 * responsive-mode device dropdown switching presets without a reload) —
 * without this, a scroll offset established at one viewport size persists
 * after resizing to a taller one, showing a nonsensical mid-scroll state
 * (e.g. a field's own label sliced off at the very top of the region) even
 * though the content no longer needs to be scrolled that far, or at all.
 * Used by every step that splits into a fixed header/footer with a
 * `overflow-y-auto` middle (PackageStep.tsx, BillingStep.tsx, and their
 * externalRegistration counterparts).
 */
export function useResetScrollOnResize(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const handleResize = () => {
      if (ref.current) ref.current.scrollTop = 0;
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [ref]);
}
