/**
 * Parses the backend's error envelope out of an RTK Query mutation error.
 *
 * On failure `baseApi.ts` does NOT unwrap the response (only success bodies
 * get their `data` field lifted), so `error.data` is the raw envelope the
 * backend's HttpExceptionFilter produces:
 * `{ success: false, statusCode, message, error: { code, field?, fields? } }`
 *
 * `code` distinguishes domain conflicts (`CLIENT_ALREADY_EXISTS`,
 * `USER_ALREADY_EXISTS`) from a generic `CONFLICT`/`BAD_REQUEST`; `field`
 * names the single offending DTO property for a 409; `fields` is the
 * per-property validation-error list for a 400 from the global ValidationPipe.
 */

export interface FieldError {
  field: string;
  message: string;
}

export interface ApiError {
  status?: number;
  code?: string;
  message: string;
  field?: string;
  fields?: FieldError[];
}

export function parseApiError(err: unknown, fallbackMessage: string): ApiError {
  if (err && typeof err === 'object' && 'status' in err) {
    const rtkError = err as { status: unknown; data?: unknown };
    const status = typeof rtkError.status === 'number' ? rtkError.status : undefined;
    const envelope = rtkError.data;

    if (envelope && typeof envelope === 'object') {
      const env = envelope as { message?: unknown; error?: { code?: unknown; field?: unknown; fields?: unknown } };
      const message = typeof env.message === 'string' ? env.message : fallbackMessage;
      const code = typeof env.error?.code === 'string' ? env.error.code : undefined;
      const field = typeof env.error?.field === 'string' ? env.error.field : undefined;
      const fields = Array.isArray(env.error?.fields)
        ? (env.error.fields as unknown[]).filter(
            (f): f is FieldError =>
              typeof f === 'object' && f !== null && typeof (f as FieldError).field === 'string' && typeof (f as FieldError).message === 'string',
          )
        : undefined;
      return { status, message, code, field, fields };
    }

    return { status, message: fallbackMessage };
  }

  if (err && typeof err === 'object' && 'message' in err) {
    return { message: String((err as { message: unknown }).message) };
  }

  return { message: fallbackMessage };
}

/** True for a 409 conflict carrying one of the domain-specific "already exists" codes. */
export function isDuplicateConflict(error: ApiError): boolean {
  return (
    error.status === 409 &&
    (error.code === 'CLIENT_ALREADY_EXISTS' ||
      error.code === 'USER_ALREADY_EXISTS' ||
      error.code === 'COMPANY_ALREADY_EXISTS' ||
      error.code === 'DIRECTORY_CLIENT_ALREADY_EXISTS')
  );
}

/** True for a 400 carrying the global ValidationPipe's structured per-field errors. */
export function isFieldValidationError(error: ApiError): boolean {
  return error.status === 400 && Array.isArray(error.fields) && error.fields.length > 0;
}
