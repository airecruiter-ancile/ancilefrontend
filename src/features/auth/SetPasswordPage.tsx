import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { completeClientPasswordReset, getSetPasswordLinkStatus } from '@/features/clientAuth/api';

/**
 * Public, unauthenticated — same tier as /login, /register, /resume/:token
 * (see router.tsx). Serves two callers: `sendClientUserCredentialsEmail`'s
 * "Set your password" CTA for a brand-new ClientUser (no password usable
 * yet, since generateDefaultPassword's output is never shown to them), and
 * LoginPage.tsx's own "Forgot password?" link for an existing one. Both
 * reach the identical two-step flow (email -> new password) — a brand-new
 * user and someone who forgot their password are indistinguishable from
 * this page's own perspective.
 *
 * 2026-10-16 — the prior email -> emailed 6-digit code -> new password flow
 * was collapsed to a plain two-step email -> new password flow, by explicit
 * product decision: there is no email-ownership verification step anymore
 * (see client-auth.service.ts's completePasswordReset doc comment for the
 * accepted tradeoff).
 *
 * Two inner steps, not two routes — a route-per-step would let someone
 * bookmark/deep-link straight into "password" with no email ever entered;
 * keeping it as component state means the only way to reach the password
 * step is by actually completing the step before it in this same session.
 */
type Step = 'email' | 'password';

/**
 * 2026-11-02 — the welcome email's link carries a one-time `token`. While
 * it's unused the page goes straight to the password step for that email;
 * once the user has set their own password the same link only shows
 * "already set — sign in". Without a token (LoginPage's "Forgot
 * password?") the page works as before.
 */
type LinkState = 'none' | 'checking' | 'valid' | 'used' | 'invalid';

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

export default function SetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Prefilled from sendClientUserCredentialsEmail's own link
  // (`?email=<address>`) so a brand-new user doesn't have to retype what
  // they just received the email at — still a plain, editable field (not
  // locked/read-only), since LoginPage.tsx's "Forgot password?" link has no
  // email to prefill with at all.
  const prefillEmail = searchParams.get('email') ?? '';
  const linkToken = searchParams.get('token');
  const [linkState, setLinkState] = useState<LinkState>(linkToken ? 'checking' : 'none');

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(prefillEmail);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const emailForm = useForm<EmailFormInput>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: prefillEmail },
  });
  const passwordForm = useForm<PasswordFormInput>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  useEffect(() => {
    if (!linkToken) return;
    let cancelled = false;
    getSetPasswordLinkStatus(linkToken)
      .then((link) => {
        if (cancelled) return;
        setLinkState(link.status);
        if (link.status !== 'invalid') {
          setEmail(link.email);
        }
        if (link.status === 'valid') {
          setStep('password');
        }
      })
      .catch(() => {
        // Couldn't check (network) — fall back to the normal flow; the
        // server still refuses a link that was already used.
        if (!cancelled) setLinkState('none');
      });
    return () => {
      cancelled = true;
    };
  }, [linkToken]);

  const onEmailSubmit = (values: EmailFormInput) => {
    setEmail(values.email);
    setError(null);
    setStep('password');
  };

  const onPasswordSubmit = async (values: PasswordFormInput) => {
    setSubmitting(true);
    setError(null);
    try {
      await completeClientPasswordReset(
        email,
        values.newPassword,
        values.confirmPassword,
        linkState === 'valid' && linkToken ? linkToken : undefined,
      );
      setDone(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not set your password.';
      if (linkState === 'valid' && /already been used/i.test(message)) {
        setLinkState('used');
      } else {
        setError(message);
      }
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
            {done
              ? 'Password set'
              : linkState === 'used'
                ? 'Password already set'
                : linkState === 'invalid'
                  ? 'Link not valid'
                  : 'Set your password'}
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            {done
              ? 'You can now sign in with your new password.'
              : linkState === 'used' || linkState === 'invalid'
                ? 'This link can no longer be used.'
                : step === 'password'
                  ? 'Choose a password for your account.'
                  : 'Enter your email to get started.'}
          </p>
        </div>

        <div className="space-y-6 px-8 py-8">
          {!done && linkState === 'checking' ? (
            <p className="text-center text-sm text-slate-600">Checking your link…</p>
          ) : !done && (linkState === 'used' || linkState === 'invalid') ? (
            <div className="space-y-6 text-center">
              <p className="text-sm text-slate-600">
                {linkState === 'used' ? (
                  <>
                    The password for <strong>{email}</strong> has already been set using this link,
                    so it can't be used again. Sign in with your password.
                  </>
                ) : (
                  <>This set-password link isn't valid. Sign in with your password instead.</>
                )}
              </p>
              <Button
                type="button"
                className="w-full bg-orange-600 text-white hover:bg-orange-700"
                onClick={() => navigate('/login?portal=client')}
              >
                Go to sign in
              </Button>
            </div>
          ) : done ? (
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
                  <Button type="submit" className="w-full bg-orange-600 text-white hover:bg-orange-700">
                    Continue
                  </Button>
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
