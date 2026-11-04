import { BadgeCheck, Clock, ExternalLink, Loader2 } from 'lucide-react';
import { useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { verifyAchMicrodeposits, type ClientCardAccount } from '@/features/clientAuth/api';
import { toastPushed } from '@/features/ui/toastSlice';

interface AchVerificationPanelProps {
  accessToken: string;
  account: ClientCardAccount;
  verification: NonNullable<ClientCardAccount['achVerification']>;
  onVerified: () => void;
}

/**
 * Microdeposit verification, for a bank account that couldn't be verified
 * instantly: Stripe sends two small deposits (or one with a 6-character
 * code starting "SM") within 1-2 business days, and the client enters them
 * here to activate their ACH debit authorization.
 */
export function AchVerificationPanel({
  accessToken,
  account,
  verification,
  onVerified,
}: AchVerificationPanelProps) {
  const dispatch = useAppDispatch();
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const byCode = verification.microdepositType === 'descriptor_code';
  const arrival = verification.arrivalDate
    ? new Date(verification.arrivalDate).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
      })
    : null;
  const amountsValid = /^\d{1,2}$/.test(first) && /^\d{1,2}$/.test(second);
  const codeValid = /^SM[A-Z0-9]{4}$/i.test(code.trim());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const outcome = await verifyAchMicrodeposits(
        accessToken,
        account.clientId,
        byCode
          ? { descriptorCode: code.trim().toUpperCase() }
          : { amounts: [Number(first), Number(second)] },
      );
      if (outcome.status === 'active') {
        dispatch(
          toastPushed({
            variant: 'success',
            message: `Bank account verified${outcome.last4 ? ` (ending ${outcome.last4})` : ''} — you now pay by ACH with no card processing fee.`,
          }),
        );
        onVerified();
      } else {
        setError('Not verified yet. Please check the values and try again.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Those values did not match. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="border-t border-amber-100 bg-amber-50/60 px-5 py-5 sm:px-6">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
          <Clock className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">Verify your bank account</p>
          <p className="mt-0.5 text-xs text-slate-600">
            {byCode
              ? 'Stripe sent a small deposit with a 6-character code starting with "SM" to your bank account'
              : 'Stripe sent two small deposits to your bank account'}
            {arrival ? `, expected by ${arrival}` : ''}. Enter{' '}
            {byCode ? 'the code' : 'both amounts'} from your bank statement to activate bank
            payments.
          </p>

          <form onSubmit={submit} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            {byCode ? (
              <div className="space-y-1.5">
                <Label htmlFor="ach-verify-code" className="text-xs">
                  Statement code
                </Label>
                <Input
                  id="ach-verify-code"
                  placeholder="SM11AA"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  className="w-36 bg-white font-mono uppercase"
                />
              </div>
            ) : (
              <>
                {[
                  { id: 'ach-verify-1', label: 'First deposit', value: first, set: setFirst },
                  { id: 'ach-verify-2', label: 'Second deposit', value: second, set: setSecond },
                ].map((field) => (
                  <div key={field.id} className="space-y-1.5">
                    <Label htmlFor={field.id} className="text-xs">
                      {field.label}
                    </Label>
                    <div className="flex items-center rounded-md border border-input bg-white pl-3 text-sm focus-within:ring-2 focus-within:ring-ring">
                      <span className="text-slate-400">$0.</span>
                      <input
                        id={field.id}
                        inputMode="numeric"
                        placeholder="32"
                        maxLength={2}
                        value={field.value}
                        onChange={(e) => field.set(e.target.value.replace(/\D/g, ''))}
                        className="h-9 w-14 bg-transparent px-1 outline-none"
                      />
                    </div>
                  </div>
                ))}
              </>
            )}
            <Button type="submit" disabled={submitting || (byCode ? !codeValid : !amountsValid)}>
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <BadgeCheck className="h-4 w-4" />
              )}
              Verify
            </Button>
          </form>
          {error ? <p className="mt-2 text-xs font-medium text-red-600">{error}</p> : null}
          {verification.hostedVerificationUrl ? (
            <a
              href={verification.hostedVerificationUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
            >
              Or verify on Stripe&apos;s page
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
