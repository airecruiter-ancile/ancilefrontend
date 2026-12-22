import { useEffect } from 'react';

/** The CSS highlight name — styled by `::highlight(search-match)` in index.css. */
export const SEARCH_HIGHLIGHT = 'search-match';

/** Text that is never marked: form controls and non-visible content. */
const SKIP_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'SCRIPT', 'STYLE', 'NOSCRIPT']);

/** A search box: `type="search"`, or a field labelled / placeholdered "Search…". */
export function isSearchInput(el: EventTarget | null): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement)) return false;
  if (el.type === 'search') return true;
  const hint = `${el.placeholder} ${el.getAttribute('aria-label') ?? ''}`.trim().toLowerCase();
  return hint.startsWith('search');
}

/**
 * Every place `query` occurs (case-insensitively) in the text under `roots`,
 * as DOM Ranges — matches inside form controls are skipped.
 */
export function findMatchRanges(roots: Iterable<Node>, query: string): Range[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return [];
  const ranges: Range[] = [];
  for (const root of roots) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => {
        for (let el = node.parentElement; el && el !== root.parentElement; el = el.parentElement) {
          if (SKIP_TAGS.has(el.tagName) || el.hasAttribute('data-no-highlight')) {
            return NodeFilter.FILTER_REJECT;
          }
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = (node.textContent ?? '').toLowerCase();
      for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + needle.length)) {
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + needle.length);
        ranges.push(range);
      }
    }
  }
  return ranges;
}

/**
 * Where a search box's results are: inside a dialog or dropdown, that
 * dialog / dropdown's lists (or all of it); on a page, its tables and lists.
 */
export function resultRootsFor(input: HTMLElement): Element[] {
  const popup = input.closest('[role="dialog"], [data-radix-popper-content-wrapper]');
  const scope = popup ?? input.closest('main') ?? document.body;
  const lists = [...scope.querySelectorAll('tbody, [role="listbox"], [role="list"]')];
  return lists.length > 0 ? lists : popup ? [popup] : [];
}

/**
 * App-wide: as someone types in any search box, the text matching it in that
 * box's results is marked yellow (CSS Custom Highlight API — nothing in the
 * DOM changes). Follows the results as they load and the search changes;
 * cleared when the box is emptied. Mounted once, at the app root.
 */
export function useSearchHighlight(): void {
  useEffect(() => {
    const registry = typeof CSS !== 'undefined' ? CSS.highlights : undefined;
    if (!registry || typeof Highlight === 'undefined') return;

    let active: HTMLInputElement | null = null;
    let frame = 0;

    const apply = () => {
      frame = 0;
      const query = active?.isConnected ? active.value : '';
      if (!active || query.trim() === '') {
        registry.delete(SEARCH_HIGHLIGHT);
        return;
      }
      registry.set(SEARCH_HIGHLIGHT, new Highlight(...findMatchRanges(resultRootsFor(active), query)));
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(apply);
    };

    const onInput = (event: Event) => {
      if (!isSearchInput(event.target)) return;
      active = event.target;
      schedule();
    };
    // Results arrive after the typing (debounced / fetched), and a Reset can
    // empty the box without an input event — re-mark on every DOM change
    // while a search is on.
    const observer = new MutationObserver(() => {
      if (active) schedule();
    });

    document.addEventListener('input', onInput, true);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      document.removeEventListener('input', onInput, true);
      observer.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
      registry.delete(SEARCH_HIGHLIGHT);
    };
  }, []);
}
