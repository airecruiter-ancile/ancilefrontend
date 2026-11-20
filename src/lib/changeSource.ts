/**
 * Where a change or call came from — the backend's `source` on the audit,
 * error and sync logs and on subscriptions (ancilebackend
 * common/context/change-source.ts).
 */
export const CHANGE_SOURCES = [
  'BM',
  'CLIENT_PORTAL',
  'SELF_REGISTRATION',
  'EXTERNAL',
  'ATS_FUNNL',
  'SQS',
  'STRIPE',
  'SYSTEM',
  'PUBLIC',
  'POSTMAN',
] as const;
export type ChangeSource = (typeof CHANGE_SOURCES)[number];

export const CHANGE_SOURCE_LABEL: Record<ChangeSource, string> = {
  BM: 'BM',
  CLIENT_PORTAL: 'Client portal',
  SELF_REGISTRATION: 'Self-registration',
  EXTERNAL: 'External API',
  ATS_FUNNL: 'ATS Funnl',
  SQS: 'SQS',
  STRIPE: 'Stripe',
  SYSTEM: 'Scheduled job',
  PUBLIC: 'Public page',
  POSTMAN: 'Postman',
};

/** The sources the Sync Log can hold (integration calls, and BM's own outgoing ones). */
export const SYNC_LOG_SOURCES: ChangeSource[] = ['EXTERNAL', 'ATS_FUNNL', 'SQS', 'BM'];

/** Where a subscription can be created from, or changed from. */
export const SUBSCRIPTION_SOURCES: ChangeSource[] = [
  'BM',
  'CLIENT_PORTAL',
  'SELF_REGISTRATION',
  'EXTERNAL',
  'ATS_FUNNL',
  'SQS',
  'STRIPE',
  'SYSTEM',
  'POSTMAN',
];

/** The sources the Queue Log tells apart. */
export const QUEUE_LOG_SOURCES: ChangeSource[] = ['SQS', 'BM', 'STRIPE', 'SYSTEM'];

export function changeSourceLabel(source: string | null | undefined): string | null {
  if (source === null || source === undefined) return null;
  return CHANGE_SOURCE_LABEL[source as ChangeSource] ?? source;
}

/** "SUBSCRIPTION_DOWNGRADE_SCHEDULED" → "Downgrade scheduled". */
export function subscriptionEventLabel(event: string): string {
  const words = event.replace(/^SUBSCRIPTION_/, '').toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
