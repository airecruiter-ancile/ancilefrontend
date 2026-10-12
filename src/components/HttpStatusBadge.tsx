import { Badge } from '@/components/ui/badge';

/**
 * Small, generic HTTP-status-class badge — 4xx amber/warning, 5xx red/
 * destructive. Deliberately NOT part of StatusBadge.tsx: that file's
 * variants are domain-status-specific (onboarding/subscription/package
 * lifecycle states), not generic HTTP status classes (api-error-log.spec.md
 * AC7).
 */
export function HttpStatusBadge({ statusCode }: { statusCode: number }) {
  const variant = statusCode >= 500 ? 'destructive' : 'warning';
  return <Badge variant={variant}>{statusCode}</Badge>;
}
