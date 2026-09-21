import { zodResolver } from '@hookform/resolvers/zod';
import { Info } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import {
  useRemoveClientUserAssignmentMutation,
  useGetClientUsersDropdownQuery,
  useUpdateClientUserMutation,
} from '@/features/clientUsers/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { Client, ClientUserPerson } from '@/types/domain';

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
    clientIds: z.array(z.string()).min(1, 'Select at least one client'),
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
type Mode = 'new' | 'existing';

const EMPTY: never[] = [];

/** First row of a multi-select checklist: ticks/clears every option at once,
 * and shows the indeterminate (dash) state when only some are ticked. Hidden
 * for a single option — nothing to "select all" of. */
function SelectAllRow({
  total,
  selected,
  onToggle,
}: {
  total: number;
  selected: number;
  onToggle: (selectAll: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const all = total > 0 && selected === total;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = selected > 0 && selected < total;
  }, [selected, total]);
  if (total < 2) return null;
  return (
    <label className="flex items-center gap-2 border-b pb-1.5 text-sm font-medium">
      <input
        ref={ref}
        type="checkbox"
        className="h-4 w-4 rounded border-gray-300"
        checked={all}
        onChange={(e) => onToggle(e.target.checked)}
      />
      Select all
    </label>
  );
}

interface AddClientUserDialogProps {
  defaultClientId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Set to edit an already-existing person instead of adding a new one —
   * same fields (Full Name/Email/Clients), just pre-filled and calling
   * update/add/deactivate instead of only ever creating. Company isn't
   * editable here (remapping to a different company is really a separate
   * "add" of a new mapping, already covered by the normal Add flow). */
  editingPerson?: ClientUserPerson | null;
}

const emptyValues = (defaultClientId: string): Values => ({
  mode: 'new',
  fullName: '',
  email: '',
  personIds: [],
  clientIds: defaultClientId ? [defaultClientId] : [],
});

// `assignment.clientId` is a different uuid space than `allClients[].id`
// (the latter is really an onboarding-request id — see this file's other
// company-scoping comments), so the checklist's pre-checked state has to
// be resolved via clientName, same as `removeJobs` already does in
// onSubmit below — never by comparing the two id spaces directly.
const editValues = (person: ClientUserPerson, allClients: Client[]): Values => ({
  mode: 'new',
  fullName: person.fullName,
  email: person.email,
  personIds: [],
  clientIds: person.assignments
    .map((a) => allClients.find((c) => (c.clientName ?? c.name) === a.clientName)?.id)
    .filter((id): id is string => !!id),
});

export function AddClientUserDialog({
  defaultClientId,
  open,
  onOpenChange,
  editingPerson = null,
}: AddClientUserDialogProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const { data: allClients = EMPTY } = useGetClientsQuery();
  const { data: existingUsers = EMPTY } = useGetClientUsersDropdownQuery();
  const { data: allCompanies = EMPTY } = useGetCompaniesDropdownQuery();
  const [addClientUser, { isLoading: adding }] = useAddClientUserMutation();
  const [updateClientUser, { isLoading: updating }] = useUpdateClientUserMutation();
  const [removeAssignment] = useRemoveClientUserAssignmentMutation();
  const isLoading = adding || updating;

  const sortedExistingUsers = useMemo(
    () => [...existingUsers].sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [existingUsers],
  );

  // A person may be mapped to several clients, but only within one company
  // (2026-09-10) — opened from a specific client's Users tab, that client's
  // company is implicit; opened from the global Client Users page
  // (defaultClientId === ''), staff must pick a company first. Editing an
  // existing person fixes the company to whichever one their assignments
  // already share — resolved via `assignment.companyName` against the
  // *unbounded* companies/dropdown endpoint (`allCompanies`), not via
  // `allClients` (capped at 100 — see its own comment — so a client outside
  // that window would silently fail to resolve here otherwise).
  const isGlobalEntry = defaultClientId === '' && !editingPerson;
  const defaultCompanyId = allClients.find((c) => c.id === defaultClientId)?.companyId;
  const editingCompanyName = editingPerson?.assignments[0]?.companyName;
  const editingCompanyId = editingCompanyName
    ? allCompanies.find((c) => c.companyName === editingCompanyName)?.companyId
    : undefined;
  const [selectedCompany, setSelectedCompany] = useState<CompanyOption | null>(null);
  const effectiveCompanyId = editingPerson
    ? editingCompanyId
    : isGlobalEntry
      ? selectedCompany?.companyId
      : defaultCompanyId;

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

  // The "Existing user" picker (only offered when opened from a specific
  // client's Users tab, where the company is implicit) must obey the same
  // same-company rule as the Clients checklist — matched on `companyName`
  // since `ClientUserAssignment` doesn't carry the numeric companyId.
  const effectiveCompanyName = allClients.find((c) => c.id === defaultClientId)?.name;
  const existingUsersForCompany = useMemo(
    () =>
      effectiveCompanyName === undefined
        ? []
        : sortedExistingUsers.filter((u) =>
            u.assignments.some((a) => a.companyName === effectiveCompanyName),
          ),
    [sortedExistingUsers, effectiveCompanyName],
  );
  // Tabs (New / Existing) only make sense from a specific client, not the
  // global Client Users page (company unknown up front) and not Edit.
  const showTabs = !isGlobalEntry && !editingPerson;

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

  // Edit-mode equivalent of initialPersonIds above, but per-client for the
  // one person being edited — diffed against the live `clientIds` field on
  // submit the same way (checked = add, unchecked = deactivate). Same
  // onboarding-request-id space as the checklist itself (see editValues).
  const [initialEditClientIds, setInitialEditClientIds] = useState<string[]>([]);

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

    if (editingPerson) {
      const values = editValues(editingPerson, allClients);
      setInitialEditClientIds(values.clientIds);
      reset(values);
      return;
    }

    const defaultClient = allClients.find((c) => c.id === defaultClientId);
    const defaultClientName = defaultClient?.clientName ?? defaultClient?.name;
    const defaultPersonIds = defaultClientName
      ? sortedExistingUsers
          .filter((u) => u.assignments.some((a) => a.clientName === defaultClientName))
          .map((u) => u.id)
      : [];
    setInitialPersonIds(defaultPersonIds);
    reset({ ...emptyValues(defaultClientId), personIds: defaultPersonIds });
  }, [open, defaultClientId, reset, allClients, sortedExistingUsers, editingPerson]);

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
  const onEditSubmit = async (values: Values) => {
    const person = editingPerson!;
    const jobs: { promise: Promise<unknown>; label: string }[] = [];

    if (values.fullName !== person.fullName || values.email !== person.email) {
      jobs.push({
        promise: updateClientUser({
          id: person.id,
          fullName: values.fullName,
          email: values.email,
        }).unwrap(),
        label: 'identity',
      });
    }

    const newlyChecked = values.clientIds.filter((id) => !initialEditClientIds.includes(id));
    const newlyUnchecked = initialEditClientIds.filter((id) => !values.clientIds.includes(id));

    for (const clientId of newlyChecked) {
      jobs.push({
        promise: addClientUser({
          clientId,
          fullName: values.fullName!,
          email: values.email!,
          actor: session?.displayName ?? 'BM Admin',
        }).unwrap(),
        label: nameFor(clientId),
      });
    }
    for (const clientId of newlyUnchecked) {
      // Same clientId-is-a-different-uuid-space caveat as editValues —
      // resolve back to the real assignment via name, not a direct id match.
      const clientName = nameFor(clientId);
      const assignment = person.assignments.find((a) => a.clientName === clientName);
      if (!assignment) continue;
      jobs.push({
        promise: removeAssignment({ id: assignment.assignmentId }).unwrap(),
        label: clientName,
      });
    }

    if (jobs.length === 0) {
      dispatch(toastPushed({ variant: 'info', message: 'No changes to save.' }));
      return;
    }

    const results = await Promise.allSettled(jobs.map((j) => j.promise));
    const failed = results
      .map((r, i) => ({ r, label: jobs[i]!.label }))
      .filter(({ r }) => r.status === 'rejected');

    if (failed.length === 0) {
      dispatch(toastPushed({ variant: 'success', message: `${person.fullName} updated.` }));
      onOpenChange(false);
      return;
    }
    dispatch(
      toastPushed({
        variant: 'destructive',
        message: failed
          .map(({ r, label }) =>
            r.status === 'rejected' ? `${label}: ${parseApiError(r.reason, 'Failed.').message}` : '',
          )
          .join(' '),
      }),
    );
  };

  const onSubmit = async (values: Values) => {
    if (editingPerson) {
      await onEditSubmit(values);
      return;
    }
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
        removeJobs.map((job) => removeAssignment({ id: job.assignmentId }).unwrap().then(() => job)),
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
          <DialogTitle>{editingPerson ? 'Edit Client User' : 'Add Client User'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="min-w-0 space-y-4 pt-1">
          {/* Add-only note. No invitation step: a created user is Active
              immediately (status is per person, across all their clients). */}
          {!editingPerson && (
            <div className="flex items-start gap-3 rounded-md bg-blue-50 border border-blue-200 px-4 py-3 text-[13px] text-blue-700">
              <Info className="h-4 w-4 mt-0.5 shrink-0 text-blue-500" aria-hidden />
              <span>
                The user is created as Active and their login details are emailed to them.
                Their record will be pushed to Funnel automatically.
              </span>
            </div>
          )}

          {showTabs ? (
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

              <TabsContent value="new" className="pt-4">
          <div className="space-y-4">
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
              </div>
              </TabsContent>

              <TabsContent value="existing" className="space-y-1.5 pt-4">
                <Label>
                  Pick one or more people <span className="text-destructive">*</span>
                </Label>
                <p className="text-xs text-muted-foreground">
                  Each person picked is mapped to every client checked below.
                </p>
                <Controller
                  name="personIds"
                  control={control}
                  render={({ field }) => (
                    <div className="max-h-48 min-w-0 space-y-1 overflow-y-auto overflow-x-hidden rounded-md border px-3 py-2">
                      {existingUsersForCompany.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No existing users in this company.</p>
                      ) : (
                        <>
                          <SelectAllRow
                            total={existingUsersForCompany.length}
                            selected={existingUsersForCompany.filter((u) => (field.value ?? []).includes(u.id)).length}
                            onToggle={(all) => field.onChange(all ? existingUsersForCompany.map((u) => u.id) : [])}
                          />
                          {existingUsersForCompany.map((u) => {
                            const checked = (field.value ?? []).includes(u.id);
                            return (
                              <label key={u.id} className="flex min-w-0 items-center gap-2 py-1 text-sm">
                                <input
                                  type="checkbox"
                                  className="h-4 w-4 shrink-0 rounded border-gray-300"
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
                                <span className="min-w-0 truncate">
                                  {u.fullName} <span className="text-muted-foreground">— {u.email}</span>
                                </span>
                              </label>
                            );
                          })}
                        </>
                      )}
                    </div>
                  )}
                />
                {errors.personIds && (
                  <p className="text-xs text-destructive">{errors.personIds.message}</p>
                )}
              </TabsContent>
            </Tabs>
          ) : (
          <div className="space-y-4">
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
          </div>
          )}

          {editingPerson && (
            <div className="space-y-1.5">
              <Label>Company</Label>
              <p className="rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground">
                {editingCompanyName ?? '—'}
              </p>
            </div>
          )}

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
              Clients <span className="text-destructive">*</span>
            </Label>
            <p className="text-xs text-muted-foreground">
              Mapped to each client checked below — one login, several clients.
            </p>
            <Controller
              name="clientIds"
              control={control}
              render={({ field }) => (
                <div className="max-h-48 min-w-0 space-y-1 overflow-y-auto overflow-x-hidden rounded-md border px-3 py-2">
                  {effectiveCompanyId === undefined ? (
                    <p className="text-xs text-muted-foreground">Select a company first.</p>
                  ) : selectableClients.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No clients available.</p>
                  ) : (
                    <>
                    <SelectAllRow
                      total={selectableClients.length}
                      selected={selectableClients.filter((c) => field.value.includes(c.id)).length}
                      onToggle={(all) => field.onChange(all ? selectableClients.map((c) => c.id) : [])}
                    />
                    {selectableClients.map((c) => {
                      const checked = field.value.includes(c.id);
                      return (
                        <label key={c.id} className="flex min-w-0 items-center gap-2 py-1 text-sm">
                          <input
                            type="checkbox"
                            className="h-4 w-4 shrink-0 rounded border-gray-300"
                            checked={checked}
                            onChange={(e) => {
                              field.onChange(
                                e.target.checked
                                  ? [...field.value, c.id]
                                  : field.value.filter((id: string) => id !== c.id),
                              );
                            }}
                          />
                          <span className="min-w-0 truncate">{c.clientName ?? c.name}</span>
                        </label>
                      );
                    })}
                    </>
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
              {isLoading
                ? 'Saving…'
                : editingPerson
                  ? 'Save Changes'
                  : 'Create User'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
