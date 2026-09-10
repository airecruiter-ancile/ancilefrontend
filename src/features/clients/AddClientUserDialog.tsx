import { zodResolver } from '@hookform/resolvers/zod';
import { Info } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { parseApiError } from '@/lib/api/apiError';
import { selectSession } from '@/features/auth/authSlice';
import { useAddClientUserMutation, useGetClientsQuery } from '@/features/clients/api';
import { toastPushed } from '@/features/ui/toastSlice';

// 2026-09-09 (client-user-multi-client): one person can now be mapped to
// several clients — clientIds is a real multi-select, not a single pick.
const schema = z.object({
  fullName: z.string().min(2, 'Full name is required'),
  email: z.string().email('Enter a valid email address'),
  clientIds: z.array(z.string()).min(1, 'Select at least one customer'),
});

type Values = z.infer<typeof schema>;

interface AddClientUserDialogProps {
  defaultClientId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddClientUserDialog({
  defaultClientId,
  open,
  onOpenChange,
}: AddClientUserDialogProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const { data: allClients = [] } = useGetClientsQuery();
  const [addClientUser, { isLoading }] = useAddClientUserMutation();

  // A person may be mapped to several clients, but only within one company
  // (2026-09-10) — opened from a specific client's Users tab, that client's
  // company is implicit; opened from the global Client Users page
  // (defaultClientId === ''), staff must pick a company first.
  const isGlobalEntry = defaultClientId === '';
  const defaultCompanyId = allClients.find((c) => c.id === defaultClientId)?.companyId;
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const effectiveCompanyId = isGlobalEntry
    ? selectedCompanyId
      ? Number(selectedCompanyId)
      : undefined
    : defaultCompanyId;

  const companies = useMemo(() => {
    const byId = new Map<number, string>();
    for (const c of allClients) {
      if (c.companyId !== undefined) byId.set(c.companyId, c.name);
    }
    return [...byId.entries()].map(([id, name]) => ({ id, name }));
  }, [allClients]);

  const selectableClients = useMemo(
    () => allClients.filter((c) => c.companyId === effectiveCompanyId),
    [allClients, effectiveCompanyId],
  );

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: '',
      email: '',
      clientIds: defaultClientId ? [defaultClientId] : [],
    },
  });

  useEffect(() => {
    if (!open) return;
    setSelectedCompanyId('');
    reset({ fullName: '', email: '', clientIds: defaultClientId ? [defaultClientId] : [] });
  }, [open, defaultClientId, reset]);

  // One clientId per call (createOneClientUser's own find-or-create-by-email
  // reuses the same person across calls). Each selected client is attempted
  // independently (Promise.allSettled) rather than a sequential loop that
  // aborts on the first failure — the default-checked client (the one the
  // dialog was opened from) very often already has this person assigned, so
  // a single 409 there must not block a genuinely new client also selected
  // in the same submit. A concurrent upsert race on the very first
  // (person-creating) call is still not a concern: `createOneClientUser`
  // upserts-by-email then creates the assignment inside one DB transaction
  // per call, so parallel calls for the same email just upsert the same row.
  const onSubmit = async (values: Values) => {
    const results = await Promise.allSettled(
      values.clientIds.map((clientId) =>
        addClientUser({
          clientId,
          fullName: values.fullName,
          email: values.email,
          actor: session?.displayName ?? 'BM Admin',
        })
          .unwrap()
          .then(() => clientId),
      ),
    );

    const succeededIds = new Set<string>();
    const failed: { clientId: string; message: string }[] = [];
    results.forEach((r, i) => {
      const clientId = values.clientIds[i];
      if (r.status === 'fulfilled') {
        succeededIds.add(clientId);
      } else {
        const { message } = parseApiError(r.reason, 'Could not create user for this client.');
        failed.push({ clientId, message });
      }
    });

    const nameFor = (clientId: string) => {
      const c = allClients.find((c2) => c2.id === clientId);
      return c ? (c.clientName ?? c.name) : clientId;
    };

    if (failed.length === 0) {
      dispatch(
        toastPushed({
          variant: 'success',
          message:
            values.clientIds.length > 1
              ? `${values.fullName} invited to ${values.clientIds.length} clients — invitation email sent.`
              : `${values.fullName} invited — invitation email sent.`,
        }),
      );
      onOpenChange(false);
      return;
    }

    if (succeededIds.size > 0) {
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${values.fullName} invited to ${[...succeededIds].map(nameFor).join(', ')}.`,
        }),
      );
    }
    dispatch(
      toastPushed({
        variant: 'destructive',
        message: failed.map(({ clientId, message }) => `${nameFor(clientId)}: ${message}`).join(' '),
      }),
    );
    // Keep the dialog open with only the still-failing clients selected (and
    // the typed name/email intact) so retrying doesn't re-hit the clients
    // that already succeeded.
    reset({ fullName: values.fullName, email: values.email, clientIds: failed.map((f) => f.clientId) });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add Client User</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-1">

          {/* Info banner */}
          <div className="flex items-start gap-3 rounded-md bg-blue-50 border border-blue-200 px-4 py-3 text-[13px] text-blue-700">
            <Info className="h-4 w-4 mt-0.5 shrink-0 text-blue-500" aria-hidden />
            <span>
              The user will receive an email invitation to activate their Funnel
              account. Their record will be pushed to Funnel automatically.
            </span>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="acu-full-name">
              Full Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="acu-full-name"
              placeholder="User's full name"
              {...register('fullName')}
            />
            {errors.fullName && (
              <p className="text-xs text-destructive">{errors.fullName.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="acu-email">
              Email Address <span className="text-destructive">*</span>
            </Label>
            <Input
              id="acu-email"
              type="email"
              placeholder="user@company.com"
              {...register('email')}
            />
            {errors.email && (
              <p className="text-xs text-destructive">{errors.email.message}</p>
            )}
          </div>

          {isGlobalEntry && (
            <div className="space-y-1.5">
              <Label>
                Company <span className="text-destructive">*</span>
              </Label>
              <Select
                value={selectedCompanyId}
                onValueChange={(v) => {
                  setSelectedCompanyId(v);
                  setValue('clientIds', []);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a company" />
                </SelectTrigger>
                <SelectContent>
                  {companies.map((co) => (
                    <SelectItem key={co.id} value={String(co.id)}>
                      {co.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                A person can only be mapped to clients within one company.
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>
              Customers <span className="text-destructive">*</span>
            </Label>
            <p className="text-xs text-muted-foreground">
              This person will be mapped to every customer checked below — one login, several clients.
            </p>
            <Controller
              name="clientIds"
              control={control}
              render={({ field }) => (
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border px-3 py-2">
                  {effectiveCompanyId === undefined ? (
                    <p className="text-xs text-muted-foreground">Select a company first.</p>
                  ) : selectableClients.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No customers available.</p>
                  ) : (
                    selectableClients.map((c) => {
                      const checked = field.value.includes(c.id);
                      return (
                        <label key={c.id} className="flex items-center gap-2 py-1 text-sm">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-gray-300"
                            checked={checked}
                            onChange={(e) => {
                              field.onChange(
                                e.target.checked
                                  ? [...field.value, c.id]
                                  : field.value.filter((id: string) => id !== c.id),
                              );
                            }}
                          />
                          {c.clientName ?? c.name}
                        </label>
                      );
                    })
                  )}
                </div>
              )}
            />
            {errors.clientIds && (
              <p className="text-xs text-destructive">{errors.clientIds.message}</p>
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? 'Sending…' : 'Create User & Send Invite'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
