import type { StripeMode, StripeModeFilter } from '@/types/domain';

const LABEL: Record<StripeModeFilter, string> = {
  live: 'Live Stripe',
  test: 'Test Stripe',
  all: 'All Stripe modes',
};

/** The Stripe mode filter's option text — the mode of the Stripe key in use is marked. */
export function stripeModeOptionLabel(mode: StripeModeFilter, active: StripeMode): string {
  return mode === active ? `${LABEL[mode]} (active)` : LABEL[mode];
}
