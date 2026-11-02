import { loadStripe, type Stripe } from '@stripe/stripe-js';

let stripePromise: Promise<Stripe | null> | null = null;

/**
 * Stripe.js, loaded once with the publishable key the backend is using
 * right now (GET /public/stripe-config) — the keys can be changed from
 * Settings without a frontend rebuild, and a publishable key from a
 * different mode/account than the backend's secret key breaks every
 * payment. Falls back to the build-time VITE_STRIPE_PUBLISHABLE_KEY if the
 * endpoint can't be reached.
 */
export function getStripePromise(): Promise<Stripe | null> {
  stripePromise ??= (async () => {
    let key = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY as string | undefined;
    try {
      const base = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
      const res = await fetch(`${base}/public/stripe-config`);
      if (res.ok) {
        const body = (await res.json()) as { data?: { publishableKey?: string } };
        key = body.data?.publishableKey ?? key;
      }
    } catch {
      // Network hiccup — the build-time key is still the best guess.
    }
    return key ? loadStripe(key) : null;
  })();
  return stripePromise;
}
