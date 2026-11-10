// ClientUser (not staff) login + minimal dashboard (2026-09-10). Plain fetch
// helpers, not RTK Query's baseApi — same reasoning as features/auth/api.ts's
// devLogin/getSession: this session is independent of the staff-authenticated
// API client, and there's no shared cache/invalidation need for a 1-page flow.
//
// The session lives in the backend's signed httpOnly cookie (set by
// client/login) — no token in a response, in storage, or in a header. Every
// call sends that cookie with `credentials: 'include'`. Who signed in (id,
// name, email from the login response) is kept in localStorage for the
// dashboard; a 401 from any signed-in call clears it and returns to /login.

import { encryptForLogin } from './loginEncryption';

const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
const SESSION_KEY = 'bm_client_user';

/** Calls where a 401 means "wrong credentials or link", not "signed out". */
const SIGNED_OUT_CALLS = ['/auth/client/login', '/auth/client-password/'];

export interface ClientSession {
  id: string;
  email: string;
  name: string;
}

function storeSession(session: ClientSession | null): void {
  try {
    if (session === null) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Storage blocked (private mode etc.) — the user just signs in again.
  }
}

function readSession(): ClientSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw === null ? null : (JSON.parse(raw) as ClientSession);
  } catch {
    return null;
  }
}

async function clientFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`${BASE}${path}`, { ...init, credentials: 'include' });
  if (
    res.status === 401 &&
    readSession() !== null &&
    !SIGNED_OUT_CALLS.some((prefix) => path.startsWith(prefix))
  ) {
    storeSession(null);
    window.location.assign('/login');
  }
  return res;
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => null)) as { message?: string } | null;
  return body?.message ?? fallback;
}

/** Who signed in — the session itself is the cookie the response sets. */
export interface ClientLoginResult {
  user: { user_id: string; name: string; email: string; phone: string | null };
  company: {
    company_id: number;
    companyCode: string;
    companyName: string;
    status: 'ACTIVE' | 'INACTIVE';
  } | null;
  current_client_id: string | null;
  clients: {
    client_id: string;
    clientCode: string;
    clientName: string;
    email: string | null;
    phone: string | null;
    isPrimary: boolean;
    isCurrent: boolean;
    role_id: number | null;
    roleName: string;
    status: 'INVITED' | 'ACTIVE';
  }[];
  clientUsers: {
    user_id: string;
    name: string;
    email: string;
    phone: string | null;
    role_id: number | null;
    roleName: string;
    status: 'INVITED' | 'ACTIVE' | 'INACTIVE';
    createdAt: string;
  }[];
}

async function getLoginKey(): Promise<string> {
  const res = await clientFetch('/auth/client/login-key');
  if (!res.ok) throw new Error('Sign-in is unavailable right now. Please try again.');
  const body = (await res.json()) as { data: { publicKey: string } };
  return body.data.publicKey;
}

/** Signs in with the email and password encrypted (see loginEncryption.ts).
 * Wrong passwords and the 60-second lock come back as the backend's message. */
export async function clientLogin(email: string, password: string): Promise<ClientLoginResult> {
  const [encryptedEmail, encryptedPassword] = await encryptForLogin(await getLoginKey(), [
    email.trim().toLowerCase(),
    password,
  ]);
  const res = await clientFetch('/auth/client/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: encryptedEmail, password: encryptedPassword }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Invalid email or password.'));
  }
  const body = (await res.json()) as { data: ClientLoginResult };
  const { user } = body.data;
  storeSession({ id: user.user_id, name: user.name, email: user.email });
  return body.data;
}

/** Ends the session (the backend clears the cookie). */
export async function clientLogout(): Promise<void> {
  storeSession(null);
  await clientFetch('/auth/client-logout', { method: 'POST' }).catch(() => undefined);
}

/** Who signed in on this browser, or null. An expired cookie is caught by the
 * dashboard's next call (401 → back to /login). */
export function getClientSession(): ClientSession | null {
  return readSession();
}

/**
 * "Forgot password?" — asks the backend to email a one-time reset link
 * (valid once, for 1 hour). Resolves the same way whether or not the email
 * has an account, so the page can't reveal which emails exist.
 */
export async function requestClientPasswordReset(email: string): Promise<void> {
  const res = await clientFetch('/auth/client-password/forgot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not send the reset link. Try again.'));
  }
}

/**
 * Sets a ClientUser's password through a one-time link token — the welcome
 * email's "Set your password" link or a "Forgot password?" email
 * (2026-11-03: a password can no longer be set from an email address alone).
 * The token decides whose password changes.
 */
export async function completeClientPasswordReset(
  token: string,
  newPassword: string,
  confirmPassword: string,
): Promise<void> {
  const res = await clientFetch('/auth/client-password/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, newPassword, confirmPassword }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not set your password.'));
  }
}

export type PasswordLinkKind = 'welcome' | 'reset';

export type SetPasswordLinkStatus =
  | { status: 'valid'; email: string; kind: PasswordLinkKind }
  | { status: 'used'; email: string; kind: PasswordLinkKind }
  | { status: 'expired'; email: string; kind: 'reset' }
  | { status: 'invalid' };

/** Whether a one-time password link (welcome or reset) can still be used —
 * 'used' once a password has been set through it, 'expired' for an
 * old reset link. */
export async function getSetPasswordLinkStatus(token: string): Promise<SetPasswordLinkStatus> {
  const res = await clientFetch(`/auth/client-password/link-status?token=${encodeURIComponent(token)}`);
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not check this link.'));
  }
  const body = (await res.json()) as { data?: SetPasswordLinkStatus };
  return body.data ?? { status: 'invalid' };
}

/**
 * BM -> Funnel SSO handoff (funnel-sso.spec.md) — the Client Dashboard's
 * "Go" button. Backend mints a short-lived, BM-private-key-signed JWT and
 * returns Funnel's own `?token=<jwt>` URL; this never sees or holds a key,
 * it just navigates the browser there.
 */
/** One account whose payment card the signed-in user can manage. */
export interface ClientCardAccount {
  clientId: string;
  clientName: string;
  /** Subscriptions Stripe bills automatically (by card or ACH). */
  billedSubscriptions: number;
  /** How they pay now — `label` is the bank account ("•••6789 — Bank") for ACH. */
  paymentMethod: {
    type: 'card' | 'ach';
    label: string | null;
    /** The saved card / bank account as Stripe has it (null when unknown). */
    brand: string | null;
    last4: string | null;
    expMonth: number | null;
    expYear: number | null;
    bankName: string | null;
  };
  /** A bank account awaiting microdeposit verification, or null. */
  achVerification: {
    /** What to enter: the two deposit amounts, or a 6-character code starting "SM". */
    microdepositType: 'amounts' | 'descriptor_code';
    arrivalDate: string | null;
    hostedVerificationUrl: string | null;
  } | null;
  /** Failed card renewals waiting to be paid (the past-due banner). */
  pastDueInvoices: ClientPastDueInvoice[];
}

/** A card renewal that failed (declined, expired, insufficient funds…). */
export interface ClientPastDueInvoice {
  /** Stripe invoice id — what "Retry payment" sends back. */
  invoiceId: string;
  subscriptionId: number;
  planName: string;
  amountCents: number;
  currency: string;
  /** PAST_DUE while Stripe still retries; SUSPENDED once it stopped. */
  subscriptionStatus: 'PAST_DUE' | 'SUSPENDED';
  /** The card's decline reason from the last attempt. */
  failureMessage: string | null;
  /** Stripe's own payment page for this invoice (fallback). */
  hostedInvoiceUrl: string | null;
  periodStart: string;
  periodEnd: string;
}

export type RepaymentOutcome =
  | { status: 'succeeded'; invoiceId: string; amountCents: number; currency: string }
  | { status: 'requires_action'; invoiceId: string; clientSecret: string }
  | { status: 'failed'; invoiceId: string; code: string | null; declineCode: string | null; message: string };

/** Pays a failed invoice now — with the card on file, or `paymentMethodId`
 * (a card just added with Stripe Elements, which then also pays renewals). */
export async function payPastDueInvoice(
  input: { clientId: string; invoiceId: string; paymentMethodId?: string },
): Promise<RepaymentOutcome> {
  const res = await clientFetch('/subscriptions/pay-invoice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not take the payment. Please try again.'));
  }
  const body = (await res.json()) as { data: RepaymentOutcome };
  return body.data;
}

/** A SetupIntent client secret for adding a new card (Stripe Elements). */
export async function startRepaymentCardSetup(clientId: string): Promise<string> {
  const res = await clientFetch('/subscriptions/pay-invoice/card-setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not start adding a new card.'));
  }
  const body = (await res.json()) as { data: { clientSecret: string } };
  return body.data.clientSecret;
}

/** Confirms a bank account with the two microdeposit amounts (cents) or the
 * descriptor code from the bank statement. */
export async function verifyAchMicrodeposits(
  clientId: string,
  input: { amounts: [number, number] } | { descriptorCode: string },
): Promise<AchSetupOutcome> {
  const res = await clientFetch('/auth/client-me/ach-verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, ...input }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Those values did not match. Please try again.'));
  }
  const body = (await res.json()) as { data: AchSetupOutcome };
  return body.data;
}

/** URL of Stripe's hosted page where the client links a bank account for
 * ACH (instant bank login, or microdeposits). */
export async function getAchSetupUrl(clientId: string): Promise<string> {
  const res = await clientFetch('/auth/client-me/ach-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not open the bank account page.'));
  }
  const body = (await res.json()) as { data: { url: string } };
  return body.data.url;
}

export type AchSetupOutcome =
  | { status: 'active'; last4: string | null; bankName: string | null; subscriptionsUpdated: number }
  | { status: 'pending_verification' }
  | { status: 'failed' };

/** Back from Stripe's ACH page — finishes the switch when the bank account
 * is verified, or reports that microdeposits are still pending. */
export async function completeAchSetup(
  clientId: string,
  sessionId: string,
): Promise<AchSetupOutcome> {
  const res = await clientFetch('/auth/client-me/ach-complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, sessionId }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not finish switching to bank payment (ACH).'));
  }
  const body = (await res.json()) as { data: AchSetupOutcome };
  return body.data;
}

/** Accounts "Manage Card" can open — clients this user is the primary
 * contact of that pay by card. */
export async function getClientCardAccounts(): Promise<ClientCardAccount[]> {
  const res = await clientFetch('/auth/client-me/card-accounts');
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not load your billing accounts.'));
  }
  const body = (await res.json()) as { data: ClientCardAccount[] };
  return body.data;
}

/** URL of Stripe's hosted page for managing this account's card. */
export async function getCardPortalUrl(clientId: string): Promise<string> {
  const res = await clientFetch('/auth/client-me/card-portal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not open the card management page.'));
  }
  const body = (await res.json()) as { data: { url: string } };
  return body.data.url;
}

/** Back from Stripe's page — moves the account's subscriptions onto its
 * current default card. Returns how many changed. */
export async function syncClientCard(clientId: string): Promise<number> {
  const res = await clientFetch('/auth/client-me/card-sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not update your subscriptions to the new card.'));
  }
  const body = (await res.json()) as { data: { subscriptionsUpdated: number } };
  return body.data.subscriptionsUpdated;
}

export async function getFunnelSsoRedirectUrl(): Promise<string> {
  const res = await clientFetch('/auth/client-funnel-sso');
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Could not open Funnel right now.'));
  }
  const body = (await res.json()) as { data: { redirectUrl: string } };
  return body.data.redirectUrl;
}
