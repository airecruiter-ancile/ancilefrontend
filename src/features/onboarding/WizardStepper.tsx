import { Check } from 'lucide-react';
import { Fragment } from 'react';

import { cn } from '@/lib/utils';

export interface WizardStepMeta {
  key: string;
  label: string;
}

interface WizardStepperProps {
  /** 2026-09-15 — generalized from a hardcoded WIZARD_STEPS import so the
   * external self-registration wizard (EXTERNAL_STEPS, a different list)
   * can render this exact same stepper instead of a separate look-alike —
   * "exact same design," not just a visually similar copy. */
  steps: readonly WizardStepMeta[];
  currentStep: string;
  completedSteps: readonly string[];
  onStepClick: (step: string) => void;
  /** Completed steps that can no longer actually be revisited (e.g. the
   * internal wizard's Company/Package/Billing/Payment once a later step has
   * made them off-limits) — rendered as plain, non-interactive progress
   * indicators instead of clickable buttons, not merely disabled-but-clickable-
   * with-a-toast. Unused/empty for callers with no such concept (external
   * registration), where every completed step stays freely revisitable. */
  disabledSteps?: readonly string[];
}

/**
 * Horizontal stepper. Completed steps are clickable buttons so the user can
 * navigate back freely. Future steps are static (cannot be skipped forward).
 */
export function WizardStepper({
  steps,
  currentStep,
  completedSteps,
  onStepClick,
  disabledSteps = [],
}: WizardStepperProps) {
  const currentIndex = steps.findIndex((s) => s.key === currentStep);
  const doneSet = new Set(completedSteps);
  const disabledSet = new Set(disabledSteps);

  return (
    <ol
      // `overflow-x-auto` implicitly forces `overflow-y` to clip too (a
      // CSS rule: an axis left "visible" while the other is scrollable
      // gets coerced to `auto`) — the circles sit flush at the top
      // (items-start) with no room to spare, so the active circle's glow
      // (extends 12px past its own box) was getting clipped flat by that
      // implicit vertical clip. Padding gives it somewhere to bleed into
      // before it ever reaches the scrollport edge.
      className="flex items-start gap-0 overflow-x-auto px-3 pb-1 pt-3"
      aria-label="Onboarding progress"
    >
      {steps.map((step, i) => {
        const isDone = doneSet.has(step.key);
        const isActive = step.key === currentStep;
        const isClickable = isDone && !isActive && !disabledSet.has(step.key);
        const isFutureConnector = i < steps.length - 1;
        const nextDone = isFutureConnector && doneSet.has(step.key);

        // isActive always gets the glow ring, even once the step is also
        // marked done (you land back on a step you've already passed
        // through) — otherwise it renders identically to a completed,
        // not-current step, with no way to tell which one you're actually
        // on (the bug this fixes).
        const circle = isActive ? (
          <div className="relative flex h-8 w-8 items-center justify-center">
            {/* A radial-gradient background is always clipped to border-radius,
                so this is a mathematically perfect circle on every browser —
                unlike a stacked box-shadow blur, which can render slightly
                asymmetric depending on surrounding layout. */}
            <span
              className="absolute -inset-3 rounded-full animate-pulse"
              style={{
                background:
                  'radial-gradient(circle, rgba(37,99,235,0.55) 0%, rgba(37,99,235,0.28) 55%, rgba(37,99,235,0) 75%)',
              }}
            />
            <span
              className={cn(
                'relative grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold',
                isDone ? 'bg-emerald-600 text-white' : 'bg-primary text-primary-foreground',
              )}
            >
              {isDone ? <Check className="h-4 w-4" /> : i + 1}
            </span>
          </div>
        ) : (
          <div
            className={cn(
              'grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold transition-colors',
              isDone && 'bg-emerald-600 text-white',
              !isDone && !isActive && 'bg-muted text-muted-foreground',
            )}
          >
            {isDone ? <Check className="h-4 w-4" /> : i + 1}
          </div>
        );

        // isActive takes precedence over isDone here too — same reasoning
        // as the circle above (a step that's both current and done must
        // still read as "current," not fall back to the same green as any
        // other completed step).
        const label = (
          <div
            className={cn(
              'text-[11px] font-semibold text-center leading-tight',
              isActive ? 'text-primary' : isDone ? 'text-emerald-700' : 'text-muted-foreground',
            )}
          >
            {step.label}
          </div>
        );

        return (
          <Fragment key={step.key}>
            <li
              className="flex min-w-[80px] flex-1 flex-col items-center gap-1.5"
              aria-current={isActive ? 'step' : undefined}
            >
              {isClickable ? (
                <button
                  type="button"
                  onClick={() => onStepClick(step.key)}
                  className="flex flex-col items-center gap-1.5 cursor-pointer group"
                  aria-label={`Go back to ${step.label}`}
                >
                  <div className="group-hover:scale-110 transition-transform">
                    {circle}
                  </div>
                  {label}
                </button>
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  {circle}
                  {label}
                </div>
              )}
            </li>
            {isFutureConnector ? (
              <div
                aria-hidden
                className={cn(
                  'mt-4 h-0.5 flex-1',
                  nextDone || i < currentIndex ? 'bg-emerald-500' : 'bg-muted',
                )}
              />
            ) : null}
          </Fragment>
        );
      })}
    </ol>
  );
}
