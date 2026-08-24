import * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * Toggle switch. Deliberately built as a styled checkbox instead of pulling
 * `@radix-ui/react-switch` — the input semantic is native, focus + keyboard
 * behaviour is free, and it keeps the dependency footprint smaller (constitution
 * — no new npm dependency without justification).
 */

export interface SwitchProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'type' | 'size'
  > {
  onCheckedChange?: (checked: boolean) => void;
}

const Switch = React.forwardRef<HTMLInputElement, SwitchProps>(
  ({ className, checked, onCheckedChange, onChange, disabled, ...props }, ref) => (
    <label
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors',
        checked ? 'bg-primary' : 'bg-input',
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      <input
        ref={ref}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => {
          onChange?.(event);
          onCheckedChange?.(event.currentTarget.checked);
        }}
        className="peer sr-only"
        {...props}
      />
      <span
        aria-hidden
        className={cn(
          'pointer-events-none inline-block h-4 w-4 translate-x-0.5 rounded-full bg-white shadow ring-0 transition-transform peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2',
          checked && 'translate-x-[18px]',
        )}
      />
    </label>
  ),
);
Switch.displayName = 'Switch';

export { Switch };
