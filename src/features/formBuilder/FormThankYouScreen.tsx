import { CheckCircle2 } from 'lucide-react';

import { Button } from '@/components/ui/button';

// Emerald-500 — matches SuccessStep.tsx's original hardcoded accent, used
// here as the fallback when a template hasn't configured its own.
const DEFAULT_ACCENT = '#10b981';

function hexToRgb(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return '16,185,129';
  return `${parseInt(m[1]!, 16)},${parseInt(m[2]!, 16)},${parseInt(m[3]!, 16)}`;
}

interface FormThankYouScreenProps {
  heading?: string | null;
  message?: string | null;
  accentColor?: string | null;
  /** Omit to render without a Continue button (e.g. a static preview). */
  onContinue?: () => void;
  continueLabel?: string;
}

/**
 * A form template's configurable animated "thank you" screen — the same
 * two-beat reveal technique `SuccessStep.tsx` (the whole-wizard completion
 * screen) already uses, parameterized by heading/message/accent instead of
 * that component's hardcoded emerald copy. Used both as the Form Builder's
 * live appearance preview and as the real post-submit overlay.
 */
export function FormThankYouScreen({
  heading,
  message,
  accentColor,
  onContinue,
  continueLabel = 'Continue',
}: FormThankYouScreenProps) {
  const accent = accentColor || DEFAULT_ACCENT;
  const rgb = hexToRgb(accent);

  return (
    <div className="mx-auto max-w-lg py-8 text-center">
      <div className="relative mx-auto mb-4 grid h-14 w-14 place-items-center">
        <span
          className="absolute -inset-4 rounded-full animate-pulse"
          style={{
            background: `radial-gradient(circle, rgba(${rgb},0.35) 0%, rgba(${rgb},0.16) 55%, rgba(${rgb},0) 75%)`,
          }}
        />
        <div
          className="relative grid h-14 w-14 place-items-center rounded-full animate-in zoom-in-50 duration-500"
          style={{ backgroundColor: `rgba(${rgb},0.12)`, color: accent }}
        >
          <CheckCircle2 className="h-8 w-8 animate-in zoom-in-50 fade-in duration-300 delay-200 fill-mode-both" />
        </div>
      </div>
      <h2 className="text-xl font-semibold animate-in fade-in slide-in-from-bottom-2 duration-500 delay-300 fill-mode-both">
        {heading || 'Thank you!'}
      </h2>
      <p className="mt-2 text-sm text-muted-foreground animate-in fade-in slide-in-from-bottom-2 duration-500 delay-300 fill-mode-both">
        {message || 'Your responses have been submitted.'}
      </p>
      {onContinue && (
        <div className="mt-6">
          <Button type="button" onClick={onContinue} style={{ backgroundColor: accent }}>
            {continueLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
