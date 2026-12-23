import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DirectoryClientStatusBadge } from './StatusBadge';

// 2026-12-23: the Clients list and the client page show one status — still
// onboarding: its stage (a self-registered client is switched off until it
// pays, so "off" there isn't "deactivated"); onboarding done: Active /
// Inactive by the client's own switch.

describe('DirectoryClientStatusBadge', () => {
  it('still onboarding: its stage, even while the client is switched off (unpaid self-registration)', () => {
    const { container } = render(
      <DirectoryClientStatusBadge status="inactive" onboardingStatus="DRAFT" />,
    );
    expect(container.textContent).toBe('Draft');
  });

  it('onboarding done and deactivated: Inactive', () => {
    const { container } = render(
      <DirectoryClientStatusBadge status="inactive" onboardingStatus="ACTIVE" />,
    );
    expect(container.textContent).toBe('Inactive');
  });

  it('onboarding done and switched on, or no onboarding at all: Active', () => {
    const done = render(<DirectoryClientStatusBadge status="active" onboardingStatus="ACTIVE" />);
    expect(done.container.textContent).toBe('Active');
    const none = render(<DirectoryClientStatusBadge status="active" onboardingStatus={null} />);
    expect(none.container.textContent).toBe('Active');
  });
});
