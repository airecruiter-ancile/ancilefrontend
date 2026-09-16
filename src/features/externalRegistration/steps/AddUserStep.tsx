import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useIsFormValid } from '@/features/onboarding/useIsFormValid';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';
import { generateId } from '@/lib/uuid';

import { useAddExternalUserMutation, useCheckExternalEmailStatusQuery } from '../api';
import { externalInviteSchema, type ExternalInviteFormInput } from '../schemas';
import type { UserInvite } from '../types';

interface AddUserStepProps {
  initial?: UserInvite[];
  customerId?: string;
  /** Only set when the Company step targeted an *existing* company — a
   * brand-new one can't already have anyone on it, so the live email-check
   * below is skipped entirely when this is undefined. */
  companyId?: number;
  onSubmit: (users: UserInvite[]) => void;
  onBack: () => void;
}

const DEBOUNCE_MS = 400;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Mirrors the internal onboarding wizard's UsersStep.tsx: the primary
 * contact from the company step already exists as a ClientUser row (created
 * atomically with the customer — see CustomerRepository.createWithPrimaryUser)
 * and is pre-seeded into `initial` by ExternalRegistrationPage, so this step
 * shows it as already added and only needs to offer an optional secondary
 * user, not ask the registrant to re-type their own details a second time.
 */
export function AddUserStep({ initial, customerId, companyId, onSubmit, onBack }: AddUserStepProps) {
  const dispatch = useAppDispatch();
  const [addUserMutation, { isLoading: isSaving }] = useAddExternalUserMutation();
  const [users, setUsers] = useState<UserInvite[]>(() => initial ?? []);

  const { register, handleSubmit, control, reset, setError, formState: { errors } } = useForm<ExternalInviteFormInput>({
    resolver: zodResolver(externalInviteSchema),
    defaultValues: { fullName: '', email: '' },
  });
  const isAddFormValid = useIsFormValid(control, externalInviteSchema);

  // Live email check — a "warn before you click Add" UX, not a submit
  // blocker: the debounced check is inherently a moment stale by the time it
  // resolves, so the mutation's own submit-time 409 handling below stays the
  // authoritative check either way.
  const emailValue = useWatch({ control, name: 'email' });
  const [debouncedEmail, setDebouncedEmail] = useState('');
  useEffect(() => {
    if (companyId === undefined) {
      setDebouncedEmail('');
      return;
    }
    const trimmed = (emailValue ?? '').trim().toLowerCase();
    const timer = setTimeout(() => setDebouncedEmail(trimmed), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [emailValue, companyId]);

  const { data: emailStatus } = useCheckExternalEmailStatusQuery(
    { email: debouncedEmail, companyId: companyId! },
    { skip: companyId === undefined || !EMAIL_SHAPE.test(debouncedEmail) },
  );

  const addUser = async (values: ExternalInviteFormInput) => {
    if (users.some((u) => u.email.toLowerCase() === values.email.toLowerCase())) {
      setError('email', { type: 'duplicate', message: 'That email is already in the invite list.' });
      return;
    }

    if (!customerId) {
      setUsers((prev) => [...prev, { id: generateId(), fullName: values.fullName, email: values.email, isPrimary: false }]);
      reset({ fullName: '', email: '' });
      return;
    }

    try {
      const created = await addUserMutation({ customerId, email: values.email, name: values.fullName, isPrimary: false }).unwrap();
      setUsers((prev) => [...prev, { id: created.id, fullName: values.fullName, email: values.email, isPrimary: false }]);
      reset({ fullName: '', email: '' });
      dispatch(toastPushed({ variant: 'success', message: `${values.fullName} added.` }));
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to save the user. Please try again.');

      if (isDuplicateConflict(parsed)) {
        dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
        setError('email', { type: 'server' });
        return;
      }

      if (isFieldValidationError(parsed)) {
        for (const fieldError of parsed.fields!) {
          if (fieldError.field === 'email' || fieldError.field === 'name') {
            setError(fieldError.field === 'name' ? 'fullName' : 'email', { type: 'server', message: fieldError.message });
          }
        }
        return;
      }

      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Account users</h2>
        <p className="text-sm text-slate-600">
          Your primary contact receives an email invitation to activate their Funnel account once your registration
          is approved. Optionally add a secondary user too — they can also be invited afterwards from the client's
          user management page.
        </p>
      </div>

      {users.length > 0 ? (
        <div className="space-y-2">
          {users.map((u) => (
            <div
              key={u.id}
              className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <div className="flex-1">
                <div className="font-medium">{u.fullName}</div>
                <div className="text-emerald-700/80">{u.email}</div>
              </div>
              <Badge variant={u.isPrimary ? 'info' : 'muted'}>
                {u.isPrimary ? 'Primary' : 'Secondary'}
              </Badge>
            </div>
          ))}
        </div>
      ) : null}

      <form onSubmit={handleSubmit(addUser)} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_1fr_auto]">
          <div className="space-y-1.5">
            <Label>Full name *</Label>
            <Input
              placeholder="User full name"
              disabled={isSaving}
              aria-invalid={!!errors.fullName}
              {...register('fullName')}
            />
            {errors.fullName ? <p className="text-xs font-medium text-destructive">{errors.fullName.message}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label>Email *</Label>
            <Input
              type="email"
              placeholder="user@company.com"
              disabled={isSaving}
              aria-invalid={!!errors.email}
              {...register('email')}
            />
            {errors.email ? <p className="text-xs font-medium text-destructive">{errors.email.message}</p> : null}
          </div>
          <div className="flex items-end">
            <Button
              type="submit"
              disabled={isSaving || !isAddFormValid || emailStatus?.status === 'different_company'}
            >
              {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserPlus className="mr-2 h-4 w-4" />}
              Add secondary
            </Button>
          </div>
          {emailStatus?.status === 'mapped' ? (
            <p className="md:col-span-3 text-xs font-medium text-emerald-700">
              This email is already registered under this company — they'll be added to it.
            </p>
          ) : emailStatus?.status === 'different_company' ? (
            <p className="md:col-span-3 text-xs font-medium text-destructive">
              This email is already registered under a different company and can't be used here.
            </p>
          ) : null}
        </div>
      </form>

      <div className="flex justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack} disabled={isSaving}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
        <div className="flex gap-2">
          {/* Mirrors the internal wizard's UsersStep.tsx footer: the primary
              contact is already saved by this point (pre-seeded from the
              Company step), so the only thing left to optionally skip is the
              secondary user — Skip and Continue are otherwise equivalent here,
              kept as two buttons purely for the same familiar layout. */}
          <Button type="button" variant="outline" onClick={() => onSubmit(users)} disabled={isSaving}>
            Skip
          </Button>
          <Button
            type="button"
            disabled={isSaving}
            onClick={() => {
              if (users.length === 0) {
                dispatch(toastPushed({ variant: 'destructive', message: 'Add the primary user before continuing.' }));
                return;
              }
              onSubmit(users);
            }}
          >
            Continue
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
