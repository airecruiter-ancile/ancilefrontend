import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  completeClientPasswordReset,
  requestClientPasswordResetCode,
  verifyClientPasswordResetCode,
} from '@/features/clientAuth/api';

/**
 * Public, unauthenticated — same tier as /login, /register, /resume/:token
 * (see router.tsx). Serves two callers: `sendClientUserCredentialsEmail`'s
 * "Set your password" CTA for a brand-new ClientUser (no password usable
 * yet, since generateDefaultPassword's output is never shown to them), and
 * LoginPage.tsx's own "Forgot password?" link for an existing one. Both
 * reach the identical three-step flow (email → code → new password) — a
 * brand-new user and someone who forgot their password are indistinguishable
 * from this page's own perspective, and the backend's generic "if that email
 * is on file" response means this page can't tell the difference either.
 *
 * Three inner steps, not three routes — a route-per-step would let someone
 * bookmark/deep-link into "code" or "password" with no email ever entered;
 * keeping it as component state means the only way to reach the password
 * step is by actually completing the two steps before it in this same
 * session.
 */
type Step = 'email' | 'code' | 'password';

const emailSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
});
type EmailFormInput = z.infer<typeof emailSchema>;

const codeSchema = z.object({
  code: z
    .string()
    .trim()
    .length(6, 'Enter the 6-digit code from your email.')
    .regex(/^\d{6}$/, 'Enter the 6-digit code from your email.'),
});
type CodeFormInput = z.infer<typeof codeSchema>;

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

export default function SetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Prefilled from sendClientUserCredentialsEmail's own link
  // (`?email=<address>`) so a brand-new user doesn't have to retype what
  // they just received the email at — still a plain, editable field (not
  // locked/read-only), since LoginPage.tsx's "Forgot password?" link has no
  // email to prefill with at all.
  const prefillEmail = searchParams.get('email') ?? '';

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(prefillEmail);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const emailForm = useForm<EmailFormInput>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: prefillEmail },
  });
  const codeForm = useForm<CodeFormInput>({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: '' },
  });
  const passwordForm = useForm<PasswordFormInput>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  const onEmailSubmit = async (values: EmailFormInput) => {
    setSubmitting(true);
    setError(null);
    try {
      const message = await requestClientPasswordResetCode(values.email);
      setEmail(values.email);
      setNotice(message);
      setStep('code');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send a code right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const onCodeSubmit = async (values: CodeFormInput) => {
    setSubmitting(true);
    setError(null);
    try {
      const token = await verifyClientPasswordResetCode(email, values.code);
      setResetToken(token);
      setNotice(null);
      setStep('password');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That code is invalid or has expired.');
    } finally {
      setSubmitting(false);
    }
  };

  const onPasswordSubmit = async (values: PasswordFormInput) => {
    if (!resetToken) return;
    setSubmitting(true);
    setError(null);
    try {
      await completeClientPasswordReset(resetToken, values.newPassword, values.confirmPassword);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set your password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-slate-200">
        <div className="bg-slate-900 px-8 py-8 text-white">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-orange-500">
            <span className="flex h-5 w-5 items-center justify-center rounded bg-orange-600 text-[11px] font-bold text-white">
              A
            </span>
            Ancile · Business Manager
          </div>
          <h1 className="mt-3 text-3xl font-bold">
            {done ? 'Password set' : 'Set your password'}
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            {done
              ? 'You can now sign in with your new password.'
              : "We'll email you a code to confirm it's really you."}
          </p>
        </div>

        <div className="space-y-6 px-8 py-8">
          {done ? (
            <div className="space-y-6 text-center">
              <p className="text-sm text-slate-600">
                A confirmation email is on its way to <strong>{email}</strong>.
              </p>
              <Button
                type="button"
                className="w-full bg-orange-600 text-white hover:bg-orange-700"
                onClick={() => navigate('/login?portal=client')}
              >
                Go to sign in
              </Button>
            </div>
          ) : (
            <>
              {notice ? (
                <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-700">
                  {notice}
                </div>
              ) : null}
              {error ? (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </div>
              ) : null}

              {step === 'email' ? (
                <form className="space-y-4" onSubmit={emailForm.handleSubmit(onEmailSubmit)}>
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
                      <p className="text-sm text-red-600">
                        {emailForm.formState.errors.email.message}
                      </p>
                    ) : null}
                  </div>
                  <Button
                    type="submit"
                    className="w-full bg-orange-600 text-white hover:bg-orange-700"
                    disabled={submitting}
                  >
                    {submitting ? 'Sending…' : 'Continue'}
                  </Button>
                </form>
              ) : null}

              {step === 'code' ? (
                <form className="space-y-4" onSubmit={codeForm.handleSubmit(onCodeSubmit)}>
                  <div className="space-y-1.5">
                    <Label htmlFor="set-password-code">6-digit code</Label>
                    <Input
                      id="set-password-code"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      aria-invalid={!!codeForm.formState.errors.code}
                      {...codeForm.register('code')}
                    />
                    {codeForm.formState.errors.code ? (
                      <p className="text-sm text-red-600">
                        {codeForm.formState.errors.code.message}
                      </p>
                    ) : null}
                  </div>
                  <Button
                    type="submit"
                    className="w-full bg-orange-600 text-white hover:bg-orange-700"
                    disabled={submitting}
                  >
                    {submitting ? 'Verifying…' : 'Verify code'}
                  </Button>
                  <button
                    type="button"
                    className="block w-full text-center text-sm font-medium text-orange-600 hover:underline"
                    onClick={() => {
                      setStep('email');
                      setError(null);
                      setNotice(null);
                    }}
                  >
                    Use a different email
                  </button>
                </form>
              ) : null}

              {step === 'password' ? (
                <form className="space-y-4" onSubmit={passwordForm.handleSubmit(onPasswordSubmit)}>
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
                      <p className="text-sm text-red-600">
                        {passwordForm.formState.errors.newPassword.message}
                      </p>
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
                      <p className="text-sm text-red-600">
                        {passwordForm.formState.errors.confirmPassword.message}
                      </p>
                    ) : null}
                  </div>
                  <Button
                    type="submit"
                    className="w-full bg-orange-600 text-white hover:bg-orange-700"
                    disabled={submitting}
                  >
                    {submitting ? 'Setting password…' : 'Set password'}
                  </Button>
                </form>
              ) : null}

              <div className="text-center text-sm text-slate-600">
                <Link to="/login?portal=client" className="font-semibold text-orange-600 hover:underline">
                  Back to sign in
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
