import type { OnboardingDraft, WizardStepKey } from './types';

// A previous revision of the onboarding wizard silently persisted
// typed-but-unsaved answers to sessionStorage and restored them on every
// mount, including a plain refresh — removed 2026-09-08 per explicit user
// request ("when page refresh remove these details from session"). That
// decision has since been reversed (2026-09-21, explicit user request):
// staff lose real work to a crash/tab-close/lost-connection, and the on-
// screen banner has been updated to reflect that progress is now recovered
// automatically rather than promising nothing is saved.
//
// This is a new implementation, not a restore of the deleted one — a new
// key (`:v2`, not the old `:v1`) so a stale write from before either change
// is never misread as the new shape, and it only ever mirrors *committed*
// step data (`draft`/`currentStep`/`completedSteps` — the same state
// `handleSaveDraft` already persists explicitly), not each step's own
// live, not-yet-submitted keystrokes.
const WIZARD_DRAFT_STORAGE_KEY_V1 = 'ancile:onboarding-wizard-draft:v1';
const WIZARD_DRAFT_STORAGE_KEY = 'ancile:onboarding-wizard-draft:v2';

// A snapshot older than this is more likely to be confusing than helpful
// (a stale client roster, a plan that's since changed) — treated as if it
// weren't there, same cap used for the external registration flow's own
// pre-payment autosave.
const STALE_AFTER_MS = 48 * 60 * 60 * 1000;

export interface StoredWizardDraft {
  draft: OnboardingDraft;
  currentStep: WizardStepKey;
  completedSteps: WizardStepKey[];
  savedAt: string;
}

export function writeStoredWizardDraft(value: Omit<StoredWizardDraft, 'savedAt'>): void {
  if (typeof window === 'undefined') return;
  try {
    const record: StoredWizardDraft = { ...value, savedAt: new Date().toISOString() };
    window.sessionStorage.setItem(WIZARD_DRAFT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Private-browsing/quota-exceeded edge case — autosave is best-effort,
    // never worth crashing the wizard over.
  }
}

export function readStoredWizardDraft(): StoredWizardDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(WIZARD_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredWizardDraft;
    if (!parsed.savedAt || Date.now() - new Date(parsed.savedAt).getTime() > STALE_AFTER_MS) {
      window.sessionStorage.removeItem(WIZARD_DRAFT_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearStoredWizardDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(WIZARD_DRAFT_STORAGE_KEY);
    window.sessionStorage.removeItem(WIZARD_DRAFT_STORAGE_KEY_V1);
  } catch {
    // Private-browsing/quota-exceeded edge case — clearing is best-effort,
    // never worth crashing the wizard over.
  }
}
