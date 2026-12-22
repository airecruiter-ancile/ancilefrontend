import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  completeClientPasswordReset,
  getSetPasswordLinkStatus,
  requestClientPasswordReset,
} from '@/features/clientAuth/api';

/**
 * Public, unauthenticated — same tier as /login, /register, /resume/:token
 * (see router.tsx). A password is only ever set through a one-time link
 * (2026-11-03 — the earlier "type any email, then a new password" flow let
 * anyone take over any account):
 * - `?token=…` — the welcome email's "Set your password" link, or a
 *   "Forgot password?" reset link. The link is checked first; while it's
 *   unused (and, for a reset link, not expired) the page asks for the new
 *   password for that link's own account. Setting it uses up the link.
 * - no token — LoginPage's "Forgot password?": asks for an email and has
 *   the backend send a reset link there. The answer is the same whether or
 *   not the email has an account.
 */
type LinkState = 'none' | 'checking' | 'valid' | 'used' | 'expired' | 'invalid';

const emailSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
});
type EmailFormInput = z.infer<typeof emailSchema>;

const passwordSchema = z
  .object({
    newPassword: z.string().min(6, 'Must be at least 6 characters.'),
    confirmPassword: z.string().min(6, 'Must be at least 6 characters.'),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });
type PasswordFormInput = z.infer<typeof passwordSchema>;

const TITLE: Record<LinkState, string> = {
  none: 'Forgot your password?',
  checking: 'Set your password',
  valid: 'Set your password',
  used: 'Link already used',
  expired: 'Link expired',
  invalid: 'Link not valid',
};

export default function SetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const linkToken = searchParams.get('token');
  const [linkState, setLinkState] = useState<LinkState>(linkToken ? 'checking' : 'none');
  const [linkKind, setLinkKind] = useState<'welcome' | 'reset' | null>(null);
  const [email, setEmail] = useState(searchParams.get('email') ?? '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);

  const emailForm = useForm<EmailFormInput>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email },
  });
  const passwordForm = useForm<PasswordFormInput>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  useEffect(() => {
    if (!linkToken) {
      setLinkState('none');
      return;
    }
    let cancelled = false;
    setLinkState('checking');
    getSetPasswordLinkStatus(linkToken)
      .then((link) => {
        if (cancelled) return;
        setLinkState(link.status);
        if (link.status !== 'invalid') {
          setEmail(link.email);
          setLinkKind(link.kind);
        }
      })
      .catch(() => {
        if (!cancelled) setLinkState('invalid');
      });
    return () => {
      cancelled = true;
    };
  }, [linkToken]);

  const onRequestReset = async (values: EmailFormInput) => {
    setSubmitting(true);
    setError(null);
    try {
      await requestClientPasswordReset(values.email);
      setResetSentTo(values.email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the reset link. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const onPasswordSubmit = async (values: PasswordFormInput) => {
    if (!linkToken) return;
    setSubmitting(true);
    setError(null);
    try {
      await completeClientPasswordReset(linkToken, values.newPassword, values.confirmPassword);
      setDone(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not set your password.';
      if (/already been used/i.test(message)) {
        setLinkState('used');
      } else if (/expired/i.test(message)) {
        setLinkState('expired');
      } else {
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const requestNewLink = () => {
    setError(null);
    setResetSentTo(null);
    navigate('/set-password');
  };

  const title = done ? 'Password set' : resetSentTo ? 'Check your email' : TITLE[linkState];
  const subtitle = done
    ? 'You can now sign in with your new password.'
    : resetSentTo
      ? 'We sent you a link to reset your password.'
      : linkState === 'none'
        ? "Enter your email and we'll send you a link to reset your password."
        : linkState === 'valid'
          ? 'Choose a password for your account.'
          : linkState === 'checking'
            ? 'Checking your link…'
            : 'This link can no longer be used.';

  const primaryButton = 'w-full bg-orange-600 text-white hover:bg-orange-700';

  return (
    <div className="flex min-h-viewport items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-slate-200">
        <div className="bg-slate-900 px-8 py-8 text-white">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-orange-500">
            <span className="flex h-5 w-5 items-center justify-center rounded bg-orange-600 text-[11px] font-bold text-white">
              A
            </span>
            Ancile · Business Manager
          </div>
          <h1 className="mt-3 text-3xl font-bold">{title}</h1>
          <p className="mt-2 text-sm text-slate-300">{subtitle}</p>
        </div>

        <div className="space-y-6 px-8 py-8">
          {error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>
          ) : null}

          {done ? (
            <div className="space-y-6 text-center">
              <p className="text-sm text-slate-600">
                A confirmation email is on its way to <strong>{email}</strong>.
              </p>
              <Button type="button" className={primaryButton} onClick={() => navigate('/login?portal=client')}>
                Go to sign in
              </Button>
            </div>
          ) : resetSentTo ? (
            <div className="space-y-6 text-center">
              <p className="text-sm text-slate-600">
                If an account exists for <strong>{resetSentTo}</strong>, a reset link is on its way. It works
                once and expires in 1 hour.
              </p>
              <Button type="button" className={primaryButton} onClick={() => navigate('/login?portal=client')}>
                Back to sign in
              </Button>
            </div>
          ) : linkState === 'checking' ? (
            <p className="text-center text-sm text-slate-600">Checking your link…</p>
          ) : linkState === 'used' || linkState === 'expired' || linkState === 'invalid' ? (
            <div className="space-y-4 text-center">
              <p className="text-sm text-slate-600">
                {linkState === 'used' ? (
                  <>
                    A password has already been set for <strong>{email}</strong> using this link, so it can't be
                    used again.{' '}
                    {linkKind === 'welcome' ? 'Sign in with your password.' : 'Sign in, or request a new link.'}
                  </>
                ) : linkState === 'expired' ? (
                  <>This reset link has expired. Request a new one below.</>
                ) : (
                  <>This link isn't valid. Request a new one below, or sign in with your password.</>
                )}
              </p>
              <Button type="button" className={primaryButton} onClick={() => navigate('/login?portal=client')}>
                Go to sign in
              </Button>
              <Button type="button" variant="outline" className="w-full" onClick={requestNewLink}>
                Send me a new link
              </Button>
            </div>
          ) : linkState === 'valid' ? (
            <form className="space-y-4" onSubmit={passwordForm.handleSubmit(onPasswordSubmit)}>
              <p className="text-sm text-slate-600">
                Account: <strong>{email}</strong>
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="set-password-new">Create password</Label>
                <Input
                  id="set-password-new"
                  type="password"
                  autoComplete="new-password"
                  aria-invalid={!!passwordForm.formState.errors.newPassword}
                  {...passwordForm.register('newPassword')}
                />
                {passwordForm.formState.errors.newPassword ? (
                  <p className="text-sm text-red-600">{passwordForm.formState.errors.newPassword.message}</p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="set-password-confirm">Confirm password</Label>
                <Input
                  id="set-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  aria-invalid={!!passwordForm.formState.errors.confirmPassword}
                  {...passwordForm.register('confirmPassword')}
                />
                {passwordForm.formState.errors.confirmPassword ? (
                  <p className="text-sm text-red-600">{passwordForm.formState.errors.confirmPassword.message}</p>
                ) : null}
              </div>
              <Button type="submit" className={primaryButton} disabled={submitting}>
                {submitting ? 'Setting password…' : 'Set password'}
              </Button>
            </form>
          ) : (
            <form className="space-y-4" onSubmit={emailForm.handleSubmit(onRequestReset)}>
              <div className="space-y-1.5">
                <Label htmlFor="set-password-email">Email</Label>
                <Input
                  id="set-password-email"
                  type="email"
                  autoComplete="username"
                  aria-invalid={!!emailForm.formState.errors.email}
                  {...emailForm.register('email')}
                />
                {emailForm.formState.errors.email ? (
                  <p className="text-sm text-red-600">{emailForm.formState.errors.email.message}</p>
                ) : null}
              </div>
              <Button type="submit" className={primaryButton} disabled={submitting}>
                {submitting ? 'Sending…' : 'Send reset link'}
              </Button>
            </form>
          )}

          {!done && !resetSentTo ? (
            <div className="text-center text-sm text-slate-600">
              <Link to="/login?portal=client" className="font-semibold text-orange-600 hover:underline">
                Back to sign in
              </Link>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
