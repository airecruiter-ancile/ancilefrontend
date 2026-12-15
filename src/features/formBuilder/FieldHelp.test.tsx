import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useForm, type FieldValues } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';

import type { FormField } from '@/types/domain';

import { DynamicField } from './dynamicFields';

// Real Radix popovers cost 15–20 s per opening in jsdom here; see src/test/popoverDouble.tsx.
vi.mock('@/components/ui/popover', () => import('@/test/popoverDouble'));

let values: FieldValues = {};

function Harness({ field }: { field: FormField }) {
  const { register, control, watch } = useForm<FieldValues>();
  values = watch();
  return (
    <>
      <DynamicField field={field} register={register} control={control} />
      <p>Outside</p>
    </>
  );
}

function field(overrides: Partial<FormField>): FormField {
  return { id: 'q1', type: 'text', kind: 'input', label: 'Driver licence', required: true, colSpan: 12, ...overrides } as FormField;
}

const HELP = 'As printed on the card.\nNo spaces.';

describe('help text behind the ⓘ button', () => {
  it('shows no line under the label; the ⓘ toggles a popup; the input keeps it as its description', () => {
    render(<Harness field={field({ helpText: HELP })} />);

    expect(screen.queryByText(/As printed on the card/, { selector: 'p' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Driver licence/ })).toHaveAccessibleDescription(HELP);

    const button = screen.getByRole('button', { name: 'Show help for Driver licence' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);

    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent('As printed on the card.');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAttribute('aria-controls', tip.id);
    expect(screen.getByRole('button', { name: 'Hide help for Driver licence' })).toBe(button);

    fireEvent.click(button);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('Escape or a click elsewhere closes it', async () => {
    const user = userEvent.setup();
    render(<Harness field={field({ helpText: HELP })} />);
    const button = screen.getByRole('button', { name: /help for Driver licence/ });

    fireEvent.click(button);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    fireEvent.click(button);
    await user.click(screen.getByText('Outside'));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('has no ⓘ without help text', () => {
    render(<Harness field={field({})} />);

    expect(screen.queryByRole('button', { name: /help for/ })).not.toBeInTheDocument();
  });

  it.each([
    ['dropdown', { options: ['A', 'B'] }],
    ['multicheckbox', { options: ['A', 'B'] }],
    ['phone', { countryCode: '+91' }],
    ['date', {}],
    ['textarea', {}],
  ] as const)('shows the ⓘ for a %s question', (type, extra) => {
    render(<Harness field={field({ type, helpText: HELP, ...(extra as Partial<FormField>) })} />);

    expect(screen.getByRole('button', { name: 'Show help for Driver licence' })).toBeInTheDocument();
  });

  it('a group of choices names itself after the label and is described by the help', () => {
    render(<Harness field={field({ type: 'multicheckbox', options: ['A', 'B'], helpText: HELP })} />);

    expect(screen.getByRole('group', { name: /Driver licence/ })).toHaveAccessibleDescription(HELP);
  });

  it('keeps a plain checkbox’s help text as the text next to its tick box (no ⓘ), ticking it', async () => {
    const user = userEvent.setup();
    render(
      <Harness field={field({ type: 'checkbox', label: 'Consent', helpText: 'I agree to the terms', required: false })} />,
    );

    expect(screen.queryByRole('button', { name: /help for/ })).not.toBeInTheDocument();
    await user.click(screen.getByText('I agree to the terms'));
    expect(values.q1).toBe(true);
  });
});
