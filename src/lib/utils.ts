import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Conditional Tailwind class composition. Prefer this over string concatenation
 * (see .agent/rules/int-standards.react.md — "Styling").
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
