import { Badge, type BadgeProps } from '@/components/ui/badge';
import { EmptyValue } from '@/components/EmptyValue';
import { changeSourceLabel, type ChangeSource } from '@/lib/changeSource';

const SOURCE_VARIANT: Record<ChangeSource, BadgeProps['variant']> = {
  BM: 'info',
  CLIENT_PORTAL: 'success',
  SELF_REGISTRATION: 'success',
  EXTERNAL: 'purple',
  ATS_FUNNL: 'purple',
  SQS: 'warning',
  STRIPE: 'secondary',
  SYSTEM: 'muted',
  PUBLIC: 'muted',
  POSTMAN: 'warning',
};

/** Where a change or call came from (BM, ATS Funnl, SQS, Stripe …); a dash when unknown. */
export function SourceBadge({ source, className }: { source: string | null | undefined; className?: string }) {
  const label = changeSourceLabel(source);
  if (label === null) return <EmptyValue />;
  return (
    <Badge
      variant={SOURCE_VARIANT[source as ChangeSource] ?? 'outline'}
      className={className ?? 'text-[10px]'}
    >
      {label}
    </Badge>
  );
}
