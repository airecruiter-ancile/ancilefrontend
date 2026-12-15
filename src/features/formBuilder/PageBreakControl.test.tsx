import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PageBreakControl } from './PageBreakControl';

describe('PageBreakControl ("Start a new page here")', () => {
  it('by default the switch works: turning it on reports true', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<PageBreakControl checked={false} onChange={onChange} />);

    const toggle = screen.getByRole('switch', { name: 'Start a new page here' });
    expect(toggle).toBeEnabled();
    await user.click(toggle);

    expect(onChange).toHaveBeenCalledWith(true);
    expect(screen.getByText(/Splits a long form into pages/)).toBeInTheDocument();
  });

  it('at the top of the form: disabled and shown off, whatever is stored, with the reason', () => {
    render(<PageBreakControl checked onChange={vi.fn()} canStartPage={false} />);

    const toggle = screen.getByRole('switch', { name: 'Start a new page here' });
    expect(toggle).toBeDisabled();
    expect(toggle).not.toBeChecked();
    expect(
      screen.getByText(
        'This heading is at the top of the form, which is already page 1. Use this on a heading further down to start page 2.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Splits a long form into pages/)).not.toBeInTheDocument();
  });
});
