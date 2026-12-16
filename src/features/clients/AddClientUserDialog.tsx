import { zodResolver } from '@hookform/resolvers/zod';
import { Info } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch } from '@/app/hooks';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { parseApiError } from '@/lib/api/apiError';
import { hasChanges } from '@/lib/formChanges';
import { useGetClientsQuery } from '@/features/clients/api';
import {
  useGetCompaniesDropdownQuery,
  useGetDirectoryClientsDropdownQuery,
} from '@/features/clients/directoryApi';
import {
  useChangeClientUserCompanyMutation,
  useCreateClientUserMutation,
  useGetClientRolesDropdownQuery,
  useRemoveClientUserAssignmentMutation,
  useGetClientUsersDropdownQuery,
  useUpdateClientUserMutation,
} from '@/features/clientUsers/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { ClientUserPerson } from '@/types/domain';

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
    /** `ClientRole.clientRoleId` as text (a Select value). */
    clientRoleId: z.string().min(1, 'Select a role'),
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
   * same fields (Full Name/Email/Clients), just pre-filled. Company IS
   * editable here: changing it (or just the checked clients) goes through
   * `changeClientUserCompany`, which replaces the person's entire
   * assignment set in one call — see onEditSubmit. */
  editingPerson?: ClientUserPerson | null;
}

// The Clients checklist (Add and Edit) holds real Client ids (`Client.id`,
// `clients/dropdown` for the chosen company) — one row per client. It used
// to list onboarding requests, so a client with several of them showed up
// several times, under the company name.
const emptyValues = (clientId: string | undefined, roleId: number | undefined): Values => ({
  mode: 'new',
  fullName: '',
  email: '',
  personIds: [],
  clientIds: clientId ? [clientId] : [],
  clientRoleId: roleId !== undefined ? String(roleId) : '',
});

/** The role shown for a person: their role on a non-primary client (a
 * primary client is always Admin), else the first one's. */
const personRoleId = (person: ClientUserPerson): string => {
  const assignment = person.assignments.find((a) => !a.isPrimary) ?? person.assignments[0];
  return assignment?.roleId != null ? String(assignment.roleId) : '';
};

const editValues = (person: ClientUserPerson): Values => ({
  mode: 'new',
  fullName: person.fullName,
  email: person.email,
  personIds: [],
  clientIds: person.assignments.map((a) => a.clientId),
  clientRoleId: personRoleId(person),
});

export function AddClientUserDialog({
  defaultClientId,
  open,
  onOpenChange,
  editingPerson = null,
}: AddClientUserDialogProps) {
  const dispatch = useAppDispatch();
  const { data: allClients = EMPTY } = useGetClientsQuery();
  const { data: existingUsers = EMPTY } = useGetClientUsersDropdownQuery();
  const { data: allCompanies = EMPTY } = useGetCompaniesDropdownQuery();
  const { data: roles = EMPTY } = useGetClientRolesDropdownQuery(undefined, { skip: !open });
  // New users start as Data Operator.
  const defaultRoleId = roles.find((r) => r.roleCode === 'NON_PRIMARY')?.clientRoleId;
  const [createClientUser, { isLoading: adding }] = useCreateClientUserMutation();
  const [updateClientUser, { isLoading: updating }] = useUpdateClientUserMutation();
  const [changeCompany, { isLoading: changingCompany }] = useChangeClientUserCompanyMutation();
  const [removeAssignment] = useRemoveClientUserAssignmentMutation();
  const isLoading = adding || updating || changingCompany;

  const sortedExistingUsers = useMemo(
    () => [...existingUsers].sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [existingUsers],
  );

  // A person may be mapped to several clients, but only within one company
  // (2026-09-10) — opened from a specific client's Users tab, that client's
  // company is implicit; opened from the global Client Users page
  // (defaultClientId === ''), staff must pick a company first. Editing an
  // existing person defaults `selectedCompany` (below) to whichever company
  // their assignments already share, but — unlike before — staff can then
  // change it: `selectedCompany` drives `effectiveCompanyId` for edit mode
  // too, the same as global-entry add.
  const isGlobalEntry = defaultClientId === '' && !editingPerson;
  const defaultCompanyId = allClients.find((c) => c.id === defaultClientId)?.companyId;
  // Resolved via `assignment.companyName` against the *unbounded*
  // companies/dropdown endpoint (`allCompanies`), not via `allClients`
  // (capped at 100 — see its own comment — so a client outside that window
  // would silently fail to resolve here otherwise). Only used to seed
  // `selectedCompany` when the Edit dialog opens.
  const editingCompanyName = editingPerson?.assignments[0]?.companyName;
  const editingCompanyOption: CompanyOption | null = editingCompanyName
    ? (allCompanies.find((c) => c.companyName === editingCompanyName) ?? null)
    : null;
  const [selectedCompany, setSelectedCompany] = useState<CompanyOption | null>(null);
  const effectiveCompanyId =
    editingPerson || isGlobalEntry ? selectedCompany?.companyId : defaultCompanyId;
  // `clients/dropdown` filters by the Company uuid.
  const effectiveCompanyUuid = allCompanies.find((c) => c.companyId === effectiveCompanyId)?.id;
  const { data: companyClients = EMPTY } = useGetDirectoryClientsDropdownQuery(
    { companyId: effectiveCompanyUuid ?? '' },
    { skip: !open || effectiveCompanyUuid === undefined },
  );
  // Opened from one client's Users tab (`defaultClientId` is its onboarding
  // request): that client, found by name within its company (unique there).
  const defaultClient = allClients.find((c) => c.id === defaultClientId);
  const defaultClientName = defaultClient?.clientName ?? defaultClient?.name;
  const defaultClientUuid = defaultClientName
    ? companyClients.find((c) => c.clientName === defaultClientName)?.id
    : undefined;

  // 2026-09-15 — switched from deriving the company list off allClients
  // (which silently hid any company with zero clients yet) to the real
  // companies/dropdown endpoint, now that the picker itself is a typeahead
  // rather than a full <Select> — same data useGetCompaniesDropdownQuery
  // already backs everywhere else.
  const searchCompanies = (query: string): { data: CompanyOption[]; isFetching: boolean } => {
    const q = query.trim().toLowerCase();
    return {
      // Empty query -> every company (capped), same convention
      // ClientUsersPage.tsx's own company picker already uses — opening the
      // dropdown (CompanySearchInput clears its query on focus) shows the
      // full list rather than nothing.
      data:
        q === ''
          ? allCompanies.slice(0, 10)
          : allCompanies.filter((c) => c.companyName.toLowerCase().includes(q)).slice(0, 10),
      isFetching: false,
    };
  };

  const clientOptions = useMemo(
    () => companyClients.map((c) => ({ id: c.id, label: c.clientName })),
    [companyClients],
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
    getValues,
    setValue,
    watch,
    formState: { errors, defaultValues },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: emptyValues(undefined, undefined),
  });

  const mode = watch('mode');
  // Edit only: Save stays disabled until a field or the company differs
  // from what the dialog opened with (save-unchanged-disabled.spec.md).
  const unchanged =
    !!editingPerson &&
    selectedCompany?.companyId === editingCompanyOption?.companyId &&
    !hasChanges(defaultValues, watch());

  // The pre-checked baseline at dialog-open time — everyone already mapped
  // to defaultClientId. Diffed against the live `personIds` field on submit
  // so unchecking one of these means "remove that mapping," the flip side
  // of checking someone new (see onSubmit below).
  const [initialPersonIds, setInitialPersonIds] = useState<string[]>([]);

  // The whole form is reset only when the dialog opens. What loads after
  // that (the default role, the default client, existing users) fills in
  // just its own field below — a reset then would wipe what staff typed.
  useEffect(() => {
    if (!open) return;

    if (editingPerson) {
      setSelectedCompany(editingCompanyOption);
      reset(editValues(editingPerson));
      return;
    }

    setSelectedCompany(null);
    setInitialPersonIds([]);
    reset(emptyValues(undefined, undefined));
  }, [open, reset, editingPerson, editingCompanyOption]);

  useEffect(() => {
    if (!open || editingPerson || defaultRoleId === undefined) return;
    if (getValues('clientRoleId') === '') setValue('clientRoleId', String(defaultRoleId));
  }, [open, editingPerson, defaultRoleId, getValues, setValue]);

  useEffect(() => {
    if (!open || editingPerson || defaultClientUuid === undefined) return;
    if (getValues('clientIds').length === 0) setValue('clientIds', [defaultClientUuid]);
  }, [open, editingPerson, defaultClientUuid, getValues, setValue]);

  // Opened from a specific client (not the global Add User flow) whose
  // Users tab already lists someone — pre-check that same person in the
  // "Existing user" tab, since they're the obvious default: staff opening
  // "Add User" from here most often means "map this person to one more
  // client too," not "start from a blank slate." Matched by clientName,
  // which the backend only guarantees unique per company — safe here since
  // a defaultClientId always pins one specific company anyway.
  useEffect(() => {
    if (!open || editingPerson || !defaultClientName) return;
    const defaultPersonIds = sortedExistingUsers
      .filter((u) => u.assignments.some((a) => a.clientName === defaultClientName))
      .map((u) => u.id);
    setInitialPersonIds(defaultPersonIds);
    setValue('personIds', defaultPersonIds);
  }, [open, editingPerson, defaultClientName, sortedExistingUsers, setValue]);

  const nameFor = (clientId: string) =>
    companyClients.find((c) => c.id === clientId)?.clientName ?? clientId;

  // Identity fields (if changed) and the company/client set are independent
  // calls, run together — a name/email typo shouldn't block saving a
  // company change or vice versa. `changeCompany` always fires (never just
  // for an actual company switch): it replaces the person's whole
  // assignment set atomically, so it also covers a same-company client-list
  // edit, one call instead of the old per-client add/remove diff.
  const onEditSubmit = async (values: Values) => {
    const person = editingPerson!;
    if (effectiveCompanyId === undefined) {
      dispatch(toastPushed({ variant: 'destructive', message: 'Select a company.' }));
      return;
    }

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
    // The role is only sent when it was changed, so a person whose role
    // shows as Admin only because they are primary keeps their other roles.
    const roleChanged = values.clientRoleId !== personRoleId(person);
    jobs.push({
      promise: changeCompany({
        id: person.id,
        companyId: effectiveCompanyId,
        clientIds: values.clientIds,
        ...(roleChanged && { clientRoleId: Number(values.clientRoleId) }),
      }).unwrap(),
      label: 'company/clients',
    });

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
      return !person?.assignments.some((a) => a.clientId === job.clientId);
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
        const assignment = person?.assignments.find((a) => a.clientId === defaultClientUuid);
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
          createClientUser({
            clientId: job.clientId,
            fullName: job.fullName,
            email: job.email,
            clientRoleId: Number(values.clientRoleId),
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
      <DialogContent className="sm:max-w-2xl">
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

          {(isGlobalEntry || editingPerson) && (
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
                {editingPerson
                  ? 'Changing the company replaces every client this person is mapped to.'
                  : 'A person can only be mapped to clients within one company.'}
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
                  ) : clientOptions.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No clients available.</p>
                  ) : (
                    <>
                    <SelectAllRow
                      total={clientOptions.length}
                      selected={clientOptions.filter((c) => field.value.includes(c.id)).length}
                      onToggle={(all) => field.onChange(all ? clientOptions.map((c) => c.id) : [])}
                    />
                    {clientOptions.map((c) => {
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
                          <span className="min-w-0 truncate">{c.label}</span>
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

          <div className="space-y-1.5">
            <Label htmlFor="acu-role">
              Role <span className="text-destructive">*</span>
            </Label>
            <Controller
              name="clientRoleId"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger
                    id="acu-role"
                    aria-invalid={!!errors.clientRoleId}
                    aria-describedby="acu-role-hint"
                  >
                    <SelectValue placeholder="Select a role" />
                  </SelectTrigger>
                  <SelectContent>
                    {roles.map((r) => (
                      <SelectItem key={r.clientRoleId} value={String(r.clientRoleId)}>
                        {r.roleName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <p id="acu-role-hint" className="text-xs text-muted-foreground">
              Applies to every client checked above. A client&apos;s primary user is always Admin.
            </p>
            {errors.clientRoleId && (
              <p className="text-xs text-destructive">{errors.clientRoleId.message}</p>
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
            <Button type="submit" disabled={isLoading || unchanged}>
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
