// A previous revision of the onboarding wizard silently persisted
// typed-but-unsaved answers to sessionStorage and restored them on every
// mount, including a plain refresh — removed 2026-09-08 per explicit user
// request ("when page refresh remove these details from session"): a
// refresh must always land on a genuinely blank wizard. The on-screen
// banner ("Nothing is saved until Save Draft is clicked or Forms is
// submitted") already promised this; the local shim was quietly breaking
// that promise. Only the storage key and a clear function remain, so:
//   - OnboardingWizardPage.tsx can purge any leftover value on mount (a
//     browser tab still holding an old write from before this change).
//   - Logout call sites (UserMenu.tsx, baseApi.ts's 401 handler) can purge
//     it too, so a stale value never resurfaces for a different user.
const WIZARD_DRAFT_STORAGE_KEY = 'ancile:onboarding-wizard-draft:v1';

export function clearStoredWizardDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(WIZARD_DRAFT_STORAGE_KEY);
  } catch {
    // Private-browsing/quota-exceeded edge case — clearing is best-effort,
    // never worth crashing the wizard over.
  }
}
