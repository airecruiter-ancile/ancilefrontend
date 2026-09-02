import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';

import { useAddOnboardingUserMutation } from '../api';
import { inviteSchema, type InviteFormInput } from '../schemas';
import type { UserInvite } from '../types';
import { useIsFormValid } from '../useIsFormValid';

interface UsersStepProps {
  initial?: UserInvite[];
  customerId?: string;
  onSubmit: (users: UserInvite[]) => void;
  onBack: () => void;
}

export function UsersStep({
  initial,
  customerId,
  onSubmit,
  onBack,
}: UsersStepProps) {
  const dispatch = useAppDispatch();
  const [addUserMutation, { isLoading: isSaving }] = useAddOnboardingUserMutation();
  // No auto-seeded primary contact — the list starts empty and the admin
  // adds every user explicitly. Whoever is added first becomes PRIMARY.
  const [users, setUsers] = useState<UserInvite[]>(() => initial ?? []);

  const form = useForm<InviteFormInput>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { fullName: '', email: '' },
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    setError,
    formState: { errors },
  } = form;

  const isAddFormValid = useIsFormValid(control, inviteSchema);

  const addUser = async (values: InviteFormInput) => {
    if (
      users.some((u) => u.email.toLowerCase() === values.email.toLowerCase())
    ) {
      setError('email', {
        type: 'duplicate',
        message: 'That email is already in the invite list.',
      });
      return;
    }

    const isPrimary = users.length === 0;

    if (!customerId) {
      // No customer to save against yet — shouldn't happen this late in the
      // wizard, but fall back to local-only rather than blocking the admin.
      setUsers((prev) => [...prev, { id: crypto.randomUUID(), fullName: values.fullName, email: values.email, isPrimary }]);
      reset({ fullName: '', email: '' });
      return;
    }

    try {
      const created = await addUserMutation({
        customerId,
        email: values.email,
        name: values.fullName,
        isPrimary,
      }).unwrap();
      setUsers((prev) => [...prev, { id: created.id, fullName: values.fullName, email: values.email, isPrimary }]);
      // Values are only cleared on success — a rejected submission (caught
      // below) leaves the typed name/email exactly as entered so the admin
      // can fix and resubmit without retyping.
      reset({ fullName: '', email: '' });
      dispatch(toastPushed({ variant: 'success', message: `${values.fullName} added and saved.` }));
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to save the user. Please try again.');

      if (isDuplicateConflict(parsed)) {
        dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
        // No message here — the banner above already says it. Setting the
        // error with an empty message still marks the field invalid (red
        // border via aria-invalid), it just skips the redundant repeat
        // underneath the input.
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
        <h2 className="text-base font-semibold">Add client users</h2>
        <p className="text-sm text-muted-foreground">
          Each user receives an email invitation to activate their Funnel
          account (BRD §13). The first user you add is marked primary.
        </p>
      </div>

      <form
        onSubmit={handleSubmit(addUser)}
        className="rounded-lg border bg-muted/30 p-4"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_1fr_auto]">
          <div className="space-y-1.5">
            <Label htmlFor="u-name">Full name *</Label>
            <Input
              id="u-name"
              placeholder="User full name"
              disabled={isSaving}
              aria-invalid={!!errors.fullName}
              {...register('fullName')}
            />
            {errors.fullName ? (
              <p className="text-xs font-medium text-destructive">
                {errors.fullName.message}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="u-email">Email *</Label>
            <Input
              id="u-email"
              type="email"
              placeholder="user@company.com"
              disabled={isSaving}
              aria-invalid={!!errors.email}
              {...register('email')}
            />
            {errors.email ? (
              <p className="text-xs font-medium text-destructive">
                {errors.email.message}
              </p>
            ) : null}
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={isSaving || !isAddFormValid}>
              {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Add
            </Button>
          </div>
        </div>
      </form>

      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button
          type="button"
          onClick={() => {
            if (users.length === 0) {
              dispatch(toastPushed({ variant: 'destructive', message: 'Add at least one user before continuing.' }));
              return;
            }
            onSubmit(users);
          }}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
