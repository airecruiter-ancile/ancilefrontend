import { zodResolver } from '@hookform/resolvers/zod';
import { Info } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { CompanySearchInput, type CompanyOption } from '@/components/CompanySearchInput';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { parseApiError } from '@/lib/api/apiError';
import { selectSession } from '@/features/auth/authSlice';
import { useAddClientUserMutation, useGetClientsQuery } from '@/features/clients/api';
import { useGetCompaniesDropdownQuery } from '@/features/clients/directoryApi';
import { useDeactivateClientUserMutation, useGetClientUsersDropdownQuery } from '@/features/clientUsers/api';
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

// A `data = []` destructuring default creates a brand-new array reference
// on every render for as long as the query's own `data` is `undefined`
// (still loading, or a fresh unauthenticated context) — that unstable
// reference then flows into every useMemo/useEffect below that depends on
// it, retriggering them each render and cascading into the pre-check
// effect's own reset() call. One shared, referentially-stable empty array
// for every `data = ...` fallback below breaks that cascade at the root.
const EMPTY: never[] = [];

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
  const { data: allClients = EMPTY } = useGetClientsQuery();
  const { data: existingUsers = EMPTY } = useGetClientUsersDropdownQuery();
  const { data: allCompanies = EMPTY } = useGetCompaniesDropdownQuery();
  const [addClientUser, { isLoading }] = useAddClientUserMutation();
  const [deactivateUser] = useDeactivateClientUserMutation();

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
  const [selectedCompany, setSelectedCompany] = useState<CompanyOption | null>(null);
  const effectiveCompanyId = isGlobalEntry ? selectedCompany?.companyId : defaultCompanyId;

  // 2026-09-15 — switched from deriving the company list off allClients
  // (which silently hid any company with zero clients yet) to the real
  // companies/dropdown endpoint, now that the picker itself is a typeahead
  // rather than a full <Select> — same data useGetCompaniesDropdownQuery
  // already backs everywhere else.
  const searchCompanies = (query: string): { data: CompanyOption[]; isFetching: boolean } => {
    const q = query.trim().toLowerCase();
    return {
      data:
        q === ''
          ? []
          : allCompanies.filter((c) => c.companyName.toLowerCase().includes(q)).slice(0, 10),
      isFetching: false,
    };
  };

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
  const effectiveCompanyName = isGlobalEntry
    ? selectedCompany?.companyName
    : allClients.find((c) => c.id === defaultClientId)?.name;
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

  // The pre-checked baseline at dialog-open time — everyone already mapped
  // to defaultClientId. Diffed against the live `personIds` field on submit
  // so unchecking one of these means "remove that mapping," the flip side
  // of checking someone new (see onSubmit below).
  const [initialPersonIds, setInitialPersonIds] = useState<string[]>([]);

  // Opened from a specific client (not the global Add User flow) whose
  // Users tab already lists someone — pre-check that same person in the
  // "Existing user" tab, since they're the obvious default: staff opening
  // "Add User" from here most often means "map this person to one more
  // client too," not "start from a blank slate." Matched by clientName (not
  // the assignment's own clientId — a different uuid space entirely, see
  // this file's other company-scoping comments), which the backend only
  // guarantees unique per company — safe here since a defaultClientId
  // always pins one specific company anyway.
  useEffect(() => {
    if (!open) return;
    setSelectedCompany(null);
    const defaultClient = allClients.find((c) => c.id === defaultClientId);
    const defaultClientName = defaultClient?.clientName ?? defaultClient?.name;
    const defaultPersonIds = defaultClientName
      ? sortedExistingUsers
          .filter((u) => u.assignments.some((a) => a.clientName === defaultClientName))
          .map((u) => u.id)
      : [];
    setInitialPersonIds(defaultPersonIds);
    reset({ ...emptyValues(defaultClientId), personIds: defaultPersonIds });
  }, [open, defaultClientId, reset, allClients, sortedExistingUsers]);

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
    const allJobs =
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

    // A pre-checked existing person is very often already mapped to the
    // default-checked client (that's the whole point of pre-checking them)
    // — submitting that exact combo would just 409 as a duplicate every
    // time. Skip those before ever calling the API, rather than attempt and
    // fail; a combo that's already true needs no action, and a genuinely
    // new one (an additional client checked for that same person) still
    // goes through normally.
    const jobs = allJobs.filter((job) => {
      if (job.personId === undefined) return true;
      const person = sortedExistingUsers.find((u) => u.id === job.personId);
      const clientName = nameFor(job.clientId);
      return !person?.assignments.some((a) => a.clientName === clientName);
    });
    const alreadyMapped = allJobs.filter((job) => !jobs.includes(job));

    // The flip side of checking someone new: unchecking someone who was
    // pre-checked (already mapped to defaultClientId) means "remove that
    // mapping." Only meaningful for defaultClientId — the one client whose
    // mapping the pre-check baseline actually reflects — matched via
    // clientName for the same uuid-space reason as the rest of this file.
    const uncheckedPersonIds = initialPersonIds.filter(
      (id) => !(values.personIds ?? []).includes(id),
    );
    const removeJobs = uncheckedPersonIds
      .map((personId) => {
        const person = sortedExistingUsers.find((u) => u.id === personId);
        const assignment = person?.assignments.find(
          (a) => a.clientName === nameFor(defaultClientId),
        );
        return assignment && person
          ? { assignmentId: assignment.assignmentId, personLabel: person.fullName }
          : null;
      })
      .filter((j): j is { assignmentId: string; personLabel: string } => j !== null);

    if (jobs.length === 0 && removeJobs.length === 0) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message:
            alreadyMapped.length > 0
              ? 'Everyone selected is already mapped to every client checked — nothing to add.'
              : 'No changes to make.',
        }),
      );
      return;
    }

    const [addResults, removeResults] = await Promise.all([
      Promise.allSettled(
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
      ),
      Promise.allSettled(
        removeJobs.map((job) => deactivateUser({ id: job.assignmentId }).unwrap().then(() => job)),
      ),
    ]);

    const succeeded: typeof jobs = [];
    const failed: { job: (typeof jobs)[number]; message: string }[] = [];
    addResults.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        succeeded.push(jobs[i]);
      } else {
        const { message } = parseApiError(r.reason, 'Could not create user for this client.');
        failed.push({ job: jobs[i], message });
      }
    });

    const removed: typeof removeJobs = [];
    const removeFailed: { job: (typeof removeJobs)[number]; message: string }[] = [];
    removeResults.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        removed.push(removeJobs[i]);
      } else {
        const { message } = parseApiError(r.reason, 'Could not remove this user.');
        removeFailed.push({ job: removeJobs[i], message });
      }
    });

    const describe = (job: (typeof jobs)[number]) => `${job.personLabel} → ${nameFor(job.clientId)}`;
    const skippedNote =
      alreadyMapped.length > 0
        ? ` (${alreadyMapped.length} already mapped, skipped: ${alreadyMapped.map(describe).join(', ')})`
        : '';

    // Each successful add fires user.invitation.sent, a real-time
    // notification event — the global toast from useNotificationSocket
    // already announces it (once per invitation), so this local summary
    // only restates the removals, which have no WS event of their own.
    const successParts: string[] = [];
    if (removed.length > 0) {
      successParts.push(`Removed: ${removed.map((j) => j.personLabel).join(', ')}.`);
    }
    const summaryMessage = (successParts.join(' ') + skippedNote).trim();

    if (failed.length === 0 && removeFailed.length === 0) {
      if (summaryMessage) {
        dispatch(toastPushed({ variant: 'success', message: summaryMessage }));
      }
      onOpenChange(false);
      return;
    }

    if (summaryMessage) {
      dispatch(toastPushed({ variant: 'success', message: summaryMessage }));
    }
    dispatch(
      toastPushed({
        variant: 'destructive',
        message: [
          ...failed.map(({ job, message }) => `${describe(job)}: ${message}`),
          ...removeFailed.map(({ job, message }) => `${job.personLabel}: ${message}`),
        ].join(' '),
      }),
    );
    // Keep the dialog open with only what failed still selected, so retrying
    // doesn't re-hit combinations that already succeeded on the add side or
    // re-attempt a removal that already went through. New baseline for
    // future uncheck-driven removal: whoever is still checked here.
    const nextPersonIds =
      values.mode === 'existing'
        ? [...new Set(failed.map((f) => f.job.personId).filter((id): id is string => !!id))]
        : values.personIds;
    setInitialPersonIds(nextPersonIds ?? []);
    reset({
      ...values,
      clientIds: [...new Set(failed.map((f) => f.job.clientId))],
      personIds: nextPersonIds,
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
              <Label htmlFor="acu-company">
                Company <span className="text-destructive">*</span>
              </Label>
              <CompanySearchInput
                id="acu-company"
                value={selectedCompany}
                onChange={(company) => {
                  setSelectedCompany(company);
                  setValue('clientIds', []);
                  setValue('personIds', []);
                }}
                useSearch={searchCompanies}
                placeholder="Search companies…"
              />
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
