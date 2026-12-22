/** The audit columns every admin listing shows: Created On, Updated On, Created By. */
export interface AuditStamp {
  createdAt?: string;
  updatedAt?: string;
  /** Display name of whoever created the row ("Self", "ATS Funnl" … for non-staff); null when unknown. */
  createdByName?: string | null;
}

/** Writes this soon after a row's creation are part of creating it. */
const CREATION_WINDOW_MS = 60_000;

/**
 * Whether a row was changed after it was created — what the Updated On
 * column shows. The database stamps updatedAt at creation too, and creating
 * a record often writes it again within seconds (a subscription linked to
 * Stripe, a self-registered user activated once they pay), so anything within
 * a minute of createdAt counts as the creation, not an update.
 */
export function wasUpdated(createdAt?: string | null, updatedAt?: string | null): boolean {
  if (!updatedAt) return false;
  if (!createdAt) return true;
  return new Date(updatedAt).getTime() - new Date(createdAt).getTime() >= CREATION_WINDOW_MS;
}

/** Copies the audit fields off a backend row (absent ones stay absent). */
export function auditStamp(raw: {
  createdAt?: string | null;
  updatedAt?: string | null;
  createdByName?: string | null;
}): AuditStamp {
  return {
    ...(raw.createdAt && { createdAt: raw.createdAt }),
    ...(raw.updatedAt && { updatedAt: raw.updatedAt }),
    ...(raw.createdByName !== undefined && { createdByName: raw.createdByName }),
  };
}
