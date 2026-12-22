import { AlertCircle, CheckCircle2, Clock, Loader2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { ToastRegion } from '@/components/ToastRegion';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { cn } from '@/lib/utils';

import {
  useGetExternalFormTemplatesByProductsQuery,
  useGetExternalResumeInfoQuery,
  useRecordExternalPaymentMutation,
  useSubmitExternalFormsMutation,
  useSubmitExternalPlanMutation,
  useSubmitExternalResumePlanMutation,
  type ExternalFacilityPrefill,
  type ResumeOnboardingStatus,
} from './api';
import { ClientOpsShell } from './ClientOpsShell';
import { BillingCycleToBackend } from './schemas';
import { BillingDetailsStep } from './steps/BillingDetailsStep';
import { FacilityPaymentStep } from './steps/FacilityPaymentStep';
import { PaymentStep } from './steps/PaymentStep';
import { ProductInfoStep } from './steps/ProductInfoStep';
import { SelectPackageStep } from './steps/SelectPackageStep';
import { useClientOpsDarkMode } from './useClientOpsDarkMode';
import { getWinningPackageSelection } from './types';

import type { ExternalBillingCycle, ExternalBillingFormInput } from './schemas';
import type { SubmitExternalPlanSubscriptionArgs } from './api';
import type { PackageSelection } from './types';

/** Same shape `ExternalRegistrationPage.tsx`'s own `buildSubscriptionArgs`
 * sends — one subscriptions[] entry per selected package, all sharing the
 * one Billing step's billingEmail/notes. */
function buildSubscriptionArgs(
  pkg: PackageSelection,
  billing: ExternalBillingFormInput,
): SubmitExternalPlanSubscriptionArgs[] {
  return (pkg.selections ?? []).map((s) => ({
    planId: s.packageId,
    billingCycle: BillingCycleToBackend[s.billingCycle],
    billingEmail: billing.billingEmail,
    ...(billing.notes !== undefined && { planNotes: billing.notes }),
    isMain: s.isMain,
  }));
}

const CYCLE_FROM_BACKEND: Record<'WEEKLY' | 'MONTHLY' | 'ANNUAL', ExternalBillingCycle> = {
  WEEKLY: 'weekly',
  MONTHLY: 'monthly',
  ANNUAL: 'annual',
};

/** An added facility's saved package, as much as the locked Billing step shows (its cycle). */
function facilitySelection(facility: ExternalFacilityPrefill): PackageSelection {
  return {
    selections: [
      {
        packageId: facility.packageId ?? '',
        packageName: '',
        billingCycle: CYCLE_FROM_BACKEND[facility.billingCycle ?? 'MONTHLY'],
        price: 0,
        backendProductIds: [],
        isMain: true,
      },
    ],
  };
}

/**
 * Public, unauthenticated landing page for the "continue your onboarding"
 * client emails (sent on request creation, and again as a one-time reminder
 * once payment is done but the dynamic form is still unfilled — see
 * ancilebackend's OnboardingRequestService.sendClientResumeEmail /
 * sendStaleFormsReminders). The link carries a signed, time-limited token —
 * `getResumeInfo` resolves it into just enough state (status,
 * backendProductIds) to pick up exactly where the client's onboarding
 * request currently sits, without any login.
 *
 * Rendered in the same "Client Onboarding" shell (header, scoped
 * orange/cream + dark theme, centered card) as the registration flow —
 * `ClientOpsShell` with `hideStepList`, since this page has no steps.
 */
export default function ClientResumePage() {
  const { token } = useParams<{ token: string }>();
  const dispatch = useAppDispatch();
  const { isDark, toggleDark } = useClientOpsDarkMode();
  const { data: info, isLoading, isError } = useGetExternalResumeInfoQuery(token ?? '', { skip: !token });
  const [recordPayment] = useRecordExternalPaymentMutation();
  const [submitForms] = useSubmitExternalFormsMutation();
  const [submitResumePlan] = useSubmitExternalResumePlanMutation();
  const [submitPlan] = useSubmitExternalPlanMutation();

  // Advances forward locally once a step completes, without waiting on a
  // refetch — the same "act sets state, then keep it moving" pattern
  // ExternalRegistrationPage uses for its own step transitions. The forms
  // submission's own outcome is read off its response (`ResumeOnboardingStatus`)
  // rather than hardcoded to PENDING_ACTIVATION — submitForms() may have
  // already auto-activated the request in this same call (self-registered/
  // external-admin-adopted requests have no staff "Activate" button to wait
  // on), so the real status decides whether to show "almost there" or
  // "your account is active" next.
  const [advancedTo, setAdvancedTo] = useState<'forms' | ResumeOnboardingStatus | null>(null);

  // Only reachable via `needsPackageSelection` — a DRAFT request with no
  // package chosen yet (a resolved staging row, or a self-registration left
  // in Draft). 'package' advances to 'billing' locally the same way
  // ExternalRegistrationPage's own wizard state does. On submit:
  // - `paymentCollected` (card already charged for this onboarding) →
  //   submitResumePlan (PUT external/:customerId/resume-billing), which
  //   advances straight to PENDING_FORMS with no second charge and defers
  //   instead of 400ing on a Main-package conflict (Addendum 3).
  // - otherwise → submitExternalPlan, then the Payment step, then Forms.
  const [packageSubStep, setPackageSubStep] = useState<'package' | 'billing'>('package');
  const [pendingPackage, setPendingPackage] = useState<PackageSelection | null>(null);
  const [packageDone, setPackageDone] = useState(false);
  const [packagePendingReview, setPackagePendingReview] = useState(false);
  // An added facility (ATS Funnl) opens on Payment — its package and billing
  // are already saved. Back from Payment shows them, locked: Billing, then
  // Package; Continue walks forward again.
  const [facilityView, setFacilityView] = useState<'package' | 'billing' | null>(null);

  // Once packageDone flips the page over to the Forms step below, `info`
  // itself is still the STALE pre-package-selection getResumeInfo() response
  // (backendProductIds: [] — no package existed yet at fetch time). Derive
  // the real product ids from `pendingPackage` instead, same
  // fall-through-to-next-package-with-a-form rule
  // ExternalRegistrationPage.tsx's own ProductInfoStep entry uses (see
  // getWinningPackageSelection's doc comment) — this resume flow allows the
  // same 0-1 Main + N Add-ons selection via SelectPackageStep, so a single
  // package can't just be assumed.
  const allSelectedProductIds = useMemo(
    () => [...new Set((pendingPackage?.selections ?? []).flatMap((s) => s.backendProductIds))],
    [pendingPackage],
  );
  const { data: allFormResults } = useGetExternalFormTemplatesByProductsQuery(allSelectedProductIds, {
    skip: allSelectedProductIds.length === 0,
  });
  const productsWithForm = useMemo(
    () => new Set((allFormResults ?? []).filter((r) => r.template).map((r) => r.productId)),
    [allFormResults],
  );
  const resumeBackendProductIds =
    getWinningPackageSelection(pendingPackage ?? undefined, productsWithForm)?.backendProductIds ?? [];

  let body: React.ReactNode;
  let title = 'Continue your onboarding';
  let subtitle = '';
  // The forms step draws its own eyebrow/heading/description, so a second big
  // page title stacked above it would just repeat itself — that status shows
  // only the "client · company" line.
  let hideTitle = false;
  // Defaults true (a plain icon+message state has no reason to stretch the
  // card to the full viewport) — set false only by the branches below that
  // render a real step's own content (a scrollable form/package list),
  // which still needs ClientOpsShell's normal full-height card.
  let compact = true;

  if (!token || isError) {
    title = 'Link no longer valid';
    body = (
      <div className="text-center">
        <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-red-50 text-red-600 dark:bg-red-950 dark:text-red-400 sm:mb-4 sm:h-14 sm:w-14">
          <AlertCircle className="h-7 w-7 sm:h-8 sm:w-8" />
        </div>
        <p className="text-sm text-muted-foreground">
          This link is invalid or has expired. Please contact Ancile for a new one.
        </p>
      </div>
    );
  } else if (isLoading || !info) {
    body = (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading your onboarding…
      </div>
    );
  } else if (
    info.needsPackageSelection &&
    info.status === 'DRAFT' &&
    !packageDone &&
    !packagePendingReview
  ) {
    subtitle = info.companyName ? `${info.clientName} · ${info.companyName}` : info.clientName;
    hideTitle = true;
    compact = false;

    if (packageSubStep === 'package') {
      title = 'Select package';
      body = (
        <SelectPackageStep
          {...(pendingPackage ? { initial: pendingPackage } : {})}
          // An added facility (ATS Funnl): only its category's packages (and
          // the chosen one selected, once there is one).
          {...(info.facility?.packageCategoryId != null && {
            packageCategoryId: info.facility.packageCategoryId,
          })}
          {...(info.facility?.packageId && { preselectPackageId: info.facility.packageId })}
          // …locked only when the package is already chosen; otherwise the
          // client picks one of the category's packages here.
          locked={!!info.facility?.packageId}
          onSubmit={(selection) => {
            setPendingPackage(selection);
            setPackageSubStep('billing');
          }}
          onBack={() => undefined}
        />
      );
    } else {
      title = 'Billing details';
      body = (
        <BillingDetailsStep
          pkg={pendingPackage!}
          defaultBillingEmail={info.billingEmail ?? undefined}
          // An added facility: the billing email and notes ATS Funnl already gave.
          {...(info.facility && {
            initial: {
              billingEmail: info.facility.billingEmail,
              ...(info.facility.billingNotes && { notes: info.facility.billingNotes }),
            },
          })}
          locked={!!info.facility}
          onBack={() => setPackageSubStep('package')}
          onSubmit={async (billing) => {
            try {
              const subscriptions = buildSubscriptionArgs(pendingPackage!, billing);
              // Not charged yet — save the package, then collect payment
              // before the form, same order as a fresh registration.
              if (!info.paymentCollected) {
                await submitPlan({ customerId: info.customerId, subscriptions }).unwrap();
                setAdvancedTo('PENDING_PAYMENT');
                setPackageDone(true);
                return;
              }
              const result = await submitResumePlan({
                customerId: info.customerId,
                subscriptions,
                ...(info.paidInvoiceId && { stripeInvoiceId: info.paidInvoiceId }),
              }).unwrap();
              if (result.pendingSubscriptionConflict) {
                setPackagePendingReview(true);
              } else {
                setPackageDone(true);
              }
            } catch (err) {
              const parsed = parseApiError(err, 'Failed to save your package selection.');
              dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
            }
          }}
        />
      );
    }
  } else if (packagePendingReview) {
    subtitle = info.companyName ? `${info.clientName} · ${info.companyName}` : info.clientName;
    title = "Thanks — almost there";
    body = (
      <div className="text-center">
        <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-400 sm:mb-4 sm:h-14 sm:w-14">
          <Clock className="h-7 w-7 sm:h-8 sm:w-8" />
        </div>
        <p className="text-sm text-muted-foreground">
          Your package selection is under review by our team — we'll email you once it's confirmed. No further
          action is needed from you right now.
        </p>
      </div>
    );
  } else {
    subtitle = info.companyName ? `${info.clientName} · ${info.companyName}` : info.clientName;
    const effectiveStatus =
      advancedTo === 'forms' ? 'PENDING_FORMS' : advancedTo ?? (packageDone ? 'PENDING_FORMS' : info.status);

    switch (effectiveStatus) {
      case 'DRAFT':
        title = "You're almost set up";
        body = (
          <div className="text-center">
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-400 sm:mb-4 sm:h-14 sm:w-14">
              <Clock className="h-7 w-7 sm:h-8 sm:w-8" />
            </div>
            <p className="text-sm text-muted-foreground">
              Your onboarding is still being set up on our end. We&apos;ll email you again as soon as it&apos;s ready
              for payment.
            </p>
          </div>
        );
        break;

      case 'PENDING_PAYMENT': {
        title = 'Complete your payment';
        compact = false;
        const newCardStep = (
          <PaymentStep
            customerId={info.customerId}
            onSubmit={async (paymentMethodId) => {
              try {
                await recordPayment({ customerId: info.customerId, paymentMethodId }).unwrap();
                setAdvancedTo('forms');
              } catch (err) {
                const parsed = parseApiError(err, 'Failed to record payment.');
                dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
              }
            }}
          />
        );
        const facility = info.facility;
        if (facility && facilityView === 'package') {
          title = 'Select package';
          hideTitle = true;
          body = (
            <SelectPackageStep
              {...(pendingPackage ? { initial: pendingPackage } : {})}
              {...(facility.packageCategoryId != null && { packageCategoryId: facility.packageCategoryId })}
              {...(facility.packageId && { preselectPackageId: facility.packageId })}
              locked
              onSubmit={(selection) => {
                setPendingPackage(selection);
                setFacilityView('billing');
              }}
              onBack={() => undefined}
            />
          );
        } else if (facility && facilityView === 'billing') {
          title = 'Billing details';
          hideTitle = true;
          body = (
            <BillingDetailsStep
              pkg={pendingPackage ?? facilitySelection(facility)}
              initial={{
                billingEmail: facility.billingEmail,
                ...(facility.billingNotes && { notes: facility.billingNotes }),
              }}
              locked
              onBack={() => setFacilityView('package')}
              onSubmit={() => setFacilityView(null)}
            />
          );
        } else {
          // An added facility pays only with a card the company already has
          // on file — never the new-card form ("No payment method on file"
          // when there's none).
          body =
            facility && token ? (
              <FacilityPaymentStep
                token={token}
                onPaid={() => setAdvancedTo('forms')}
                onBack={() => setFacilityView('billing')}
              />
            ) : (
              newCardStep
            );
        }
        break;
      }

      case 'PENDING_FORMS':
        title = 'A few more details';
        hideTitle = true;
        compact = false;
        body = (
          // `min-h-0 flex-1` (not `h-full`) — the card around this is now a
          // plain `flex-col` (2026-10-14 fix), so this is what actually
          // claims "the rest of the card's height" to hand down to
          // ProductInfoStep's own internal scroll region, the same role
          // `h-screen`/`flex-1` plays at every ancestor above it.
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <ProductInfoStep
              backendProductIds={packageDone ? resumeBackendProductIds : info.backendProductIds}
              // Autofills tagged fields (CONTACT_EMAIL etc.) from what this
              // person already gave at Step 1 — previously omitted here (see
              // ProductInfoStep's own doc comment), which is exactly why
              // reopening the resume link showed every field blank.
              company={{
                companyMode: 'new',
                name: info.companyName,
                clientName: info.clientName ?? '',
                clientEmail: info.clientEmail ?? '',
                contactName: info.contactName ?? '',
                contactEmail: info.contactEmail ?? '',
                contactPhone: info.contactPhone ?? '',
              }}
              billing={{ billingEmail: info.billingEmail ?? '' }}
              onSubmit={async (formResponses) => {
                try {
                  const result = await submitForms({ customerId: info.customerId, formResponses }).unwrap();
                  setAdvancedTo(result.status);
                } catch (err) {
                  const parsed = parseApiError(err, 'Failed to save form responses.');
                  dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
                }
              }}
            />
          </div>
        );
        break;

      case 'PENDING_ACTIVATION':
        title = 'Thank You For Submitting the Form';
        body = (
          <div className="text-center">
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400 sm:mb-4 sm:h-14 sm:w-14">
              <CheckCircle2 className="h-7 w-7 sm:h-8 sm:w-8" />
            </div>
          </div>
        );
        break;

      case 'ACTIVE':
        title = 'Your account is active';
        body = (
          <div className="text-center">
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400 sm:mb-4 sm:h-14 sm:w-14">
              <CheckCircle2 className="h-7 w-7 sm:h-8 sm:w-8" />
            </div>
            <p className="text-sm text-muted-foreground">There&apos;s nothing left to do — your account is already active.</p>
            <Button asChild className="mt-5 sm:mt-6">
              <Link to="/login">Go to Login</Link>
            </Button>
          </div>
        );
        break;

      default:
        body = null;
    }
  }

  return (
    <>
      {/* Same scoped theme root as ExternalRegistrationPage (see its comment
          for why this div, not <body>, carries bg/text color and `dark`, and
          why it's its own scroll region). */}
      <div className={cn('client-ops-theme h-viewport overflow-hidden bg-background text-foreground', isDark && 'dark')}>
        <ClientOpsShell isDark={isDark} onToggleDark={toggleDark} hideStepList compact={compact}>
          {hideTitle ? (
            subtitle ? <p className="mb-3 shrink-0 text-xs text-muted-foreground sm:mb-4 sm:text-sm">{subtitle}</p> : null
          ) : (
            <div className="mb-4 shrink-0 sm:mb-6">
              <p className="text-[11px] font-bold uppercase tracking-wider text-primary sm:text-xs">
                Continue onboarding
              </p>
              <h1 className="client-ops-heading mt-1 text-xl font-bold text-foreground sm:text-2xl">{title}</h1>
              {subtitle ? <p className="mt-1 text-[13px] text-muted-foreground sm:text-sm">{subtitle}</p> : null}
            </div>
          )}
          {body}
        </ClientOpsShell>
      </div>
      <ToastRegion />
    </>
  );
}
