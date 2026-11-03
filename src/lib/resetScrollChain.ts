/**
 * Scrolls `el` and every ancestor box back to the top, plus the window.
 *
 * Resetting only the intended scroll container isn't enough: `scrollIntoView`
 * (and focus) also scroll ancestors that have `overflow: hidden` — they have
 * no scrollbar, so nothing ever scrolls them back, and the content stays
 * shifted up ("the next page opens in the middle").
 */
export function resetScrollChain(...elements: (HTMLElement | null | undefined)[]): void {
  for (const start of elements) {
    let el: HTMLElement | null = start ?? null;
    while (el) {
      if (el.scrollTop !== 0) {
        el.scrollTop = 0;
      }
      el = el.parentElement;
    }
  }
  if (typeof window !== 'undefined' && window.scrollY !== 0) {
    window.scrollTo({ top: 0 });
  }
}
