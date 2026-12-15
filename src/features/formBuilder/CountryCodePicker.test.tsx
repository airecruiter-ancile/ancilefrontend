import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { CountryCodePicker } from './CountryCodePicker';

// Real Radix popovers cost 15–20 s per opening in jsdom here; see src/test/popoverDouble.tsx.
vi.mock('@/components/ui/popover', () => import('@/test/popoverDouble'));

let saved: string | null = null;

function Harness({ initial = null }: { initial?: string | null }) {
  const [code, setCode] = useState<string | null>(initial);
  saved = code;
  return (
    <CountryCodePicker
      id="fld-country-code"
      value={code}
      onChange={(next) => {
        saved = next;
        setCode(next);
      }}
    />
  );
}

const trigger = () => screen.getByRole('button', { name: /India|None|United/ });

describe('CountryCodePicker', () => {
  it('shows the chosen code, or None', () => {
    const { unmount } = render(<Harness initial="+91" />);
    expect(trigger()).toHaveTextContent('+91 India');
    unmount();

    render(<Harness />);
    expect(trigger()).toHaveTextContent('None (respondents type it if needed)');
  });

  it('"india" lists only +91 India; "91" + Enter selects it', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    fireEvent.click(trigger());
    const search = screen.getByRole('combobox');
    expect(search).toHaveFocus();
    expect(within(screen.getByRole('listbox')).getByRole('option', { name: /None/ })).toBeInTheDocument();

    await user.type(search, 'india');
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)).toEqual([
      '+91India',
    ]);

    await user.clear(search);
    await user.type(search, '91{Enter}');
    expect(saved).toBe('+91');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it('shows the no-match message for an unknown name', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    fireEvent.click(trigger());
    await user.type(screen.getByRole('combobox'), 'atlantis');

    expect(screen.getByText('No country or code matches “atlantis”.')).toBeInTheDocument();
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('keyboard: ↓ opens, ↑ / ↓ move the active option, Enter picks; ✓ marks the chosen code', async () => {
    const user = userEvent.setup();
    render(<Harness initial="+91" />);

    trigger().focus();
    await user.keyboard('{ArrowDown}');
    const search = screen.getByRole('combobox');
    const chosen = screen.getByRole('option', { selected: true });
    expect(chosen).toHaveTextContent('+91');
    expect(chosen).toHaveTextContent('✓');
    expect(search).toHaveAttribute('aria-activedescendant', chosen.id);

    await user.keyboard('{ArrowUp}{ArrowUp}{Enter}');
    expect(saved).toBe(null);
  });

  it('Escape closes and returns focus to the button; Tab closes', async () => {
    const user = userEvent.setup();
    render(<Harness initial="+44" />);

    fireEvent.click(trigger());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
    expect(saved).toBe('+44');

    fireEvent.click(trigger());
    await user.tab();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('a click on an option picks it', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    fireEvent.click(trigger());
    await user.click(screen.getByRole('option', { name: /Singapore/ }));

    expect(saved).toBe('+65');
  });
});
