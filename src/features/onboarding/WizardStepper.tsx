import { Check } from 'lucide-react';
import { Fragment } from 'react';

import { cn } from '@/lib/utils';

import { WIZARD_STEPS, type WizardStepKey } from './types';

interface WizardStepperProps {
  currentStep: WizardStepKey;
  completedSteps: readonly WizardStepKey[];
}

/**
 * Horizontal stepper. Circles show step index, or a check when completed.
 * Connectors between circles turn green once the pair is done. Accessible via
 * an ordered list + explicit `aria-current` on the active step.
 */
export function WizardStepper({
  currentStep,
  completedSteps,
}: WizardStepperProps) {
  const currentIndex = WIZARD_STEPS.findIndex((s) => s.key === currentStep);
  const doneSet = new Set(completedSteps);

  return (
    <ol
      className="mb-8 flex items-start gap-0 overflow-x-auto"
      aria-label="Onboarding progress"
    >
      {WIZARD_STEPS.map((step, i) => {
        const isDone = doneSet.has(step.key);
        const isActive = step.key === currentStep;
        const isFutureConnector = i < WIZARD_STEPS.length - 1;
        const nextDone = isFutureConnector && doneSet.has(step.key);

        return (
          <Fragment key={step.key}>
            <li
              className="flex min-w-[80px] flex-1 flex-col items-center gap-1.5"
              aria-current={isActive ? 'step' : undefined}
            >
              <div
                className={cn(
                  'grid h-8 w-8 place-items-center rounded-full text-xs font-bold transition-colors',
                  isDone && 'bg-emerald-600 text-white',
                  isActive && !isDone && 'bg-primary text-primary-foreground',
                  !isDone && !isActive && 'bg-muted text-muted-foreground',
                )}
              >
                {isDone ? <Check className="h-4 w-4" /> : i + 1}
              </div>
              <div
                className={cn(
                  'text-[11px] font-semibold text-center leading-tight',
                  isActive && 'text-primary',
                  isDone && 'text-emerald-700',
                  !isActive && !isDone && 'text-muted-foreground',
                )}
              >
                {step.label}
              </div>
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
