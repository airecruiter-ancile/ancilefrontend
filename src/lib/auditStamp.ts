/** The audit columns every admin listing shows: Created On, Updated On, Created By. */
export interface AuditStamp {
  createdAt?: string;
  updatedAt?: string;
  /** Display name of whoever created the row ("Self", "ATS Funnl" … for non-staff); null when unknown. */
  createdByName?: string | null;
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
