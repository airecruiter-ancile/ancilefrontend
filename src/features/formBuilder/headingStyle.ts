import type { FormField } from '@/types/domain';

const ALIGN_CLASS: Record<string, string> = {
  center: 'text-center',
  right: 'text-right',
  // 'left'/unset: no class needed — block elements default to left anyway.
};

const HEADING_SIZE_CLASS: Record<string, string> = {
  sm: 'text-base',
  md: 'text-lg',
  lg: 'text-xl',
  xl: 'text-2xl',
};

const SUBHEADING_SIZE_CLASS: Record<string, string> = {
  sm: 'text-xs',
  md: 'text-sm',
  lg: 'text-base',
  xl: 'text-lg',
};

const FONT_FAMILY_CLASS: Record<string, string> = {
  sans: 'font-sans',
  serif: 'font-serif',
  mono: 'font-mono',
};

type HeadingStyleField = Pick<
  FormField,
  'type' | 'textAlign' | 'fontSize' | 'fontFamily' | 'fontBold' | 'fontItalic' | 'fontUnderline'
>;

/**
 * Builds the full className for a Heading/Sub heading field's text —
 * always exactly one size class and never both a default and a custom one
 * stacked together (which would leave which one wins up to Tailwind's
 * generated-CSS order, not JSX order — the exact class of bug the Radix
 * Tabs `display` utility gotcha was, see feedback_radix_tabs_display_utility
 * memory). Shared between the Form Builder's own canvas/preview
 * (`FormEditor.tsx`) and the real fill-out rendering (`dynamicFields.tsx`)
 * so both stay pixel-identical.
 */
export function headingClassName(field: HeadingStyleField): string {
  const isSubheading = field.type === 'subheading';
  const weightClass = field.fontBold ? 'font-bold' : isSubheading ? 'font-medium' : 'font-semibold';
  const sizeMap = isSubheading ? SUBHEADING_SIZE_CLASS : HEADING_SIZE_CLASS;
  const sizeClass = (field.fontSize && sizeMap[field.fontSize]) || (isSubheading ? 'text-sm' : 'text-lg');
  const alignClass = (field.textAlign && ALIGN_CLASS[field.textAlign]) || '';
  const fontClass = (field.fontFamily && FONT_FAMILY_CLASS[field.fontFamily]) || '';
  const colorClass = isSubheading ? 'text-muted-foreground' : '';

  return [
    sizeClass,
    weightClass,
    colorClass,
    alignClass,
    fontClass,
    field.fontItalic && 'italic',
    field.fontUnderline && 'underline',
  ]
    .filter(Boolean)
    .join(' ');
}
