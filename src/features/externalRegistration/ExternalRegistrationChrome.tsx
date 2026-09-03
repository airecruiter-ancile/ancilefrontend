import { cn } from '@/lib/utils';

import { EXTERNAL_STEPS, type ExternalStepKey } from './types';

/**
 * Dark-header / progress-bar / white-card chrome for the public
 * registration flow — a distinct visual language from the internal
 * onboarding wizard's Card+Stepper chrome, matching the approved design and
 * echoing LoginPage.tsx's slate-900/sky-400 branding (this flow and the
 * login page are the only two public-facing screens in the app).
 */
export function ExternalRegistrationChrome({
  currentStep,
  title,
  subtitle,
  children,
}: {
  currentStep: ExternalStepKey | 'complete';
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const currentIndex = EXTERNAL_STEPS.findIndex((s) => s.key === currentStep);

  return (
    // h-screen + overflow-y-auto (not min-h-screen) because index.css sets
    // `html, body, #root { height: 100%; overflow: hidden }` for the
    // internal dashboard shell's own scroll container — that rule applies
    // globally, so this public page needs its own scrollable region or a
    // form taller than the viewport (e.g. Company Details) just gets
    // clipped with no way to reach the rest of it. items-start (not
    // items-center) so a tall step opens at its own top instead of
    // centered with its top half already scrolled past.
    <div className="flex h-screen items-start justify-center overflow-y-auto bg-slate-50 p-4 py-8">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-slate-200">
        <div className="bg-slate-900 px-8 py-8 text-white">
          <div className="text-xs font-semibold uppercase tracking-widest text-sky-400">
            Ancile · Business Manager
          </div>
          <h1 className="mt-3 text-3xl font-bold">{title}</h1>
          <p className="mt-2 text-sm text-slate-300">{subtitle}</p>
        </div>

        {currentIndex >= 0 ? (
          <div className="flex gap-1.5 px-8 pt-6">
            {EXTERNAL_STEPS.map((step, idx) => (
              <div
                key={step.key}
                className={cn(
                  'h-1.5 flex-1 rounded-full',
                  idx < currentIndex ? 'bg-emerald-500' : idx === currentIndex ? 'bg-primary' : 'bg-slate-200',
                )}
              />
            ))}
          </div>
        ) : null}

        <div className="space-y-6 px-8 py-8">{children}</div>
      </div>
    </div>
  );
}
