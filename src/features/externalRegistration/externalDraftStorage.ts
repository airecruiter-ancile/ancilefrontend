import type { ExternalDraft, ExternalStepKey } from './types';

// Pre-payment autosave (2026-09-21) — nothing here has a backend row behind
// it until the Payment step's card charge actually succeeds (see
// ExternalRegistrationPage.tsx's 2026-09-15 deferred-until-payment redesign),
// so a crash/tab-close/lost-connection before that point has nothing server-
// side to resume from. `localStorage`, not `sessionStorage`: a prospective
// client "crossing the browser" — closing the tab, restarting the browser —
// should still find their answers, not just a same-tab refresh.
// v2 (2026-09-29): `PackageSelection` changed from a single package to
// `{selections: PackageSelectionEntry[]}` (0-1 Main + N Add-ons) — bumped so
// a v1 draft saved under the old single-package shape is never read back
// into the new code (it would crash on `.selections.flatMap(...)` calls
// expecting the new shape) rather than silently misinterpreted.
const EXTERNAL_DRAFT_STORAGE_KEY = 'ancile:external-registration-draft:v2';

// A snapshot older than this is more likely to be confusing than helpful
// (stale pricing, a promotion that's since ended) — treated as if it
// weren't there.
const STALE_AFTER_MS = 48 * 60 * 60 * 1000;

export interface StoredExternalDraft {
  draft: ExternalDraft;
  currentStep: ExternalStepKey;
  savedAt: string;
}

export function writeExternalDraft(draft: ExternalDraft, currentStep: ExternalStepKey): void {
  if (typeof window === 'undefined') return;
  try {
    const record: StoredExternalDraft = { draft, currentStep, savedAt: new Date().toISOString() };
    window.localStorage.setItem(EXTERNAL_DRAFT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Private-browsing/quota-exceeded edge case — autosave is best-effort,
    // never worth crashing registration over.
  }
}

export function readExternalDraft(): StoredExternalDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(EXTERNAL_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredExternalDraft;
    if (!parsed.savedAt || Date.now() - new Date(parsed.savedAt).getTime() > STALE_AFTER_MS) {
      window.localStorage.removeItem(EXTERNAL_DRAFT_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearExternalDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(EXTERNAL_DRAFT_STORAGE_KEY);
  } catch {
    // Private-browsing/quota-exceeded edge case — clearing is best-effort,
    // never worth crashing registration over.
  }
}
