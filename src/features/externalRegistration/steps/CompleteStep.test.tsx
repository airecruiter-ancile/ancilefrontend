import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { CompleteStep } from './CompleteStep';

// 2026-12-20, found live: self-registration said "under review … within 1
// business day" although the forms submit had already activated the account.

describe('CompleteStep', () => {
  it('already activated: says the account is active', () => {
    render(<CompleteStep active />, { wrapper: MemoryRouter });

    expect(screen.getByText('Your account is active')).toBeInTheDocument();
    expect(screen.queryByText(/within 1 business day/)).not.toBeInTheDocument();
  });

  it('left for staff to activate: says it is under review', () => {
    render(<CompleteStep />, { wrapper: MemoryRouter });

    expect(screen.getByText('Registration Submitted')).toBeInTheDocument();
    expect(screen.getByText(/within 1 business day/)).toBeInTheDocument();
  });
});
