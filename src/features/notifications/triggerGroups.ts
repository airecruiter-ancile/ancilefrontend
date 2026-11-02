/**
 * Groups the Notifications page's trigger list by area (Subscriptions,
 * Billing, Clients…) from each trigger's eventKey prefix, so related
 * triggers sit together instead of in creation order.
 */

interface TriggerGroupDef {
  key: string;
  label: string;
  matches: (eventKey: string) => boolean;
}

const startsWithAny =
  (...prefixes: string[]) =>
  (eventKey: string): boolean =>
    prefixes.some((p) => eventKey.startsWith(p));

const GROUPS: TriggerGroupDef[] = [
  { key: 'subscriptions', label: 'Subscriptions', matches: startsWithAny('subscription.') },
  { key: 'billing', label: 'Billing & payments', matches: startsWithAny('payment.', 'invoice.', 'billing.') },
  { key: 'clients', label: 'Clients & companies', matches: startsWithAny('tenant.', 'client.', 'company.') },
  { key: 'users', label: 'Users', matches: startsWithAny('user.', 'client_user.') },
  { key: 'onboarding', label: 'Onboarding', matches: startsWithAny('registration.', 'onboarding.') },
  { key: 'usage', label: 'Usage', matches: startsWithAny('usage.') },
  {
    key: 'products',
    label: 'Products & forms',
    matches: startsWithAny('product.', 'form.', 'business_suite.'),
  },
  {
    key: 'admin',
    label: 'Administration',
    matches: startsWithAny('staff.', 'audit.', 'notification.', 'report.', 'settings.'),
  },
];

/** Lifecycle order inside the Subscriptions group; anything else sorts after, by name. */
const SUBSCRIPTION_ORDER = [
  'subscription.created',
  'subscription.upgraded',
  'subscription.downgrade_scheduled',
  'subscription.downgraded',
  'subscription.plan_changed',
  'subscription.pause_scheduled',
  'subscription.pause_finalized',
  'subscription.paused',
  'subscription.resumed',
  'subscription.cancellation_scheduled',
  'subscription.cancellation_rejected',
  'subscription.cancellation_finalized',
  'subscription.cancelled',
  'subscription.expiring_7d',
];

export interface TriggerGroup<T> {
  key: string;
  label: string;
  items: T[];
}

export function groupTriggers<T extends { event: string; description: string }>(
  triggers: T[],
): TriggerGroup<T>[] {
  const buckets = new Map<string, TriggerGroup<T>>();
  for (const trigger of triggers) {
    const def = GROUPS.find((g) => g.matches(trigger.event));
    const key = def?.key ?? 'other';
    if (!buckets.has(key)) {
      buckets.set(key, { key, label: def?.label ?? 'Other', items: [] });
    }
    buckets.get(key)?.items.push(trigger);
  }
  const rank = (event: string): number => {
    const i = SUBSCRIPTION_ORDER.indexOf(event);
    return i === -1 ? SUBSCRIPTION_ORDER.length : i;
  };
  for (const group of buckets.values()) {
    group.items.sort((a, b) => rank(a.event) - rank(b.event) || a.description.localeCompare(b.description));
  }
  const order = [...GROUPS.map((g) => g.key), 'other'];
  return [...buckets.values()].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}
