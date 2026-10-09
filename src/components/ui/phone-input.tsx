import * as React from 'react';

import { digitsFromMasked, formatPhoneNumber } from '@/lib/phoneMask';

import { Input, type InputProps } from './input';

const nativeValueSetter = Object.getOwnPropertyDescriptor(
  window.HTMLInputElement.prototype,
  'value',
)!.set!;

/** Replaces the input's value via the native setter (not React's, which
 * reads from the prior render and would silently drop a same-string
 * update) and dispatches a real `input` event so React's own `onChange`
 * listener picks it up — the standard trick for programmatically driving a
 * controlled/registered `<input>` from inside a key handler. */
function setInputValue(input: HTMLInputElement, value: string) {
  nativeValueSetter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * `Input` wrapper that masks as the user types (`+1 (555) 123-4567`)
 * instead of accepting raw digits, capped at 10 national digits —
 * react-hook-form's `onChange` still receives the masked string, same as
 * what used to be typed in directly, so no schema/field-name changes are
 * needed at any call site.
 *
 * Backspace/Delete are handled entirely here, in `onKeyDown`, by directly
 * dropping the last/selected digit and re-masking — rather than letting
 * the browser edit the masked text natively and trying to infer "was a
 * digit or just punctuation deleted" afterward in `onChange`. That
 * inference approach breaks whenever the deleted character is punctuation
 * the mask immediately regenerates (e.g. deleting the ")" in "+1 (898)"
 * re-renders the exact same ")" right back, since the digit count didn't
 * change) — deleting at the digit level sidesteps the ambiguity entirely.
 */
const PhoneInput = React.forwardRef<HTMLInputElement, InputProps>(
  ({ onChange, value, ...props }, ref) => {
    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const masked = formatPhoneNumber(digitsFromMasked(e.target.value));
      if (e.target.value !== masked) {
        e.target.value = masked;
      }
      onChange?.(e);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key !== 'Backspace' && e.key !== 'Delete') return;

      const input = e.currentTarget;
      const hasSelection = input.selectionStart !== input.selectionEnd;
      if (hasSelection) return; // let the browser clear the selected range; onChange re-masks it

      const digits = digitsFromMasked(input.value);
      if (digits.length === 0) return;

      e.preventDefault();
      const trimmed = digits.slice(0, -1);
      setInputValue(input, formatPhoneNumber(trimmed));
    };

    return (
      <Input
        type="tel"
        inputMode="tel"
        maxLength={18}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        ref={ref}
        {...props}
      />
    );
  },
);
PhoneInput.displayName = 'PhoneInput';

export { PhoneInput };
