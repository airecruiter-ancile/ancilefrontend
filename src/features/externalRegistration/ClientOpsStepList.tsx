import { cn } from '@/lib/utils';

interface ClientOpsStep {
  key: string;
  label: string;
}

interface ClientOpsStepListProps {
  steps: readonly ClientOpsStep[];
  currentStep: string;
  completedSteps: readonly string[];
  onStepClick: (step: string) => void;
  disabledSteps?: readonly string[];
}

// Placeholder copy, one line each — easy to tweak per-step later without
// touching the shared EXTERNAL_STEPS list (which only carries the short
// label used elsewhere, e.g. the draft-restore toast).
const STEP_SUBTITLES: Record<string, string> = {
  company: 'Organization details',
  package: 'Select services',
  billing: 'Billing information',
  payment: 'Payment method',
  forms: 'Additional details',
};

/**
 * "Client Operations" branded step list for the external registration
 * flow only — replaces WizardStepper for this page (WizardStepper.tsx
 * itself is untouched; the internal admin wizard keeps using it). Mirrors
 * WizardStepper's click-to-revisit rule (`isDone && !isActive` is
 * clickable) so goToStep navigation keeps working unchanged.
 *
 * Two render branches sharing one per-step state computation: a vertical
 * list (desktop, `lg:` and up) and a condensed horizontal strip
 * (tablet/mobile) — different enough in shape (full title+subtitle row vs.
 * a compact badge+short-label) that one reflowing layout would need
 * fragile conditional truncation, so each is its own simple branch instead.
 */
export function ClientOpsStepList({
  steps,
  currentStep,
  completedSteps,
  onStepClick,
  disabledSteps = [],
}: ClientOpsStepListProps) {
  const doneSet = new Set(completedSteps);
  const disabledSet = new Set(disabledSteps);

  const stepStates = steps.map((step, i) => {
    const isDone = doneSet.has(step.key);
    const isActive = step.key === currentStep;
    const isClickable = isDone && !isActive && !disabledSet.has(step.key);
    return { step, index: i, isDone, isActive, isClickable };
  });

  return (
    <nav aria-label="Onboarding progress">
      {/* Vertical — desktop */}
      <ol className="hidden flex-col gap-2 lg:flex">
        {stepStates.map(({ step, index, isDone, isActive, isClickable }) => (
          <li key={step.key}>
            <StepRow
              badge={String(index + 1).padStart(2, '0')}
              title={step.label}
              subtitle={STEP_SUBTITLES[step.key]}
              isActive={isActive}
              isDone={isDone}
              isClickable={isClickable}
              onClick={() => onStepClick(step.key)}
            />
          </li>
        ))}
      </ol>

      {/* Horizontal, condensed — tablet/mobile */}
      <ol className="scrollbar-hide flex gap-1.5 overflow-x-auto rounded-xl border border-border bg-card p-2 sm:gap-2 sm:p-3 lg:hidden">
        {stepStates.map(({ step, index, isDone, isActive, isClickable }) => (
          <li key={step.key} className="min-w-[56px] flex-1">
            <StepBadgeCompact
              badge={String(index + 1).padStart(2, '0')}
              title={step.label}
              isActive={isActive}
              isDone={isDone}
              isClickable={isClickable}
              onClick={() => onStepClick(step.key)}
            />
          </li>
        ))}
      </ol>
    </nav>
  );
}

interface StepVisualProps {
  badge: string;
  title: string;
  isActive: boolean;
  isDone: boolean;
  isClickable: boolean;
  onClick: () => void;
}

function StepRow({ badge, title, subtitle, isActive, isDone, isClickable, onClick }: StepVisualProps & { subtitle?: string }) {
  const Comp = isClickable ? 'button' : 'div';
  return (
    <Comp
      type={isClickable ? 'button' : undefined}
      onClick={isClickable ? onClick : undefined}
      aria-current={isActive ? 'step' : undefined}
      className={cn(
        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
        isActive ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground',
        isClickable && 'cursor-pointer hover:bg-accent',
      )}
    >
      <span
        className={cn(
          'grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-bold',
          isActive
            ? 'bg-primary-foreground/20 text-primary-foreground'
            : isDone
              ? 'border border-primary text-primary'
              : 'border border-border text-muted-foreground',
        )}
      >
        {badge}
      </span>
      <span className="flex flex-col">
        <span className="text-sm font-semibold leading-tight">{title}</span>
        {subtitle ? (
          <span className={cn('text-xs leading-tight', isActive ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
            {subtitle}
          </span>
        ) : null}
      </span>
    </Comp>
  );
}

function StepBadgeCompact({ badge, title, isActive, isDone, isClickable, onClick }: StepVisualProps) {
  const Comp = isClickable ? 'button' : 'div';
  return (
    <Comp
      type={isClickable ? 'button' : undefined}
      onClick={isClickable ? onClick : undefined}
      aria-current={isActive ? 'step' : undefined}
      className={cn('flex w-full flex-col items-center gap-1', isClickable && 'cursor-pointer')}
    >
      <span
        className={cn(
          'grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold sm:h-8 sm:w-8',
          isActive
            ? 'bg-primary text-primary-foreground'
            : isDone
              ? 'border border-primary text-primary'
              : 'border border-border text-muted-foreground',
        )}
      >
        {badge}
      </span>
      <span
        className={cn(
          'truncate text-[10px] font-medium leading-tight sm:text-[11px]',
          isActive ? 'text-primary' : 'text-muted-foreground',
        )}
      >
        {title}
      </span>
    </Comp>
  );
}
