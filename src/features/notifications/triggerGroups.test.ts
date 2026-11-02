import { describe, expect, it } from 'vitest';

import { groupTriggers } from './triggerGroups';

const t = (event: string, description = event) => ({ event, description, enabled: true });

describe('groupTriggers', () => {
  it('groups by area in a fixed order and puts subscription triggers in lifecycle order', () => {
    const groups = groupTriggers([
      t('staff.suspended'),
      t('subscription.resumed'),
      t('user.invitation.sent'),
      t('subscription.created'),
      t('tenant.status_changed'),
      t('subscription.upgraded'),
      t('payment.failed'),
      t('something.new'),
    ]);

    expect(groups.map((g) => g.label)).toEqual([
      'Subscriptions',
      'Billing & payments',
      'Clients & companies',
      'Users',
      'Administration',
      'Other',
    ]);
    expect(groups[0]?.items.map((i) => i.event)).toEqual([
      'subscription.created',
      'subscription.upgraded',
      'subscription.resumed',
    ]);
  });
});
