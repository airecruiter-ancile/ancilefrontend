import type { OnboardingDraft, WizardStepKey } from './types';

// Refresh-resilience only, for the local-state steps (Company/Package/
// Billing) — nothing here is a substitute for the real "Save Draft"/resume
// mechanism (a backend record + emailed `?resume=` link). Once a real
// customerId exists, this is cleared and stops writing: from that point on
// the backend is the actual source of truth, and restoring a local snapshot
// alongside it would risk re-triggering create-customer against a request
// that already exists.
//
// Split into its own module (2026-09-08) so logout call sites (UserMenu.tsx,
// baseApi.ts's 401 handler) can clear this key without importing the whole
// lazy-loaded OnboardingWizardPage bundle — a stale draft otherwise survives
// a full logout/login cycle in the same tab, since sessionStorage isn't tied
// to the app's auth session at all.
const WIZARD_DRAFT_STORAGE_KEY = 'ancile:onboarding-wizard-draft:v1';

export interface StoredWizardDraft {
  currentStep: WizardStepKey;
  draft: OnboardingDraft;
  completedSteps: WizardStepKey[];
}

// Restorable for every step except Forms (2026-09-07: Payment's Card/ACH
// tabs no longer create a real record early, so Payment itself is now safe
// to restore locally too) — a customerId only appears mid-flow via the
// Payment-Link/Manual-Invoice carve-out, and writeStoredWizardDraft clears
// this the moment that happens, so a stored snapshot never actually reaches
// 'productForm' with a real record already backing it. This guard is a
// second, explicit line of defense against relying on that.
export const RESTORABLE_STEPS: ReadonlySet<WizardStepKey> = new Set(['company', 'package', 'billing', 'payment']);

export function readStoredWizardDraft(): StoredWizardDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(WIZARD_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredWizardDraft;
    if (!RESTORABLE_STEPS.has(parsed.currentStep)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeStoredWizardDraft(value: StoredWizardDraft): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(WIZARD_DRAFT_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Private-browsing/quota-exceeded — refresh-resilience is a nice-to-have,
    // never worth crashing the wizard over.
  }
}

export function clearStoredWizardDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(WIZARD_DRAFT_STORAGE_KEY);
  } catch {
    // see writeStoredWizardDraft
  }
}
