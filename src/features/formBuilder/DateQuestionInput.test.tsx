import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DateQuestionInput } from './DateQuestionInput';

// Real Radix popovers cost 15–20 s per opening in jsdom here; see src/test/popoverDouble.tsx.
vi.mock('@/components/ui/popover', () => import('@/test/popoverDouble'));

let answer = '';

function Harness({ initial = '', disabled = false }: { initial?: string; disabled?: boolean }) {
  const [value, setValue] = useState(initial);
  answer = value;
  return (
    <>
      <DateQuestionInput
        id="dob"
        locale="en-US"
        value={value}
        onChange={(next) => {
          answer = next;
          setValue(next);
        }}
        disabled={disabled}
        aria-describedby="dob-help"
      />
      <button type="button" onClick={() => setValue('2001-07-04')}>
        Prefill
      </button>
    </>
  );
}

const box = () => screen.getByRole('textbox');
const calendarButton = () => screen.getByRole('button', { name: 'Choose date' });
// Radix popups open very slowly through userEvent's pointer simulation in
// this jsdom setup (see SubscriptionActionsMenu.test.tsx), so the calendar is
// opened with a plain click event; everything inside uses userEvent.
const openCalendar = () => fireEvent.click(calendarButton());

describe('DateQuestionInput', () => {
  it('Year → page back → 1988 goes straight to the days; picking a day sets the answer and closes', async () => {
    const user = userEvent.setup();
    render(<Harness initial="1995-12-10" />);

    openCalendar();
    const dialog = screen.getByRole('dialog', { name: 'Choose a date' });
    expect(calendarButton()).toHaveAttribute('aria-expanded', 'true');

    await user.click(within(dialog).getByRole('button', { name: '1995' }));
    expect(within(dialog).getByRole('option', { name: '1995' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Previous 12 years' }));
    await user.click(within(dialog).getByRole('option', { name: '1988' }));

    expect(within(dialog).getByRole('grid', { name: 'December 1988' })).toBeInTheDocument();
    // Focus moves onto the grid (the same day number, the 10th).
    expect(within(dialog).getByRole('button', { name: '12/10/1988' })).toHaveFocus();

    await user.click(within(dialog).getByRole('button', { name: '12/24/1988' }));

    expect(answer).toBe('1988-12-24');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(box()).toHaveValue('12/24/1988');
    expect(box()).toHaveFocus();
  });

  it('Month → Mar goes straight to March of the same year', async () => {
    const user = userEvent.setup();
    render(<Harness initial="1988-12-24" />);

    openCalendar();
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'December' }));
    expect(within(dialog).getByRole('option', { name: 'Dec' })).toHaveAttribute('aria-selected', 'true');
    await user.click(within(dialog).getByRole('option', { name: 'Mar' }));

    expect(within(dialog).getByRole('grid', { name: 'March 1988' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '03/24/1988' })).toHaveFocus();
  });

  it('shows the neighbouring months, today and the selected day, with only one tabbable day', async () => {
    const user = userEvent.setup();
    render(<Harness initial="1988-02-29" />);

    openCalendar();
    const grid = screen.getByRole('grid', { name: 'February 1988' });
    const days = within(grid).getAllByRole('gridcell');

    expect(days).toHaveLength(42);
    expect(within(grid).getByRole('button', { name: '02/29/1988' })).toHaveAttribute('tabindex', '0');
    expect(within(grid).getAllByRole('button').filter((b) => b.tabIndex === 0)).toHaveLength(1);
    expect(within(grid).getByRole('gridcell', { selected: true })).toHaveTextContent('29');
    // 31 Jan (previous month) is shown and clickable.
    await user.click(within(grid).getByRole('button', { name: '01/31/1988' }));
    expect(answer).toBe('1988-01-31');
  });

  it('arrow keys move between days, across months; Enter picks', async () => {
    const user = userEvent.setup();
    render(<Harness initial="1988-12-31" />);

    openCalendar();
    expect(screen.getByRole('button', { name: '12/31/1988' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('grid', { name: 'January 1989' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '01/01/1989' })).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowLeft}');
    expect(screen.getByRole('button', { name: '12/24/1988' })).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(answer).toBe('1988-12-24');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('only a real date can be typed; an unfinished one is reported as typed', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    expect(box()).toHaveAttribute('placeholder', 'MM/DD/YYYY');
    expect(box()).toHaveAttribute('maxLength', '10');
    await user.type(box(), '38/89/8999');
    expect(box()).toHaveValue('03/08/');
    expect(answer).toBe('03/08/');

    await user.type(box(), '2024');
    expect(box()).toHaveValue('03/08/2024');
    expect(answer).toBe('2024-03-08');
  });

  it('a partial date reports the partial text (not ""); Backspace works through the slashes', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(box(), '5/3/1988');
    expect(box()).toHaveValue('05/03/1988');
    expect(answer).toBe('1988-05-03');

    await user.type(box(), '{Backspace}{Backspace}{Backspace}{Backspace}');
    expect(box()).toHaveValue('05/03/');
    expect(answer).toBe('05/03/');
    await user.type(box(), '{Backspace}');
    expect(box()).toHaveValue('05/03');
    expect(answer).toBe('05/03');
    await user.type(box(), '{Backspace}{Backspace}{Backspace}');
    expect(box()).toHaveValue('05');
  });

  it('a pasted stored date (YYYY-MM-DD) is shown in the box order and reported as is', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(box());
    await user.paste('1988-12-24');

    expect(box()).toHaveValue('12/24/1988');
    expect(answer).toBe('1988-12-24');
  });

  it('Escape after a month pick closes it, and the next click opens it again', async () => {
    const user = userEvent.setup();
    render(<Harness initial="1988-12-24" />);

    openCalendar();
    await user.click(screen.getByRole('button', { name: 'December' }));
    await user.keyboard('{Escape}');
    // In the month grid, Escape goes back to the days first.
    expect(screen.getByRole('grid', { name: 'December 1988' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'December' }));
    await user.click(screen.getByRole('option', { name: 'Jun' }));
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(box()).toHaveFocus();
    openCalendar();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('Clear empties the answer, Today picks today; a click outside closes', async () => {
    const user = userEvent.setup();
    render(<Harness initial="1988-12-24" />);

    openCalendar();
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(answer).toBe('');
    expect(box()).toHaveValue('');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    openCalendar();
    await user.click(screen.getByRole('button', { name: 'Today' }));
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    expect(answer).toBe(today);

    openCalendar();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(document.body);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows an answer set from outside (prefill / reset) in the box', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: 'Prefill' }));
    expect(box()).toHaveValue('07/04/2001');
  });

  it('keeps the field description and disables both the box and the button', () => {
    render(<Harness disabled />);

    expect(box()).toHaveAttribute('aria-describedby', 'dob-help');
    expect(box()).toBeDisabled();
    expect(calendarButton()).toBeDisabled();
    expect(calendarButton()).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it('marks today with aria-current', () => {
    render(<Harness />);

    act(() => {
      openCalendar();
    });
    const current = screen.getByRole('grid').querySelector('[aria-current="date"]');
    expect(current).not.toBeNull();
    expect(current).toHaveTextContent(String(new Date().getDate()));
  });
});
