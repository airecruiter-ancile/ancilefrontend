import { ClientOpsHeader } from './ClientOpsHeader';
import { ClientOpsStepList } from './ClientOpsStepList';
// Imported here (not just by ExternalRegistrationPage) because every page
// that renders this shell needs the scoped theme — ClientResumePage is a
// separate lazy route and can be the very first thing a visitor loads.
import './clientOpsTheme.css';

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
  currentStepIndex?: number;
  completedSteps?: readonly string[];
  onStepClick?: (step: string) => void;
  /** True once registration is complete — mirrors ExternalRegistrationPage's
   * `isComplete ? null : <stepper>` guard: no step list/sidebar copy once
   * there's nothing left to navigate. */
  hideStepList?: boolean;
  children: React.ReactNode;
}

/**
 * Page-level layout for the "Client Operations" branded look — owns the
 * header, the "STEP X OF N" sidebar copy, the step list, the "Need
 * assistance?" box, and the card that holds the active step's own content
 * (passed as `children`). Does not own any per-step content/copy itself —
 * steps 2-5 keep rendering their current visuals inside the card this
 * round; only Company (CompanyDetailsStep.tsx) has its own matching
 * eyebrow/heading/badge for now.
 */
export function ClientOpsShell({
  isDark,
  onToggleDark,
  steps = [],
  currentStep = '',
  currentStepIndex = 0,
  completedSteps = [],
  onStepClick = () => {},
  hideStepList,
  children,
}: ClientOpsShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <ClientOpsHeader isDark={isDark} onToggleDark={onToggleDark} />

      <div className="mx-auto w-full max-w-6xl flex-1 px-4 pb-4 pt-2 sm:px-6 sm:py-8 lg:px-8">
        {hideStepList ? (
          <div className="relative mx-auto max-w-2xl rounded-2xl bg-card p-4 shadow-sm sm:p-8">{children}</div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2 sm:gap-8 lg:grid-cols-[320px_1fr]">
              <div className="flex flex-col gap-2 sm:gap-6">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-primary sm:text-xs">
                    Step {currentStepIndex + 1} of {steps.length}
                  </p>
                  <h1 className="client-ops-heading mt-1 text-xl font-bold text-foreground sm:text-3xl">Set up your client</h1>
                  <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                    Complete each section to create a secure account.
                  </p>
                </div>

                <ClientOpsStepList
                  steps={steps}
                  currentStep={currentStep}
                  completedSteps={completedSteps}
                  onStepClick={onStepClick}
                />

                <div className="hidden lg:block">
                  <NeedAssistanceBox />
                </div>
              </div>

              <div className="relative rounded-2xl bg-card p-4 shadow-sm sm:p-8">{children}</div>
            </div>

            <div className="mt-4 sm:mt-6 lg:hidden">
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
