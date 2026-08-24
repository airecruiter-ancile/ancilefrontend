import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { useEffect } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import {
  selectToasts,
  toastDismissed,
  type Toast,
  type ToastVariant,
} from '@/features/ui/toastSlice';
import { cn } from '@/lib/utils';

/**
 * Global stack of ephemeral toasts. Mounted once at the AppShell.
 * Each toast auto-dismisses after its `durationMs` window; clicking the
 * pill dismisses it early.
 */

const VARIANT_STYLES: Record<ToastVariant, string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  info: 'border-slate-200 bg-white text-slate-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  destructive: 'border-red-200 bg-red-50 text-red-900',
};

const VARIANT_ICON: Record<ToastVariant, React.ReactNode> = {
  success: <CheckCircle2 className="h-4 w-4 text-emerald-600" />,
  info: <Info className="h-4 w-4 text-slate-500" />,
  warning: <AlertTriangle className="h-4 w-4 text-amber-600" />,
  destructive: <XCircle className="h-4 w-4 text-red-600" />,
};

export function ToastRegion() {
  const toasts = useAppSelector(selectToasts);

  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-full max-w-sm flex-col gap-2"
      role="region"
      aria-label="Notifications"
    >
      {toasts.map((t) => (
        <ToastPill key={t.id} toast={t} />
      ))}
    </div>
  );
}

function ToastPill({ toast }: { toast: Toast }) {
  const dispatch = useAppDispatch();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      dispatch(toastDismissed(toast.id));
    }, toast.durationMs);
    return () => window.clearTimeout(timer);
  }, [dispatch, toast.durationMs, toast.id]);

  return (
    <button
      type="button"
      onClick={() => dispatch(toastDismissed(toast.id))}
      className={cn(
        'pointer-events-auto flex items-start gap-3 rounded-lg border px-4 py-3 text-left text-sm shadow-lg transition hover:shadow-xl',
        VARIANT_STYLES[toast.variant],
      )}
      aria-live="polite"
    >
      <span className="mt-0.5 shrink-0" aria-hidden>
        {VARIANT_ICON[toast.variant]}
      </span>
      <span className="flex-1">{toast.message}</span>
    </button>
  );
}
