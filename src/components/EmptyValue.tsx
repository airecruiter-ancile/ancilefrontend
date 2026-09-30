/**
 * Renders nothing for a missing/not-applicable table cell or detail-row
 * value — distinct from EmptyState (a whole empty table/page). Centralizes
 * the many bare `'—'` string literals that used to render across the app,
 * so a blank cell can be restyled (or given a placeholder back) from one
 * place if that's ever needed again.
 */
export function EmptyValue() {
  return null;
}
