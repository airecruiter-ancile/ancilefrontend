import { Badge } from '@/components/ui/badge';

/**
 * Small, generic HTTP-status-class badge — 2xx/3xx success/green, 4xx amber/
 * warning, 5xx red/destructive. Deliberately NOT part of StatusBadge.tsx:
 * that file's variants are domain-status-specific (onboarding/subscription/
 * package lifecycle states), not generic HTTP status classes
 * (api-error-log.spec.md AC7). The success branch was never exercised by
 * this component's original caller (Error Log only ever logs 4xx/5xx rows),
 * so every status rendered the same amber "warning" look until Sync Log's
 * own successful (2xx) rows exposed it (2026-10-13).
 */
export function HttpStatusBadge({ statusCode }: { statusCode: number }) {
  const variant = statusCode >= 500 ? 'destructive' : statusCode >= 400 ? 'warning' : 'success';
  return <Badge variant={variant}>{statusCode}</Badge>;
}
