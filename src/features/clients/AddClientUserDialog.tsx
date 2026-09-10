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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { parseApiError } from '@/lib/api/apiError';
import { selectSession } from '@/features/auth/authSlice';
import { useAddClientUserMutation, useGetClientsQuery } from '@/features/clients/api';
import { useGetClientUsersQuery } from '@/features/clientUsers/api';
import { toastPushed } from '@/features/ui/toastSlice';

type Mode = 'new' | 'existing';

// 2026-09-10 (redesign) — two tabs instead of one form + a dropdown toggle:
// "New user" (the original single fullName/email form) and "Existing user"
// (pick any number of known people at once — a real multi-select, not a
// single pick). `superRefine` instead of a discriminated union: react-hook-form's
// typed fields stay simple (every field always exists on Values), and the
// per-mode requirement is just which ones actually need to be non-empty.
const schema = z
  .object({
    mode: z.enum(['new', 'existing']),
    fullName: z.string().optional(),
    email: z.string().optional(),
    personIds: z.array(z.string()).optional(),
    clientIds: z.array(z.string()).min(1, 'Select at least one customer'),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'new') {
      if (!data.fullName || data.fullName.trim().length < 2) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fullName'], message: 'Full name is required' });
      }
      if (!data.email || !z.string().email().safeParse(data.email).success) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['email'], message: 'Enter a valid email address' });
      }
    } else if (!data.personIds || data.personIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['personIds'],
        message: 'Select at least one existing user',
      });
    }
  });

type Values = z.infer<typeof schema>;

interface AddClientUserDialogProps {
  defaultClientId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const emptyValues = (defaultClientId: string): Values => ({
  mode: 'new',
  fullName: '',
  email: '',
  personIds: [],
  clientIds: defaultClientId ? [defaultClientId] : [],
});

export function AddClientUserDialog({
  defaultClientId,
  open,
  onOpenChange,
}: AddClientUserDialogProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const { data: allClients = [] } = useGetClientsQuery();
  const { data: existingUsers = [] } = useGetClientUsersQuery();
  const [addClientUser, { isLoading }] = useAddClientUserMutation();

  const sortedExistingUsers = useMemo(
    () => [...existingUsers].sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [existingUsers],
  );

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

  // The "Existing user" picker must obey the same same-company rule as the
  // Customers checklist below — a Company Two person picked for a Company
  // One client would just 409 on submit (assertSameCompany, backend), but
  // hiding the invalid pick here is better than letting it fail after the
  // fact. `ClientUserAssignment` doesn't carry the numeric companyId
  // (`clientId` there is the real Client.id, a different uuid space from
  // this dialog's own — see AddClientUserDialog's other company-scoping
  // comments), so this matches on `companyName` instead, which the backend
  // already guarantees unique.
  const effectiveCompanyName = companies.find((co) => co.id === effectiveCompanyId)?.name;
  const existingUsersForCompany = useMemo(
    () =>
      effectiveCompanyName === undefined
        ? []
        : sortedExistingUsers.filter((u) =>
            u.assignments.some((a) => a.companyName === effectiveCompanyName),
          ),
    [sortedExistingUsers, effectiveCompanyName],
  );

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: emptyValues(defaultClientId),
  });

  const mode = watch('mode');

  useEffect(() => {
    if (!open) return;
    setSelectedCompanyId('');
    reset(emptyValues(defaultClientId));
  }, [open, defaultClientId, reset]);

  const nameFor = (clientId: string) => {
    const c = allClients.find((c2) => c2.id === clientId);
    return c ? (c.clientName ?? c.name) : clientId;
  };

  // Every (person, client) combination attempted independently
  // (Promise.allSettled), never a sequential loop that aborts on the first
  // failure — a client already mapped to one of the selected people (very
  // common for the default-checked client) must not block every other
  // combination in the same submit. `createOneClientUser`'s own
  // find-or-create-by-email makes a repeat call for the same email always
  // safe, whether that email is brand new or one of several picked here.
  const onSubmit = async (values: Values) => {
    const jobs =
      values.mode === 'new'
        ? values.clientIds.map((clientId) => ({
            clientId,
            personId: undefined as string | undefined,
            fullName: values.fullName!,
            email: values.email!,
            personLabel: values.fullName!,
          }))
        : values.clientIds.flatMap((clientId) =>
            (values.personIds ?? []).map((personId) => {
              const person = sortedExistingUsers.find((u) => u.id === personId);
              return {
                clientId,
                personId,
                fullName: person?.fullName ?? '',
                email: person?.email ?? '',
                personLabel: person?.fullName ?? personId,
              };
            }),
          );

    const results = await Promise.allSettled(
      jobs.map((job) =>
        addClientUser({
          clientId: job.clientId,
          fullName: job.fullName,
          email: job.email,
          actor: session?.displayName ?? 'BM Admin',
        })
          .unwrap()
          .then(() => job),
      ),
    );

    const succeeded: typeof jobs = [];
    const failed: { job: (typeof jobs)[number]; message: string }[] = [];
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        succeeded.push(jobs[i]);
      } else {
        const { message } = parseApiError(r.reason, 'Could not create user for this client.');
        failed.push({ job: jobs[i], message });
      }
    });

    const describe = (job: (typeof jobs)[number]) => `${job.personLabel} → ${nameFor(job.clientId)}`;

    if (failed.length === 0) {
      dispatch(
        toastPushed({
          variant: 'success',
          message:
            jobs.length > 1
              ? `${jobs.length} invitation(s) sent.`
              : `${jobs[0]?.personLabel} invited — invitation email sent.`,
        }),
      );
      onOpenChange(false);
      return;
    }

    if (succeeded.length > 0) {
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Invited: ${succeeded.map(describe).join(', ')}.`,
        }),
      );
    }
    dispatch(
      toastPushed({
        variant: 'destructive',
        message: failed.map(({ job, message }) => `${describe(job)}: ${message}`).join(' '),
      }),
    );
    // Keep the dialog open with only what failed still selected, so retrying
    // doesn't re-hit the combinations that already succeeded.
    reset({
      ...values,
      clientIds: [...new Set(failed.map((f) => f.job.clientId))],
      personIds:
        values.mode === 'existing'
          ? [...new Set(failed.map((f) => f.job.personId).filter((id): id is string => !!id))]
          : values.personIds,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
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

          <Tabs
            value={mode}
            onValueChange={(v) => setValue('mode', v as Mode, { shouldValidate: true })}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="new">New user</TabsTrigger>
              <TabsTrigger value="existing" disabled={existingUsersForCompany.length === 0}>
                Existing user
              </TabsTrigger>
            </TabsList>

            <TabsContent value="new" className="space-y-4 pt-4">
              <div className="space-y-1.5">
                <Label htmlFor="acu-full-name">
                  Full Name <span className="text-destructive">*</span>
                </Label>
                <Input id="acu-full-name" placeholder="User's full name" {...register('fullName')} />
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
                {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
              </div>
            </TabsContent>

            <TabsContent value="existing" className="space-y-1.5 pt-4">
              <Label>
                Pick one or more people <span className="text-destructive">*</span>
              </Label>
              <p className="text-xs text-muted-foreground">
                Each person picked is mapped to every customer checked below.
              </p>
              <Controller
                name="personIds"
                control={control}
                render={({ field }) => (
                  <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border px-3 py-2">
                    {effectiveCompanyId === undefined ? (
                      <p className="text-xs text-muted-foreground">Select a company first.</p>
                    ) : existingUsersForCompany.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No existing users in this company.
                      </p>
                    ) : (
                      existingUsersForCompany.map((u) => {
                        const checked = (field.value ?? []).includes(u.id);
                        return (
                          <label key={u.id} className="flex items-center gap-2 py-1 text-sm">
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-gray-300"
                              checked={checked}
                              onChange={(e) => {
                                const current = field.value ?? [];
                                field.onChange(
                                  e.target.checked
                                    ? [...current, u.id]
                                    : current.filter((id) => id !== u.id),
                                );
                              }}
                            />
                            <span className="truncate">
                              {u.fullName} <span className="text-muted-foreground">— {u.email}</span>
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                )}
              />
              {errors.personIds && (
                <p className="text-xs text-destructive">{errors.personIds.message}</p>
              )}
            </TabsContent>
          </Tabs>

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
                  setValue('personIds', []);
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
              Mapped to every customer checked below — one login, several clients.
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
