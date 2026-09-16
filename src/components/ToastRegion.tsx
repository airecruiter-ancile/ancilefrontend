import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import {
  selectToasts,
  toastDismissed,
  type Toast,
  type ToastVariant,
} from '@/features/ui/toastSlice';
import { cn } from '@/lib/utils';

/**
 * Global stack of ephemeral toasts — the one error/success surface for the
 * whole app, driven by `dispatch(toastPushed(...))` from anywhere. Mounted
 * once at AppShell.
 *
 * Rendered via a portal straight onto `document.body` rather than in place
 * in AppShell's tree — `position: fixed` is only guaranteed to anchor to
 * the viewport if no ancestor between it and <body> sets a transform,
 * filter, perspective, contain, or will-change:transform (any one of those
 * turns that ancestor into the containing block instead of the viewport,
 * which silently drags the toast along with page scrolling). The portal
 * makes that ancestor chain irrelevant.
 *
 * Anchored to the constant `--topbar-height` (index.css) rather than any
 * runtime-measured, page-specific offset — toasts only ever need to clear
 * TopBar itself (and the bell icon inside it), which is the same height on
 * every page, so there's no reason for this to depend on a specific page's
 * DOM measurement.
 */

const VARIANT_STYLES: Record<ToastVariant, string> = {
  success: 'border-green-200 bg-green-50 text-green-700',
  info: 'border-slate-200 bg-white text-slate-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  destructive: 'border-red-200 bg-red-50 text-red-700',
};

const VARIANT_ICON: Record<ToastVariant, React.ReactNode> = {
  success: <CheckCircle2 className="h-4 w-4" />,
  info: <Info className="h-4 w-4" />,
  warning: <AlertTriangle className="h-4 w-4" />,
  destructive: <AlertCircle className="h-4 w-4" />,
};

export function ToastRegion() {
  const toasts = useAppSelector(selectToasts);

  return createPortal(
    <div
      className="pointer-events-none fixed right-4 z-[400] flex w-full max-w-sm flex-col gap-2"
      style={{ top: 'calc(var(--topbar-height) + 1rem)' }}
      role="region"
      aria-label="Notifications"
    >
      {toasts.map((t) => (
        <ToastPill key={t.id} toast={t} />
      ))}
    </div>,
    document.body,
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
    <div
      role="alert"
      className={cn(
        'pointer-events-auto relative flex animate-in items-start gap-3 overflow-hidden rounded-lg border px-4 py-3 text-sm shadow-lg fade-in slide-in-from-right-8 duration-300',
        VARIANT_STYLES[toast.variant],
      )}
    >
      <span className="mt-0.5 shrink-0" aria-hidden>
        {VARIANT_ICON[toast.variant]}
      </span>
      <span className="flex-1">{toast.message}</span>
      <button
        type="button"
        onClick={() => dispatch(toastDismissed(toast.id))}
        aria-label="Dismiss"
        className="shrink-0 rounded p-0.5 transition-colors hover:bg-black/5"
      >
        <X className="h-4 w-4" />
      </button>
      <div
        className="absolute inset-x-0 bottom-0 h-[3px] bg-current opacity-55"
        style={{ transformOrigin: 'left', animation: `toast-countdown-bar ${toast.durationMs}ms linear forwards` }}
      />
    </div>
  );
}
