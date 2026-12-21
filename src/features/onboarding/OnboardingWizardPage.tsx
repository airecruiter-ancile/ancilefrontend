import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { AppAlert } from '@/components/AppAlert';
import { PageHeader } from '@/components/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useGetClientByIdQuery } from '@/features/clients/api';
import { useGetFormTemplatesByProductsQuery } from '@/features/formBuilder/api';
import { FormThankYouScreen } from '@/features/formBuilder/FormThankYouScreen';
import { useGetProductsQuery } from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';
import { useResetScrollOnResize } from '@/lib/useResetScrollOnResize';
import { cn } from '@/lib/utils';
import { generateId } from '@/lib/uuid';

import {
  useActivateOnboardingCustomerMutation,
  useCommitOnboardingMutation,
  useCreateOnboardingCustomerMutation,
  useCreateOnboardingForExistingClientMutation,
  useGetOnboardingDraftQuery,
  useRecordOnboardingPaymentMutation,
  useChargeExistingMethodMutation,
  useSendPaymentLinkMutation,
  useSendResumeEmailForDraftMutation,
  useSubmitOnboardingFormsMutation,
  useSubmitOnboardingPlanMutation,
  useUpsertOnboardingDraftMutation,
  type CommitOnboardingArgs,
  type CommitOnboardingSubscriptionArgs,
} from './api';
import { WizardStepper } from './WizardStepper';
import { BillingStep } from './steps/BillingStep';
import { CompanyStep } from './steps/CompanyStep';
import { PackageStep } from './steps/PackageStep';
import { PaymentStep } from './steps/PaymentStep';
import { ProductFormStep } from './steps/ProductFormStep';
import { SuccessStep } from './steps/SuccessStep';
import type {
  BillingSection,
  CompanySection,
  OnboardingDraft,
  PackageSection,
  PaymentSubmitValues,
  WizardStepKey,
} from './types';
import { companyKeyOf, dropStalePackage, withPackage } from './packageForCompany';
import { WIZARD_STEPS } from './types';
import { clearStoredWizardDraft, readStoredWizardDraft, writeStoredWizardDraft } from './wizardDraftStorage';

const STEP_ORDER: WizardStepKey[] = WIZARD_STEPS.map((s) => s.key);

/** 2026-09-21 — locked once payment is genuinely recorded (`completedSteps`
 * includes 'payment', not just `customerId` being set — see PaymentStep's
 * own `paymentCompleted` prop doc comment for why those aren't the same
 * thing anymore). Company/Package/Billing feed directly into what gets
 * charged/subscribed — editing them after a real payment has already been
 * recorded would leave that charge/subscription out of sync with no
 * amendment flow to reconcile it, so they're locked instead. Payment itself
 * stays revisitable WHILE the admin is still on it or hasn't yet moved past
 * it (to review the card on file — see PaymentRecordedSummary/
 * ExistingMethodPanel's reuse for that); once Forms is reached it locks too
 * (see the `currentStep === 'productForm'` check in `goToStep` below), and
 * Forms itself is always freely editable either way — neither affects
 * billing. */
const PRE_PAYMENT_STEPS: WizardStepKey[] = ['company', 'package', 'billing'];

interface ActivationResult {
  clientId: string;
  clientName: string;
  usersInvited: number;
}

/** True only for an actual browser reload (F5/Ctrl+R/the refresh button) —
 * not a fresh navigation here via a link/button click, which reports type
 * 'navigate'. Falls back to false (no silent recovery) if the Navigation
 * Timing API isn't available. */
function isPageReload(): boolean {
  if (typeof window === 'undefined' || !window.performance?.getEntriesByType) return false;
  const [nav] = window.performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  return nav?.type === 'reload';
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  if (err && typeof err === 'object' && 'data' in err) {
    const data = (err as { data: unknown }).data;
    if (data && typeof data === 'object' && 'message' in data) {
      return String((data as { message: unknown }).message);
    }
  }
  return fallback;
}

/** `PackageSelectionEntry.planType` → the backend's billing-cycle enum. */
function billingCycleFromPlanType(planType: 'weekly' | 'monthly' | 'annual'): 'WEEKLY' | 'MONTHLY' | 'ANNUAL' {
  return planType === 'annual' ? 'ANNUAL' : planType === 'weekly' ? 'WEEKLY' : 'MONTHLY';
}

const PLAN_TYPE_LABEL: Record<'weekly' | 'monthly' | 'annual', string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  annual: 'Annual',
};

/** Billing step's read-only cycle display — each selected package keeps its
 * own independent billing cycle (2026-09-28), so this is a single label
 * only when every selection actually shares one; otherwise it lists each
 * distinct cycle present, rather than showing one (potentially wrong) value. */
function packageCycleSummary(pkg: PackageSection | undefined): string | undefined {
  if (!pkg || pkg.selections.length === 0) return undefined;
  const distinct = [...new Set(pkg.selections.map((s) => s.planType))];
  if (distinct.length === 1) return PLAN_TYPE_LABEL[distinct[0]!];
  return `Mixed (${distinct.map((c) => PLAN_TYPE_LABEL[c]).join(', ')})`;
}

/**
 * One entry per selected package (0-1 Main + N Add-ons, 2026-09-28) —
 * shared by every call site that used to submit a single `{planId,
 * billingCycle, billingEmail, planNotes}` (commitOnboarding, updatePlan).
 * `billingEmail`/`planNotes` come from the one shared Billing step, so every
 * entry carries the same value — `billingNotes` (Manual Invoice's terms/PO,
 * formatted by the caller) is likewise shared across every package.
 */
function buildSubscriptionArgs(
  pkg: PackageSection,
  billing: BillingSection,
  extra?: { billingNotes?: string },
): CommitOnboardingSubscriptionArgs[] {
  return pkg.selections.map((s) => ({
    planId: s.planId,
    billingCycle: billingCycleFromPlanType(s.planType),
    billingEmail: billing.billingEmail,
    ...(billing.notes !== undefined && { planNotes: billing.notes }),
    ...(extra?.billingNotes !== undefined && { billingNotes: extra.billingNotes }),
    isMain: s.isMain,
  }));
}

/**
 * Assembles the Step 5 "commit everything" payload for the deferred Card/ACH
 * default path (2026-09-07) — everything Company/Package/Billing/Payment
 * would otherwise have written across several separate calls. Returns
 * `null` if any prior step's data is missing (previous steps incomplete) or
 * the captured payment method isn't actually card/ach (the carve-out never
 * reaches this — it has its own real customerId by Forms time).
 */
function buildCommitPayload(
  draft: OnboardingDraft,
  formResponses: { productId: string; responses: Record<string, unknown> }[],
  draftId: string | null,
): CommitOnboardingArgs | null {
  const { company, package: pkg, billing, payment } = draft;
  if (!company || !pkg || !billing || !payment || pkg.selections.length === 0) return null;
  if (payment.method !== 'card' && payment.method !== 'ach') return null;

  let paymentArgs: CommitOnboardingArgs['payment'];
  if (payment.method === 'card') {
    // paymentMethodId genuinely absent (2026-10-14) for a $0 cycle-1 charge —
    // stripeCustomerId is still required (the guest Stripe Customer always
    // exists regardless of price).
    if (!payment.stripeCustomerId) return null;
    paymentArgs = {
      method: 'card',
      stripeCustomerId: payment.stripeCustomerId,
      paymentMethodId: payment.paymentMethodId,
      stripeInvoiceId: payment.stripeInvoiceId,
    };
  } else {
    if (!payment.accountHolderName || !payment.routingNumber || !payment.accountNumber || !payment.accountType) return null;
    paymentArgs = {
      method: 'ach',
      accountHolderName: payment.accountHolderName,
      routingNumber: payment.routingNumber,
      accountNumber: payment.accountNumber,
      accountType: payment.accountType,
    };
  }

  return {
    company: {
      // Internal onboarding no longer offers a "New Company" mode
      // (2026-10-29) — companyMode is always 'existing' here, so companyId
      // is always what gets sent (the backend DTO's own `newCompanyName`
      // branch stays reachable for external registration, just never from
      // this call site anymore).
      companyId: company.companyId,
      ...(company.clientName !== undefined && { clientName: company.clientName }),
      ...(company.clientEmail !== undefined && { clientEmail: company.clientEmail }),
      primaryContactName: company.contactName,
      primaryEmail: company.contactEmail,
      ...(company.contactPhone !== undefined && { phone: company.contactPhone }),
    },
    subscriptions: buildSubscriptionArgs(pkg, billing),
    payment: paymentArgs,
    formResponses,
    ...(draftId !== null && { draftId }),
  };
}

export default function OnboardingWizardPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const [createCustomer, { isLoading: isCreatingCustomer }] = useCreateOnboardingCustomerMutation();
  const [createCustomerForExistingClient, { isLoading: isCreatingForExistingClient }] =
    useCreateOnboardingForExistingClientMutation();
  const [submitPlan, { isLoading: isSubmittingPlan }] = useSubmitOnboardingPlanMutation();
  const [recordPayment] = useRecordOnboardingPaymentMutation();
  const [chargeExistingMethod] = useChargeExistingMethodMutation();
  const [sendPaymentLink] = useSendPaymentLinkMutation();
  const [submitForms] = useSubmitOnboardingFormsMutation();
  const [activateCustomer] = useActivateOnboardingCustomerMutation();
  const [commitOnboarding] = useCommitOnboardingMutation();
  const [upsertDraft] = useUpsertOnboardingDraftMutation();
  const [sendResumeEmailForDraft] = useSendResumeEmailForDraftMutation();

  const [currentStep, setCurrentStep] = useState<WizardStepKey>('company');
  const [draft, setDraft] = useState<OnboardingDraft>({});
  // Set only by the Payment-Link/Manual-Invoice carve-out (a real record
  // created immediately at Payment time) or by resuming a real
  // OnboardingRequest via `?resume=`. Card/ACH — the default path — never
  // sets this until the whole wizard commits at Forms; see `result` below.
  const [customerId, setCustomerId] = useState<string | null>(null);
  // The existing client `customerId`'s request was opened for — so Company's
  // Next for that same client reuses it instead of opening another.
  const requestClientIdRef = useRef<string | null>(null);
  // The `onboarding_drafts` row id, once Save Draft has been clicked at
  // least once for the Card/ACH default path — distinct from `customerId`,
  // which this never becomes (a draft is a blob, never promoted into a real
  // Client/OnboardingRequest in place; commitOnboarding creates a genuinely
  // new record and the draft is just deleted afterward).
  const [draftId, setDraftId] = useState<string | null>(null);
  const [completedSteps, setCompletedSteps] = useState<WizardStepKey[]>([]);

  // Packages (and Billing) belong to the company / client they were picked
  // for: switching company or client on step 1 drops them, so the Package
  // step starts empty instead of showing the previous company's Main /
  // Add-on picks (2026-12-20, UAT). See packageForCompany.ts.
  const companyKey = companyKeyOf(draft.company);
  useEffect(() => {
    const { draft: next, cleared } = dropStalePackage(draft);
    if (next === draft) return;
    setDraft(next);
    if (cleared) {
      setCompletedSteps((prev) => prev.filter((s) => s !== 'package' && s !== 'billing'));
    }
    // Only a company / client change can make the packages stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyKey]);
  const [result, setResult] = useState<ActivationResult | null>(null);

  // Independently subscribes to the same, already-cached query ProductFormStep
  // uses internally (RTK Query dedupes by args — no extra fetch) so this page
  // can show a self-dismissing "thank you" overlay right after a successful
  // Forms submit, without threading it through ProductFormStep's onSubmit
  // prop or touching its own transition logic at all. The first selected
  // product with a template governs it, matching ProductFormStep's own
  // "first wins" choice for width/height/background.
  const backendProductIds = draft.package?.selections.flatMap((s) => s.backendProductIds) ?? [];
  const { data: formTemplateResults } = useGetFormTemplatesByProductsQuery(backendProductIds, {
    skip: backendProductIds.length === 0,
  });
  const winningThankYou = useMemo(() => {
    const winning = formTemplateResults?.find((r) => r.template)?.template;
    if (!winning?.thankYouEnabled) return null;
    return {
      heading: winning.thankYouHeading,
      message: winning.thankYouMessage,
      accentColor: winning.thankYouAccentColor,
    };
  }, [formTemplateResults]);
  const [thankYouOverlay, setThankYouOverlay] = useState<{
    heading?: string | null;
    message?: string | null;
    accentColor?: string | null;
  } | null>(null);

  // Guards against a genuine double-submission (e.g. a fast double-click on
  // a step's "Save Draft"/"Next" before the `customerId` state above has
  // re-rendered) firing two concurrent `createCustomer` calls — both would
  // otherwise read the same stale `customerId === null` and race to create
  // two Client rows for the same name, the second failing on the backend's
  // unique `client_code` constraint. A resolved/rejected in-flight promise
  // is reused instead of started twice. Only the Payment-Link/Manual-Invoice
  // carve-out (`onCommitCarveOut`) still uses this — Card/ACH's default path
  // never calls `createCustomer` at all.
  const creatingCustomerRef = useRef<Promise<string | null> | null>(null);
  // Each step also resets its own inner `overflow-y-auto` region
  // (useResetScrollOnResize calls inside CompanyStep/PackageStep/etc.), but
  // this outer body region below is a SEPARATE scrolling box wrapping the
  // whole Card — its own scrollTop persists across a resize independently
  // of the step's inner one, so it needs its own reset too.
  const wizardBodyScrollRef = useRef<HTMLDivElement>(null);
  useResetScrollOnResize(wizardBodyScrollRef);

  // Resuming from the "continue where you left off" email: `?resume=<id>`
  // reloads an already-created onboarding request (the Payment-Link/Manual-
  // Invoice carve-out, or a legacy pre-2026-09-07 request) and jumps
  // straight to wherever it was left off. `?draftId=<uuid>` is the Card/ACH
  // counterpart — a saved draft blob, not a real record — handled by its
  // own hydration effect further below.
  const [searchParams] = useSearchParams();
  const resumeId = searchParams.get('resume');
  const resumeDraftId = searchParams.get('draftId');
  // Set only by the Onboarding Requests list's own "Continue" link on a
  // leftover local session (see the sessionStorage hydration effect below) —
  // a deliberate, explicit resume, as opposed to a plain reload, which
  // restores silently without this.
  const resumeLocal = searchParams.get('resumeLocal') === '1';
  // Plain refs, not state, for these guards: React 18 StrictMode's dev-only
  // double-invoke runs an effect twice against the same render's closure,
  // before either invocation's state update has a chance to commit and
  // re-render — a `useState` guard read `false` in both invocations, firing
  // the (non-idempotent) toast dispatch twice. A ref updates synchronously
  // within the same invocation, so the second StrictMode pass sees it flip.
  const hasHydratedResumeRef = useRef(false);
  const { data: resumeBundle } = useGetClientByIdQuery(resumeId ?? '', { skip: !resumeId });
  // Real backend UUIDs for the resume flow below — resumeBundle.products'
  // own `backendId` is intentionally always empty (see deriveProducts() in
  // clients/api.ts); this is the actual, live products list, cross-referenced
  // by numericId instead.
  const { data: realProducts = [] } = useGetProductsQuery(undefined, { skip: !resumeId });
  const hasHydratedDraftResumeRef = useRef(false);
  const { data: draftBundle } = useGetOnboardingDraftQuery(resumeDraftId ?? '', { skip: !resumeDraftId });

  // Guards every step's `onLiveChange` mirror below: `?resume=`/`?draftId=`
  // hydrate `draft` from a NETWORK fetch, not synchronously on mount like
  // the sessionStorage recovery effect further down — a step can render
  // with blank `defaultValues` for a real stretch of time before that fetch
  // resolves. Without this guard, a step's own debounced live-change effect
  // could fire with those blank values first and clobber `draft` with
  // emptiness moments before the real resumed data was about to land —
  // exactly the kind of data-loss bug this whole feature exists to prevent.
  const isAwaitingResumeHydration =
    (!!resumeId && !hasHydratedResumeRef.current) || (!!resumeDraftId && !hasHydratedDraftResumeRef.current);

  // 2026-09-21 (explicit user request, reversing 2026-09-08's removal):
  // a genuine unplanned interruption — the page itself reloading mid-fill —
  // should never lose already-answered steps. Restores from this browser's
  // own sessionStorage snapshot, but ONLY for an actual reload (F5/refresh)
  // or the Onboarding Requests list's own explicit "Continue" link
  // (`?resumeLocal=1`) — never for a plain fresh visit to /onboarding (e.g.
  // the "New Onboarding Request" button), which must always start blank.
  // Silently reviving a leftover session there — rather than surfacing it as
  // something to explicitly continue from the list — was confusing in
  // practice: staff expected a blank wizard and got someone else's
  // half-finished one instead. `?resume=`/`?draftId=` are their own,
  // deliberate hydration paths (further below) and take priority regardless.
  const hasHydratedSessionDraftRef = useRef(false);
  useEffect(() => {
    if (resumeId || resumeDraftId || hasHydratedSessionDraftRef.current) return;
    if (!isPageReload() && !resumeLocal) return;
    hasHydratedSessionDraftRef.current = true;
    const stored = readStoredWizardDraft();
    if (!stored) return;
    setDraft(stored.draft);
    setCurrentStep(stored.currentStep);
    setCompletedSteps(stored.completedSteps);
    dispatch(toastPushed({ variant: 'info', message: 'Recovered your in-progress work from this browser.' }));
  }, [dispatch, resumeDraftId, resumeId, resumeLocal]);

  // Mirrors every committed change — the same trigger handleSaveDraft
  // already uses — to sessionStorage, debounced so a burst of state updates
  // (e.g. a step submit that both sets draft and advances currentStep)
  // writes once. Stops once the wizard reaches SuccessStep (see the effect
  // below) so a completed activation's data can't resurface as if it were
  // still in progress.
  useEffect(() => {
    if (result) return;
    const timeout = window.setTimeout(() => {
      writeStoredWizardDraft({ draft, currentStep, completedSteps });
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [draft, currentStep, completedSteps, result]);

  // The request is now genuinely created (and, for Card/carve-out paths,
  // activated) — a fresh /onboarding visit after this must start blank, not
  // resurrect a wizard that already did its job.
  useEffect(() => {
    if (result) clearStoredWizardDraft();
  }, [result]);

  // `?draftId=` resume — the Card/ACH counterpart to `?resume=` below: a
  // saved draft blob, not a real record, so there's no `customerId` to set.
  useEffect(() => {
    if (!resumeDraftId || !draftBundle || hasHydratedDraftResumeRef.current) return;
    hasHydratedDraftResumeRef.current = true;
    setDraftId(draftBundle.id);
    setDraft(draftBundle.payload);
    setCurrentStep(draftBundle.currentStep);
    // Every step up to (not including) the saved one is treated as complete
    // so the stepper reflects real progress instead of resetting to step 1.
    const idx = STEP_ORDER.indexOf(draftBundle.currentStep);
    setCompletedSteps(idx > 0 ? STEP_ORDER.slice(0, idx) : []);
    dispatch(toastPushed({ variant: 'info', message: 'Resumed your saved draft.' }));
  }, [dispatch, draftBundle, resumeDraftId]);

  useEffect(() => {
    // Also waits on realProducts (needed to resolve real backend product
    // ids below) — without this, a resumeBundle that resolves first would
    // hydrate against an empty cross-reference table and drop every product.
    if (!resumeId || !resumeBundle || realProducts.length === 0 || hasHydratedResumeRef.current) return;
    hasHydratedResumeRef.current = true;

    const { client, products } = resumeBundle;

    if (client.onboardingStatus === 'ACTIVE') {
      setResult({ clientId: resumeId, clientName: client.name, usersInvited: client.clientUserCount });
      return;
    }

    // products' own `backendId` is always '' (see deriveProducts() in
    // clients/api.ts) — resolve the real UUID by numericId against the live
    // products list instead. A product with no match (e.g. deleted since)
    // is dropped rather than passed through as an empty/invalid id.
    const backendIdByNumericId = new Map(realProducts.map((p) => [p.numericId, p.backendId]));
    const backendProductIds = products
      .map((p) => backendIdByNumericId.get(p.numericId))
      .filter((id): id is string => !!id);

    setCustomerId(resumeId);
    requestClientIdRef.current = client.realClientId ?? null;
    // Started in the wizard and left at Package (an existing client picked
    // at the Company step): nothing chosen yet, so pick up at Package.
    if (client.onboardingStatus === 'DRAFT') {
      setDraft({
        company: {
          companyMode: 'existing',
          // The company and client it was started for, so going Back to
          // Company shows them picked (not an empty company select).
          ...(client.companyId !== undefined && { companyId: client.companyId }),
          ...(client.realClientId !== undefined && { existingClientId: client.realClientId }),
          name: client.name,
          contactName: client.contactName,
          contactEmail: client.contactEmail,
          ...(client.contactPhone !== undefined && { contactPhone: client.contactPhone }),
          ...(client.clientEmail !== undefined && { clientEmail: client.clientEmail }),
          ...(client.clientName !== undefined && { clientName: client.clientName }),
        },
        users: [
          { id: generateId(), fullName: client.contactName, email: client.contactEmail, isPrimary: true },
        ],
      });
      setCompletedSteps(['company']);
      setCurrentStep('package');
      dispatch(toastPushed({ variant: 'info', message: `Resumed onboarding for ${client.name}.` }));
      return;
    }
    setDraft({
      company: {
        companyMode: 'existing',
        name: client.name,
        contactName: client.contactName,
        contactEmail: client.contactEmail,
        ...(client.contactPhone !== undefined && { contactPhone: client.contactPhone }),
        ...(client.clientEmail !== undefined && { clientEmail: client.clientEmail }),
        // Previously omitted here — any Forms-step field tagged CLIENT_NAME
        // (or labeled "Client Name") stayed blank on a resumed request even
        // though the real value (e.g. external-admin onboarding's own
        // `company.clientName`) was already on file and reached this far,
        // just never copied into the draft (2026-10-13 bug fix).
        ...(client.clientName !== undefined && { clientName: client.clientName }),
      },
      // Placeholder single entry — a resumed request already has real
      // Subscription row(s) server-side; this only exists so the Forms
      // step's `backendProductIds` keeps working until/unless the admin
      // actually revisits and resubmits the Package step (same "re-pick
      // before Next re-enables" soft spot the old single-select code had
      // for a resumed request landing back here with a blank `planId`).
      package: {
        selections: [{ planId: '', planType: 'monthly', backendProductIds, isMain: true }],
      },
      users: [
        { id: generateId(), fullName: client.contactName, email: client.contactEmail, isPrimary: true },
      ],
    });

    if (client.onboardingStatus === 'PENDING_FORMS' || client.onboardingStatus === 'PENDING_ACTIVATION') {
      setCompletedSteps(['company', 'package', 'billing', 'payment']);
      setCurrentStep('productForm');
    } else {
      setCompletedSteps(['company', 'package', 'billing']);
      setCurrentStep('payment');
    }

    dispatch(toastPushed({ variant: 'info', message: `Resumed onboarding for ${client.name}.` }));
  }, [dispatch, resumeBundle, resumeId, realProducts]);

  const goToStep = useCallback(
    (step: WizardStepKey) => {
      if (completedSteps.includes('payment') && PRE_PAYMENT_STEPS.includes(step)) {
        dispatch(
          toastPushed({
            variant: 'info',
            message:
              'Payment has already been recorded for this client — Company, Package, and Billing can no longer be changed.',
          }),
        );
        return;
      }
      // Once Forms is reached, Payment locks too — there's nothing left to
      // do there (see PaymentRecordedSummary/ExistingMethodPanel's
      // "Thank you for the payment" view), so going back to it is pointless
      // and would just show a dead-end screen again.
      if (currentStep === 'productForm' && step === 'payment') {
        dispatch(
          toastPushed({
            variant: 'info',
            message: 'This onboarding has moved on to Forms — Payment can no longer be revisited.',
          }),
        );
        return;
      }
      setCurrentStep(step);
      if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
    },
    [completedSteps, currentStep, dispatch],
  );

  const markCompleted = useCallback((step: WizardStepKey) => {
    setCompletedSteps((prev) => (prev.includes(step) ? prev : [...prev, step]));
  }, []);

  const goNext = useCallback(
    (from: WizardStepKey) => {
      markCompleted(from);
      const idx = STEP_ORDER.indexOf(from);
      if (idx >= 0 && idx < STEP_ORDER.length - 1) {
        goToStep(STEP_ORDER[idx + 1]);
      }
    },
    [goToStep, markCompleted],
  );

  const goBack = useCallback(
    (from: WizardStepKey) => {
      const idx = STEP_ORDER.indexOf(from);
      if (idx > 0) goToStep(STEP_ORDER[idx - 1]);
    },
    [goToStep],
  );

  // Set whenever activation fails after the client was already charged (the
  // "Smith Butcher" bug) — a toast alone is too easy to miss mid-click-
  // through, so the wizard also shows a persistent, blocking banner and
  // MUST NOT advance to the success screen until this clears. Cleared on
  // every new activation attempt.
  const [activationError, setActivationError] = useState<string | null>(null);

  /** Returns true on success, false on failure — callers MUST check this
   * (not just await the promise) before treating activation as done, since
   * a failed activation must never be followed by the thank-you overlay or
   * SuccessStep. The underlying POST /onboarding/:id/activate is safe to
   * retry: OnboardingService.activate() re-checks its own preconditions
   * fresh every call and skips any subscription already activated, so
   * calling this again after fixing whatever blocked it (e.g. adding a
   * saved payment method) is the expected recovery path — see the
   * Onboarding Requests list's "Retry Activation" action. */
  const handleActivate = useCallback(async (): Promise<boolean> => {
    if (!customerId) {
      dispatch(toastPushed({ variant: 'destructive', message: 'Client not created yet.' }));
      return false;
    }
    try {
      await activateCustomer({ customerId }).unwrap();
      setActivationError(null);
      setResult({
        clientId: customerId,
        clientName: draft.company?.name ?? 'Client',
        usersInvited: draft.users?.length ?? 0,
      });
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${draft.company?.name ?? 'Client'} activated. ${draft.users?.length ?? 0} invitation(s) sent.`,
        }),
      );
      return true;
    } catch (err) {
      const message = extractErrorMessage(
        err,
        'Could not activate this client. The payment already went through — fix the issue below, then use "Retry Activation" from the Onboarding Requests list.',
      );
      setActivationError(message);
      dispatch(toastPushed({ variant: 'destructive', message }));
      return false;
    }
  }, [activateCustomer, customerId, dispatch, draft]);

  /**
   * Persists the current wizard draft to the `onboarding_drafts` blob store
   * (2026-09-07) — the real backend target for "Save Draft" on the Card/ACH
   * default path (Company/Package/Billing/Forms), before any real
   * Client/OnboardingRequest exists. Never used by the Payment-Link/Manual-
   * Invoice carve-out, whose own "Save Draft" (`sendResumeEmailForDraft`
   * below) targets the real record that already exists by then instead.
   */
  const saveDraftToBackend = useCallback(
    async (step: WizardStepKey, nextDraft: OnboardingDraft): Promise<boolean> => {
      try {
        const res = await upsertDraft({ id: draftId ?? undefined, currentStep: step, payload: nextDraft }).unwrap();
        setDraftId(res.id);
        return true;
      } catch (err) {
        dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save draft.') }));
        return false;
      }
    },
    [dispatch, draftId, upsertDraft],
  );

  /**
   * Lazily creates the Company/Client/OnboardingRequest — used only by the
   * Payment-Link/Manual-Invoice carve-out (`onCommitCarveOut` below) now;
   * Card/ACH's default path never calls this, deferring everything to
   * `commitOnboarding` at Forms submit instead. Idempotent: returns the
   * existing `customerId` immediately if already created.
   */
  const ensureCustomerCreated = useCallback(
    (company: CompanySection, stripeCustomerId?: string): Promise<string | null> => {
      if (customerId) return Promise.resolve(customerId);
      if (creatingCustomerRef.current) return creatingCustomerRef.current;

      const promise = (async () => {
        try {
          const res = await createCustomer({
            primaryContactName: company.contactName,
            primaryEmail: company.contactEmail,
            ...(company.clientName !== undefined && { clientName: company.clientName }),
            ...(company.clientEmail !== undefined && { clientEmail: company.clientEmail }),
            ...(company.contactPhone !== undefined && { phone: company.contactPhone }),
            // Internal onboarding no longer offers a "New Company" mode
            // (2026-10-29) — companyMode is always 'existing' here.
            companyId: company.companyId,
            ...(stripeCustomerId !== undefined && { stripeCustomerId }),
          }).unwrap();
          setCustomerId(res.id);
          // The backend creates the primary ClientUser row atomically with the
          // customer (from this same contact info) — seed the wizard's local
          // draft to match, so the Users step shows the primary as already
          // added instead of prompting to re-add the same email (which would
          // now 409).
          setDraft((d) => ({
            ...d,
            users: [{ id: generateId(), fullName: company.contactName, email: company.contactEmail, isPrimary: true }],
          }));
          return res.id;
        } catch (err) {
          const parsed = parseApiError(err, 'Failed to create client record.');
          if (isDuplicateConflict(parsed) || isFieldValidationError(parsed)) {
            dispatch(
              toastPushed({
                variant: 'destructive',
                message: `${parsed.message} Go back to the Company step to fix this.`,
              }),
            );
          } else {
            dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
          }
          return null;
        } finally {
          creatingCustomerRef.current = null;
        }
      })();

      creatingCustomerRef.current = promise;
      return promise;
    },
    [createCustomer, customerId, dispatch],
  );

  /**
   * Company step's "Use an existing client" path (2026-09-21) — opens a new
   * OnboardingRequest against an already-real Client (a Client can hold any
   * number of Subscriptions) instead of creating a new one. Created eagerly,
   * right at Company step submit — unlike `ensureCustomerCreated` above,
   * there's no "abandoned wizard leaves an orphan Client" risk to defer
   * against, since no new Client is ever created here. Once `customerId` is
   * set this way, `customerId` truthy on its own is NOT enough downstream to
   * assume Package/Billing were already submitted — unlike a resumed request
   * or the Payment-Link/Manual-Invoice carve-out, THIS request's Subscription
   * doesn't exist yet at this point (Package/Billing only ever update local
   * `draft` state; nothing here calls `submitPlan`). `onUseExistingPaymentMethod`
   * and `handleSaveDraft` (2026-09-22) both account for this — see their own
   * doc comments — by calling `submitPlan` themselves whenever it's actually
   * needed instead of assuming it already ran.
   */
  const createRequestForExistingClient = useCallback(
    async (existingClientId: string): Promise<string | null> => {
      // Back to Company and Next again (or Save Draft) for the same client
      // reuses the request already opened — each call used to open another,
      // leaving DRAFT requests behind on the Onboarding Requests list.
      if (customerId && requestClientIdRef.current === existingClientId) {
        return customerId;
      }
      try {
        const res = await createCustomerForExistingClient({ clientId: existingClientId }).unwrap();
        requestClientIdRef.current = existingClientId;
        setCustomerId(res.id);
        return res.id;
      } catch (err) {
        dispatch(
          toastPushed({
            variant: 'destructive',
            message: extractErrorMessage(err, 'Failed to start a new subscription for this client.'),
          }),
        );
        return null;
      }
    },
    [createCustomerForExistingClient, customerId, dispatch],
  );

  /** Manual Invoice's terms/PO number, formatted for `UpdatePlanDto.billingNotes` (persisted verbatim server-side). */
  const buildInvoiceNotes = (terms: string, poNumber?: string): string =>
    `Terms: ${terms}${poNumber ? `, PO: ${poNumber}` : ''}`;

  /**
   * The Payment-Link/Manual-Invoice carve-out (2026-09-07): unlike Card/ACH,
   * these two payment methods create the real Client/OnboardingRequest
   * immediately, right here — a client needs something real to pay a Link
   * against later, and staff need a real record to reconcile a Manual
   * Invoice. Reuses the exact same create-customer + submit-plan + record-
   * payment sequence this page used for every payment method before this
   * redesign, kept byte-identical for this one path.
   */
  const onCommitCarveOut = useCallback(
    async (
      values: { method: 'stripe_link' } | { method: 'invoice'; terms: string; poNumber?: string },
    ): Promise<{ hostedInvoiceUrl?: string } | null> => {
      if (!draft.company || !draft.package || !draft.billing || draft.package.selections.length === 0) {
        dispatch(toastPushed({ variant: 'destructive', message: 'Previous steps incomplete.' }));
        return null;
      }
      const resolvedCustomerId = await ensureCustomerCreated(draft.company);
      if (!resolvedCustomerId) return null;

      try {
        await submitPlan({
          customerId: resolvedCustomerId,
          subscriptions: buildSubscriptionArgs(draft.package, draft.billing, {
            ...(values.method === 'invoice' && { billingNotes: buildInvoiceNotes(values.terms, values.poNumber) }),
          }),
        }).unwrap();
      } catch (err) {
        dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save billing details.') }));
        return null;
      }

      let hostedInvoiceUrl: string | undefined;
      if (values.method === 'stripe_link') {
        try {
          const linkResult = await sendPaymentLink({ customerId: resolvedCustomerId }).unwrap();
          hostedInvoiceUrl = linkResult.hostedInvoiceUrl;
        } catch (err) {
          dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to send payment link.') }));
          return null;
        }
      }

      try {
        await recordPayment({ customerId: resolvedCustomerId }).unwrap();
      } catch (err) {
        dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to record payment.') }));
        return null;
      }

      setCustomerId(resolvedCustomerId);
      setDraft((d) => ({ ...d, payment: { method: values.method } }));
      goNext('payment');
      return { ...(hostedInvoiceUrl !== undefined && { hostedInvoiceUrl }) };
    },
    [dispatch, draft, ensureCustomerCreated, goNext, recordPayment, sendPaymentLink, submitPlan],
  );

  /**
   * Card's own commit point (2026-09-11) — a successful charge now creates
   * the real Client/OnboardingRequest immediately, reusing the guest Stripe
   * Customer that was already charged, instead of deferring everything to
   * Forms' `commitOnboarding`. Mirrors `onCommitCarveOut`'s exact sequence
   * (`ensureCustomerCreated` → `submitPlan` → `recordPayment`) — the only
   * difference is passing the guest `stripeCustomerId` through so the new
   * Client is born already pointing at the customer that was just charged,
   * and passing `paymentMethodId` so `recordPayment` saves it as the default
   * card and stamps the real first-billing-date (payment genuinely already
   * succeeded, unlike the carve-out's Payment Link/Manual Invoice methods,
   * where recordPayment only means "arranged," not "collected"). ACH is
   * deliberately NOT included here — it has no incremental activation
   * endpoint of its own (`OnboardingService.activate()` is card-shaped: it
   * requires a saved Stripe payment method and creates a Stripe recurring
   * subscription, neither of which applies to ACH), so ACH keeps deferring
   * to `commitOnboarding`/`activateAch()` at Forms submit, unchanged.
   *
   * On any failure, `customerId` is deliberately left unset — Forms' own
   * `commitOnboarding` fallback (the `if (customerId)` branch's `else`)
   * still works unmodified, so a failure here degrades to today's behavior
   * rather than stranding the already-charged client.
   */
  const onCommitCardPayment = useCallback(
    async (values: Extract<PaymentSubmitValues, { method: 'card' }>): Promise<boolean> => {
      if (!draft.company || !draft.package || !draft.billing || draft.package.selections.length === 0) {
        dispatch(toastPushed({ variant: 'destructive', message: 'Previous steps incomplete.' }));
        return false;
      }
      const resolvedCustomerId = await ensureCustomerCreated(draft.company, values.stripeCustomerId);
      if (!resolvedCustomerId) return false;

      try {
        await submitPlan({
          customerId: resolvedCustomerId,
          subscriptions: buildSubscriptionArgs(draft.package, draft.billing),
        }).unwrap();
      } catch (err) {
        dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save billing details.') }));
        return false;
      }

      try {
        // stripeCustomerId: covers the case where a real (paymentless) record
        // already existed before this charge — e.g. Save Draft was clicked on
        // the Payment method-selection grid before any method was chosen.
        // ensureCustomerCreated above returns that existing record as-is,
        // without attaching the newly-charged guest Stripe Customer to it;
        // recordPayment does that attachment now, only if one isn't on file yet.
        await recordPayment({
          customerId: resolvedCustomerId,
          paymentMethodId: values.paymentMethodId,
          stripeCustomerId: values.stripeCustomerId,
          stripeInvoiceId: values.method === 'card' ? values.stripeInvoiceId : undefined,
        }).unwrap();
      } catch (err) {
        dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to record payment.') }));
        return false;
      }

      setCustomerId(resolvedCustomerId);
      setDraft((d) => ({ ...d, payment: values }));
      goNext('payment');
      return true;
    },
    [dispatch, draft, ensureCustomerCreated, goNext, recordPayment, submitPlan],
  );

  /**
   * "Use this card" on the Payment step's existing-saved-card panel
   * (2026-09-21, fixed 2026-09-22) — offered whenever `customerId` is
   * already a real, committed request. That's true both for a resumed
   * request (where Package/Billing really were already persisted server-
   * side via an earlier `submitPlan` call) AND for "add a subscription for
   * an existing client" (`createRequestForExistingClient`), where
   * `customerId` is set right at Company step submit but Package/Billing
   * stay purely local (`draft.package`/`draft.billing`) until now — so,
   * unlike a resumed request, THIS request's Subscription row was never
   * created. Originally this assumed `customerId` truthy always meant
   * "Package already submitted," which silently skipped `submitPlan` for
   * the existing-client path: `recordPayment` itself no-ops its
   * subscription-scoped writes when `request.subscriptionId` is still
   * null (no error), so the gap only ever surfaced later, as a 400 "No
   * subscription found" out of `activate()` at the very end of Forms.
   * `submitPlan` is idempotent (`upsertSubscription` keyed on
   * `request.subscriptionId ?? null`), so calling it here even when it
   * already ran (the resumed-request case) is a harmless no-op update, not
   * a duplicate create.
   */
  const onUseExistingPaymentMethod = useCallback(
    async (paymentMethodId: string): Promise<void> => {
      if (!customerId) return;
      if (!draft.package || !draft.billing || draft.package.selections.length === 0) {
        dispatch(toastPushed({ variant: 'destructive', message: 'Previous steps incomplete.' }));
        return;
      }
      try {
        await submitPlan({
          customerId,
          subscriptions: buildSubscriptionArgs(draft.package, draft.billing),
        }).unwrap();
      } catch (err) {
        dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save billing details.') }));
        return;
      }
      // The first payment is taken now on the saved method, with the
      // client's account credit taken off first (nothing charged when it
      // covers everything) — and recorded in the same call.
      try {
        const charged = await chargeExistingMethod({ customerId, paymentMethodId }).unwrap();
        const money = (cents: number) =>
          new Intl.NumberFormat('en-US', { style: 'currency', currency: charged.currency.toUpperCase() }).format(
            cents / 100,
          );
        dispatch(
          toastPushed({
            variant: 'success',
            message:
              charged.creditAppliedCents > 0
                ? charged.totalDueCents === 0
                  ? `Paid in full with account credit (${money(charged.creditAppliedCents)}) — nothing charged.`
                  : `${money(charged.creditAppliedCents)} account credit applied — ${money(charged.totalDueCents)} ${charged.status === 'processing' ? 'bank debit started' : 'charged'}.`
                : `${money(charged.totalDueCents)} ${charged.status === 'processing' ? 'bank debit started' : 'charged'}.`,
          }),
        );
      } catch (err) {
        dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'The payment did not go through.') }));
        return;
      }
      setDraft((d) => ({ ...d, payment: { method: 'card' } }));
      goNext('payment');
    },
    [chargeExistingMethod, customerId, dispatch, draft, goNext, submitPlan],
  );

  const resetWizard = useCallback(() => {
    clearStoredWizardDraft();
    setDraft({});
    setCompletedSteps([]);
    setResult(null);
    setCustomerId(null);
    requestClientIdRef.current = null;
    setDraftId(null);
    setCurrentStep('company');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }, []);

  /**
   * Shared "Save Draft" handler for Company/Package/Billing/Forms — branches
   * on whether a real record already exists. If it does (the Payment-Link/
   * Manual-Invoice carve-out, a resumed `?resume=` session that navigated
   * back to an earlier step, or "add a subscription for an existing
   * client"), this reduces to sending the resume-link emails
   * (`sendResumeEmailForDraft`) — but first, if `nextDraft.package` AND
   * `nextDraft.billing` are both already filled in locally, syncs them to
   * the real Subscription via `submitPlan` too (2026-09-22 fix): the
   * existing-client path's `customerId` is set right at Company step,
   * before Package/Billing are ever submitted anywhere, so without this a
   * Save Draft here would silently leave the request's Subscription
   * unlinked — same underlying gap as `onUseExistingPaymentMethod`'s own
   * fix (see its doc comment). Idempotent either way (`upsertSubscription`),
   * so this is a harmless no-op resync for a resumed/carve-out request
   * whose plan was already submitted earlier. Otherwise (the Card/ACH
   * default path, nothing real yet), it's a genuine save to the
   * `onboarding_drafts` blob store. On success, navigates back to the
   * Onboarding Requests list — same "list first, wizard only when
   * deliberately creating/resuming one" pattern the list's own entry points
   * already follow; the toast (mounted globally, not tied to this page)
   * keeps showing on the list page too.
   */
  const handleSaveDraft = useCallback(
    async (step: WizardStepKey, nextDraft: OnboardingDraft): Promise<void> => {
      if (customerId) {
        if (nextDraft.package && nextDraft.billing && nextDraft.package.selections.length > 0) {
          try {
            await submitPlan({
              customerId,
              subscriptions: buildSubscriptionArgs(nextDraft.package, nextDraft.billing),
            }).unwrap();
          } catch (err) {
            dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save billing details.') }));
            return;
          }
        }
        try {
          await sendResumeEmailForDraft({ customerId }).unwrap();
          // A deliberate, successful save now has a real backend record to
          // resume from — the sessionStorage crash-recovery snapshot (for
          // an accidental browser/tab close or lost connection) would be
          // redundant and misleading here (2026-09-22: the Onboarding
          // Requests list's "Unsaved onboarding session" banner was still
          // showing right after an intentional Save Draft).
          clearStoredWizardDraft();
          dispatch(toastPushed({ variant: 'success', message: 'Draft saved — you can resume this later.' }));
          navigate('/onboarding-requests');
        } catch (err) {
          dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save draft.') }));
        }
        return;
      }
      const ok = await saveDraftToBackend(step, nextDraft);
      if (ok) {
        clearStoredWizardDraft();
        dispatch(toastPushed({ variant: 'success', message: 'Draft saved — you can resume this later.' }));
        navigate('/onboarding-requests');
      }
    },
    [customerId, dispatch, navigate, saveDraftToBackend, sendResumeEmailForDraft, submitPlan],
  );

  /**
   * Save Draft on the Payment step's method-selection grid — before any
   * method has even been chosen. Unlike every other step's Save Draft (which
   * has real values to merge in), there's nothing new here, but the request
   * should still stop being a link-less blob draft: Company/Package/Billing
   * are already complete, so this creates the real Client/OnboardingRequest
   * now (same `ensureCustomerCreated` → `submitPlan` sequence Card/carve-out
   * both already use), leaving it at PENDING_PAYMENT — no payment method
   * chosen yet, but a real, resumable record with a working resume link.
   * `handleSaveDraft` isn't reused here: it branches on the `customerId`
   * *state*, which wouldn't reflect a customerId resolved earlier in this
   * same call — this fires the resume email directly instead once the
   * record is confirmed to exist.
   */
  const onSaveDraftAtPaymentGrid = useCallback(async (): Promise<void> => {
    if (customerId) {
      await handleSaveDraft('payment', draft);
      return;
    }
    if (!draft.company || !draft.package || !draft.billing || draft.package.selections.length === 0) {
      dispatch(toastPushed({ variant: 'destructive', message: 'Previous steps incomplete.' }));
      return;
    }
    const resolvedCustomerId = await ensureCustomerCreated(draft.company);
    if (!resolvedCustomerId) return;

    try {
      await submitPlan({
        customerId: resolvedCustomerId,
        subscriptions: buildSubscriptionArgs(draft.package, draft.billing),
      }).unwrap();
    } catch (err) {
      dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save draft.') }));
      return;
    }

    setCustomerId(resolvedCustomerId);
    try {
      await sendResumeEmailForDraft({ customerId: resolvedCustomerId }).unwrap();
      clearStoredWizardDraft();
      dispatch(toastPushed({ variant: 'success', message: 'Draft saved — you can resume this later.' }));
      navigate('/onboarding-requests');
    } catch (err) {
      dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save draft.') }));
    }
  }, [customerId, dispatch, draft, ensureCustomerCreated, handleSaveDraft, navigate, sendResumeEmailForDraft, submitPlan]);

  const stepBody = useMemo(() => {
    if (result) {
      return (
        <SuccessStep
          clientId={result.clientId}
          clientName={result.clientName}
          usersInvited={result.usersInvited}
          onOnboardAnother={resetWizard}
        />
      );
    }

    switch (currentStep) {
      case 'company':
        return (
          <CompanyStep
            initial={draft.company}
            isSubmitting={isCreatingCustomer || isCreatingForExistingClient}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, company: values }));
              if (values.existingClientId) {
                // Eager creation — this is an already-real Client, so
                // there's no orphan-record risk to defer against, unlike
                // every other path here (Company/Package/Billing/Payment
                // stay pure local state until Forms commits, except the
                // Payment-Link/Manual-Invoice carve-out).
                const id = await createRequestForExistingClient(values.existingClientId);
                if (!id) return;
              }
              goNext('company');
            }}
            onSaveDraft={async (values) => {
              const nextDraft = { ...draft, company: values };
              setDraft(nextDraft);
              if (values.existingClientId) {
                const id = await createRequestForExistingClient(values.existingClientId);
                if (!id) return;
                await handleSaveDraft('company', nextDraft);
                return;
              }
              await handleSaveDraft('company', nextDraft);
            }}
            onCancel={() => navigate('/onboarding-requests')}
            onLiveChange={
              isAwaitingResumeHydration
                ? undefined
                : (values) => setDraft((d) => ({ ...d, company: values }))
            }
          />
        );

      case 'package':
        return (
          <PackageStep
            initial={draft.package}
            isSubmitting={isCreatingCustomer}
            existingClientName={draft.company?.existingClientId ? draft.company.clientName : undefined}
            existingClientId={draft.company?.existingClientId}
            onSubmit={(values) => {
              setDraft((d) => withPackage(d, values));
              goNext('package');
            }}
            onSaveDraft={async (values) => {
              const nextDraft = withPackage(draft, values);
              setDraft(nextDraft);
              await handleSaveDraft('package', nextDraft);
            }}
            onBack={() => goBack('package')}
            onLiveChange={
              isAwaitingResumeHydration
                ? undefined
                : (values) => setDraft((d) => withPackage(d, values))
            }
          />
        );

      case 'billing':
        return (
          <BillingStep
            initial={draft.billing}
            cycleSummary={packageCycleSummary(draft.package)}
            // Only ever from Client Email Address — the primary contact's
            // own email (contactEmail) is a different person's personal
            // address, not this client's billing identity, so it's
            // deliberately never used as a silent stand-in here even though
            // Client Email Address is commonly left blank (optional on
            // Company, and no longer copied by the "prefill from existing
            // client" dropdown). Blank means the admin types one in — not a
            // guessed default that's semantically wrong.
            defaultBillingEmail={draft.company?.clientEmail}
            isSubmitting={isCreatingCustomer || isSubmittingPlan}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, billing: values }));
              if (!draft.company || !draft.package) {
                dispatch(toastPushed({ variant: 'destructive', message: 'Previous steps incomplete.' }));
                return;
              }
              goNext('billing');
            }}
            onSaveDraft={async (values) => {
              const nextDraft = { ...draft, billing: values };
              setDraft(nextDraft);
              await handleSaveDraft('billing', nextDraft);
            }}
            onBack={() => goBack('billing')}
            onLiveChange={
              isAwaitingResumeHydration
                ? undefined
                : (values) => setDraft((d) => ({ ...d, billing: values }))
            }
          />
        );

      case 'payment':
        if (!draft.company || !draft.package) {
          dispatch(toastPushed({ variant: 'destructive', message: 'Previous steps incomplete.' }));
          goToStep('billing');
          return null;
        }
        return (
          <PaymentStep
            initial={draft.payment}
            customerId={customerId}
            paymentCompleted={completedSteps.includes('payment')}
            company={draft.company}
            pkg={draft.package}
            clientEmail={draft.company.clientEmail ?? draft.company.contactEmail}
            onSubmit={async (values) => {
              if (values.method === 'card') {
                await onCommitCardPayment(values);
                return;
              }
              // ACH — no backend call yet. The raw bank details are carried
              // forward in draft.payment all the way to Forms'
              // commitOnboarding call (see onCommitCardPayment's doc comment
              // for why ACH isn't on the early-creation path yet).
              setDraft((d) => ({ ...d, payment: values }));
              goNext('payment');
            }}
            onUseExistingMethod={onUseExistingPaymentMethod}
            onCommitCarveOut={onCommitCarveOut}
            onSaveDraft={onSaveDraftAtPaymentGrid}
            onBack={() => goBack('payment')}
            onContinue={() => goNext('payment')}
            onLiveChange={
              isAwaitingResumeHydration
                ? undefined
                : (values) => setDraft((d) => ({ ...d, payment: values }))
            }
          />
        );

      case 'productForm':
        return (
          <ProductFormStep
            backendProductIds={draft.package?.selections.flatMap((s) => s.backendProductIds) ?? []}
            company={draft.company}
            billing={draft.billing}
            customerId={customerId}
            initial={draft.formResponses}
            onSubmit={async (formResponses) => {
              if (customerId) {
                // Payment-Link/Manual-Invoice carve-out — unchanged sequence,
                // EXCEPT activation's own success is now checked explicitly:
                // forms are saved and the step advances regardless (that part
                // genuinely succeeded), but the thank-you overlay/success
                // state must never show unless activate() actually returned
                // true — otherwise a client who was already charged can look
                // fully onboarded while still stuck PENDING_ACTIVATION (see
                // handleActivate's own doc comment).
                try {
                  await submitForms({ customerId, formResponses }).unwrap();
                  goNext('productForm');
                } catch (err) {
                  dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save form responses.') }));
                  return;
                }
                const activated = await handleActivate();
                if (activated && winningThankYou) setThankYouOverlay(winningThankYou);
                return;
              }

              // Card/ACH — the one true commit point: creates and activates
              // the entire onboarding request in a single call.
              const payload = buildCommitPayload(draft, formResponses, draftId);
              if (!payload) {
                dispatch(toastPushed({ variant: 'destructive', message: 'Previous steps incomplete.' }));
                return;
              }
              try {
                const res = await commitOnboarding(payload).unwrap();
                setResult({
                  clientId: res.id,
                  clientName: draft.company?.name ?? 'Client',
                  usersInvited: draft.users?.length ?? 0,
                });
                dispatch(
                  toastPushed({
                    variant: 'success',
                    message: `${draft.company?.name ?? 'Client'} activated.`,
                  }),
                );
                if (winningThankYou) setThankYouOverlay(winningThankYou);
              } catch (err) {
                dispatch(
                  toastPushed({
                    variant: 'destructive',
                    message: extractErrorMessage(
                      err,
                      'Failed to complete onboarding. If a card was charged, contact engineering before retrying with a different card.',
                    ),
                  }),
                );
              }
            }}
            onSaveDraft={async (formResponses) => {
              if (customerId) {
                // Carve-out — persists the answers (unchanged, without
                // activating), then sends the resume-link emails, same as
                // every other step's Save Draft once a real record exists.
                // isDraft: true keeps the request at PENDING_FORMS instead of
                // advancing it to PENDING_ACTIVATION — only the real Submit
                // above does that.
                try {
                  await submitForms({ customerId, formResponses, isDraft: true }).unwrap();
                } catch (err) {
                  dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save form responses.') }));
                  return;
                }
                await handleSaveDraft('productForm', draft);
                return;
              }

              const nextDraft = { ...draft, formResponses };
              setDraft(nextDraft);
              await handleSaveDraft('productForm', nextDraft);
            }}
            onBack={() => goBack('productForm')}
            onLiveChange={
              isAwaitingResumeHydration
                ? undefined
                : (formResponses) => setDraft((d) => ({ ...d, formResponses }))
            }
          />
        );

      default:
        return null;
    }
  }, [
    commitOnboarding,
    completedSteps,
    createRequestForExistingClient,
    currentStep,
    customerId,
    dispatch,
    draft,
    draftId,
    goBack,
    goNext,
    goToStep,
    handleActivate,
    handleSaveDraft,
    isAwaitingResumeHydration,
    isCreatingCustomer,
    isCreatingForExistingClient,
    isSubmittingPlan,
    navigate,
    onCommitCardPayment,
    onCommitCarveOut,
    onSaveDraftAtPaymentGrid,
    onUseExistingPaymentMethod,
    resetWizard,
    result,
    submitForms,
    winningThankYou,
  ]);

  // 2026-09-22 (explicit request, superseding the narrower per-step locks
  // above) — the internal wizard's stepper is never click-to-navigate, at
  // any stage: every step, including ones already completed, renders as a
  // plain progress indicator only (WizardStepper's disabledSteps). Back
  // navigation happens exclusively through each step's own "Back" button,
  // which already re-derives exactly what that step needs from `draft`.
  // `goToStep`'s own lock-guard toasts are left in place as a defensive
  // fallback for any other caller, but the stepper itself can no longer
  // trigger them.
  const disabledStepKeys: WizardStepKey[] = STEP_ORDER;

  return (
    // Two prior attempts kept the header/stepper as a `position: sticky`
    // block sharing the same scrolling box as the wizard content (merging
    // two sticky elements into one, then GPU-layer-promoting it) — the
    // overlap persisted regardless, which points at the sticky+overflow-auto
    // combination itself rather than a stacking-context or paint-layer
    // detail. This drops `sticky` entirely: the header is normal-flow
    // content in a `shrink-0` flex row, and the wizard body gets its own
    // `overflow-y-auto` region below it. The two are never in the same
    // scrolling box, so there is no scroll position for the body's content
    // to visually overlap the header at — not "fixed by tuning the
    // compositor," structurally impossible.
    <div className="flex h-full flex-col">
      <div className="shrink-0 -mx-4 bg-background px-4 pb-4 md:-mx-6 md:px-6">
        <PageHeader
          title="Onboard new client"
          description="Internal 5-step client onboarding wizard. Progress in this browser is recovered automatically if the page reloads; if you navigate away, continue from the Onboarding Requests list instead. Save Draft is still the durable checkpoint for resuming from a different browser. Card/ACH payment commits and activates everything in one step; Payment Link and Manual Invoice create the record right away instead, since a client needs something real to pay against independently."
          breadcrumbs={[
            { label: 'Dashboard', href: '/' },
            { label: 'Onboarding Wizard' },
          ]}
        />
        {result ? null : (
          <div className="rounded-t-xl border border-b-0 bg-card px-6 py-5 shadow-sm">
            <WizardStepper
              steps={WIZARD_STEPS}
              currentStep={currentStep}
              completedSteps={completedSteps}
              onStepClick={(key) => goToStep(key as WizardStepKey)}
              disabledSteps={disabledStepKeys}
            />
          </div>
        )}
      </div>

      <div ref={wizardBodyScrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <Card className={cn('flex h-full flex-col', result ? undefined : 'rounded-t-none border-t-0')}>
          <CardContent className="flex h-full flex-col p-6">
            {activationError && !result ? (
              <AppAlert
                variant="destructive"
                title="Activation failed"
                description={activationError}
                className="mb-4"
              />
            ) : null}
            {stepBody}
          </CardContent>
        </Card>
      </div>

      {/* Self-dismissing celebratory overlay for a form template's optional
          thank-you screen — the real transition (setResult, above) already
          fired unconditionally before this ever opens, so whatever comes
          next (SuccessStep) is already correctly rendered underneath. */}
      <Dialog open={!!thankYouOverlay} onOpenChange={(open) => { if (!open) setThankYouOverlay(null); }}>
        <DialogContent className="sm:max-w-md">
          {thankYouOverlay && (
            <FormThankYouScreen
              heading={thankYouOverlay.heading}
              message={thankYouOverlay.message}
              accentColor={thankYouOverlay.accentColor}
              onContinue={() => setThankYouOverlay(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
