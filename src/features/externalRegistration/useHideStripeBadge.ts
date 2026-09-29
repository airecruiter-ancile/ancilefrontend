import { useEffect } from 'react';

/**
 * Stripe injects a fixed-position "Powered by Stripe" badge iframe into
 * <body> as soon as `loadStripe()` resolves — every step here imports its
 * own `stripePromise = loadStripe(...)` at module scope (GuestPaymentStep,
 * PaymentStep), so Stripe.js initializes the moment the registration page
 * loads, well before the registrant ever reaches the Payment step. Called
 * once from `ClientOpsShell` (not per-step) so the badge stays hidden across
 * every step of the flow, not just while a payment form happens to be
 * mounted. Verbatim copy of the internal onboarding wizard's own
 * `useHideStripeBadge` (PaymentStep.tsx) — kept here rather than shared
 * cross-feature since both are small, self-contained, and this feature has
 * no existing shared-hooks module to put it in.
 */
export function useHideStripeBadge() {
  useEffect(() => {
    const hide = (node: Element) => {
      if (
        node instanceof HTMLIFrameElement &&
        (node.name?.includes('privateStripe') || node.src?.includes('stripe')) &&
        (node.style.position === 'fixed' || node.getAttribute('style')?.includes('fixed'))
      ) {
        (node as HTMLElement).style.setProperty('display', 'none', 'important');
      }
    };
    document.querySelectorAll('body > iframe').forEach(hide);
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        m.addedNodes.forEach((n) => {
          if (n instanceof Element) hide(n);
        });
      }
    });
    observer.observe(document.body, { childList: true });
    return () => observer.disconnect();
  }, []);
}
