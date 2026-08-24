import { zodResolver } from '@hookform/resolvers/zod';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import { inviteSchema, type InviteFormInput } from '../schemas';
import type { UserInvite } from '../types';

interface UsersStepProps {
  initial?: UserInvite[];
  primaryContact: { fullName: string; email: string };
  onSubmit: (users: UserInvite[]) => void;
  onBack: () => void;
}

export function UsersStep({
  initial,
  primaryContact,
  onSubmit,
  onBack,
}: UsersStepProps) {
  const [users, setUsers] = useState<UserInvite[]>(() => {
    if (initial && initial.length > 0) return initial;
    return [
      {
        id: crypto.randomUUID(),
        fullName: primaryContact.fullName,
        email: primaryContact.email,
        isPrimary: true,
      },
    ];
  });

  const form = useForm<InviteFormInput>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { fullName: '', email: '' },
  });

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = form;

  const addUser = (values: InviteFormInput) => {
    if (
      users.some((u) => u.email.toLowerCase() === values.email.toLowerCase())
    ) {
      setError('email', {
        type: 'duplicate',
        message: 'That email is already in the invite list.',
      });
      return;
    }
    setUsers((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        fullName: values.fullName,
        email: values.email,
        isPrimary: false,
      },
    ]);
    reset({ fullName: '', email: '' });
  };

  const removeUser = (id: string) => {
    setUsers((prev) => prev.filter((u) => u.id !== id || u.isPrimary));
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Add client users</h2>
        <p className="text-sm text-muted-foreground">
          Each user receives an email invitation to activate their Funnel
          account (BRD §13). The primary contact is added by default.
        </p>
      </div>

      <form
        onSubmit={handleSubmit(addUser)}
        className="rounded-lg border bg-muted/30 p-4"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_1fr_auto]">
          <div className="space-y-1.5">
            <Label htmlFor="u-name">Full name *</Label>
            <Input id="u-name" placeholder="User full name" {...register('fullName')} />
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
              {...register('email')}
            />
            {errors.email ? (
              <p className="text-xs font-medium text-destructive">
                {errors.email.message}
              </p>
            ) : null}
          </div>
          <div className="flex items-end">
            <Button type="submit">Add</Button>
          </div>
        </div>
      </form>

      <div className="rounded-lg border">
        <div className="border-b bg-muted/40 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Users to be invited ({users.length})
        </div>
        <ul className="divide-y">
          {users.map((u) => (
            <li key={u.id} className="flex items-center justify-between p-3">
              <div>
                <div className="font-medium text-sm">{u.fullName}</div>
                <div className="text-xs text-muted-foreground">{u.email}</div>
              </div>
              <div className="flex items-center gap-2">
                {u.isPrimary ? (
                  <Badge variant="secondary">Primary contact</Badge>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${u.fullName}`}
                    onClick={() => removeUser(u.id)}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button type="button" onClick={() => onSubmit(users)}>
          Next: Review &amp; activate
        </Button>
      </div>
    </div>
  );
}
