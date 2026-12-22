import { useRef } from 'react';

import { useResetScrollOnResize } from '@/lib/useResetScrollOnResize';
import { cn } from '@/lib/utils';

import { ClientOpsHeader } from './ClientOpsHeader';
import { ClientOpsStepList } from './ClientOpsStepList';
// Imported here (not just by ExternalRegistrationPage) because every page
// that renders this shell needs the scoped theme — ClientResumePage is a
// separate lazy route and can be the very first thing a visitor loads.
import './clientOpsTheme.css';
import { useHideStripeBadge } from './useHideStripeBadge';

interface ClientOpsStep {
  key: string;
  label: string;
}

interface ClientOpsShellProps {
  isDark: boolean;
  onToggleDark: () => void;
  // The step-list props are only needed when the step list is shown — a
  // page with `hideStepList` (registration complete, or the resume-link
  // page, which has no steps at all) omits them.
  steps?: readonly ClientOpsStep[];
  currentStep?: string;
  completedSteps?: readonly string[];
  onStepClick?: (step: string) => void;
  /** Steps that are visited/"done" but must not be clickable right now —
   * e.g. every step up to and including Payment, once payment has actually
   * succeeded. Passed straight through to ClientOpsStepList. */
  disabledSteps?: readonly string[];
  /** True once registration is complete — mirrors ExternalRegistrationPage's
   * `isComplete ? null : <stepper>` guard: no step list/sidebar copy once
   * there's nothing left to navigate. */
  hideStepList?: boolean;
  /** Only meaningful alongside `hideStepList` — a plain icon+message state
   * (link invalid, loading, "thanks — almost there", account active) has no
   * reason to stretch the card to the full viewport height the way a real
   * step's content (a scrollable form/package list) needs to. Sizes the
   * card to its own content instead of `h-screen`/`flex-1` (2026-10-15,
   * found live: a short "Thank You" message left a large empty card below
   * it). Ignored (card keeps filling the viewport) when `hideStepList` is
   * false, or when a `hideStepList` page's own content genuinely does need
   * full height (e.g. ClientResumePage's own package-selection sub-steps,
   * which pass `compact={false}`/omit it). */
  compact?: boolean;
  /** With the step list shown: size the card to its content (a short form
   * like Company details) instead of stretching it to the full height —
   * still capped at the available height, scrolling beyond that. Steps with
   * long lists (packages, forms) leave it off so their footer stays pinned. */
  fitContent?: boolean;
  children: React.ReactNode;
}

// Sidebar heading (2026-09-29) — replaced a static "Set up your client" that
// never changed and just duplicated whichever step's own heading was
// already showing in the card. This is deliberately NOT a per-step label
// (that would still duplicate the card's own eyebrow text) — instead a
// short, encouraging line tied to *progress*, which the card's own copy
// never expresses. Scaled by position rather than hardcoded to 5 steps, so
// it keeps working if a step is ever added/removed.
const PROGRESS_ENCOURAGEMENT = [
  "Let's get started",
  "You're making progress",
  'More than halfway there',
  'Almost done',
  'Last step!',
] as const;

function progressEncouragement(stepIndex: number, totalSteps: number): string {
  if (totalSteps <= 1) return PROGRESS_ENCOURAGEMENT[0];
  const ratio = Math.max(0, stepIndex) / (totalSteps - 1);
  const bucket = Math.round(ratio * (PROGRESS_ENCOURAGEMENT.length - 1));
  return PROGRESS_ENCOURAGEMENT[bucket];
}

/**
 * Page-level layout for the "Client Operations" branded look — owns the
 * header, the sidebar's progress heading, the step list, the "Need
 * assistance?" box, and the card that holds the active step's own content
 * (passed as `children`). Does not own any per-step content/copy itself —
 * every step (CompanyDetailsStep.tsx, SelectPackageStep.tsx,
 * BillingDetailsStep.tsx, GuestPaymentStep.tsx, ProductInfoStep.tsx) renders
 * its own eyebrow/heading/description inside the card. Also hides Stripe's
 * floating "Powered by Stripe" badge (`useHideStripeBadge`) at this shared
 * level, not per-step — every step's own `stripePromise = loadStripe(...)`
 * is created at module scope, so Stripe.js (and its badge) initializes the
 * moment the page loads, well before the registrant ever reaches Payment.
 */
export function ClientOpsShell({
  isDark,
  onToggleDark,
  steps = [],
  currentStep = '',
  completedSteps = [],
  onStepClick = () => {},
  disabledSteps,
  hideStepList,
  compact = false,
  fitContent = false,
  children,
}: ClientOpsShellProps) {
  const stepIndex = steps.findIndex((s) => s.key === currentStep);
  useHideStripeBadge();
  // Each step also resets its own inner `overflow-y-auto` region
  // (useResetScrollOnResize calls inside CompanyDetailsStep/SelectPackageStep/
  // etc.), but the card region below is a SEPARATE scrolling box wrapping
  // the whole step — its own scrollTop persists across a resize
  // independently of the step's inner one, so it needs its own reset too.
  const cardScrollRef = useRef<HTMLDivElement>(null);
  useResetScrollOnResize(cardScrollRef);

  return (
    // `h-screen` (not `min-h-screen`) — the header and sidebar (step list +
    // Need assistance box) stay fixed/always visible; only the card scrolls
    // internally (below). Previously the whole page — header, sidebar, AND
    // the card's own list of packages — scrolled together as one long flow,
    // so reaching Back/Continue on a long package list meant scrolling past
    // the header and step tracker too, not just the packages themselves.
    <div className="flex h-viewport flex-col bg-background">
      <ClientOpsHeader isDark={isDark} onToggleDark={onToggleDark} />

      <div className="mx-auto flex w-full min-h-0 flex-1 max-w-6xl flex-col px-4 pb-4 pt-2 sm:px-6 sm:py-8 lg:px-8">
        {hideStepList ? (
          // The card itself does NOT scroll (`overflow-hidden`, not
          // `overflow-y-auto`) — `children` here is a flat list (a title/
          // subtitle block, then the step body), not one single full-height
          // element, so making the CARD scroll just produced a second,
          // redundant scrollbar wrapping the step's own already-correct
          // internal one (ProductInfoStep's `h-full flex-col` region with
          // its own `overflow-y-auto` field list + fixed footer) — found
          // live, 2026-10-14. `min-h-0 flex-1` on the step body wrapper
          // below is what actually gives that inner region a bounded height
          // to fill, same role `h-screen` plays at the page root.
          <div
            className={cn(
              'relative mx-auto w-full max-w-2xl overflow-hidden rounded-2xl bg-card p-4 shadow-sm sm:p-8',
              compact ? 'self-center' : 'flex min-h-0 flex-1 flex-col',
            )}
          >
            {children}
          </div>
        ) : (
          <>
            <div className="flex min-h-0 flex-1 flex-col gap-2 sm:gap-8 lg:flex-row">
              <div className="flex shrink-0 flex-col gap-2 sm:gap-6 lg:w-[320px]">
                <h1 className="client-ops-heading text-lg font-bold text-foreground sm:text-2xl">
                  {progressEncouragement(stepIndex, steps.length)}
                </h1>

                <ClientOpsStepList
                  steps={steps}
                  currentStep={currentStep}
                  completedSteps={completedSteps}
                  onStepClick={onStepClick}
                  disabledSteps={disabledSteps}
                />

                <div className="hidden lg:block">
                  <NeedAssistanceBox />
                </div>
              </div>

              <div
                ref={cardScrollRef}
                className={cn(
                  'relative min-h-0 min-w-0 overflow-y-auto rounded-2xl bg-card p-4 shadow-sm sm:p-8',
                  // Desktop (row): full width, height follows content. Phone
                  // (column): full width, height follows content.
                  fitContent ? 'max-h-full flex-none lg:flex-1 lg:self-start' : 'flex-1',
                )}
              >
                {children}
              </div>
            </div>

            <div className="mt-4 shrink-0 sm:mt-6 lg:hidden">
              <NeedAssistanceBox />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function NeedAssistanceBox() {
  return (
    <div className="rounded-xl border border-border bg-accent/50 p-3 sm:p-4">
      <p className="text-sm font-bold text-primary">Need assistance?</p>
      <p className="mt-1 text-xs text-muted-foreground">Contact your account team for registration support.</p>
    </div>
  );
}
