import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Controller, useForm, useWatch, type FieldError } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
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
import { useGetCompaniesDropdownQuery } from '@/features/clients/directoryApi';
import { useGetClientUsersQuery } from '@/features/clientUsers/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';
import { cn } from '@/lib/utils';

import { useCheckCompanyNameAvailableQuery } from '../api';
import { companySchema, type CompanyFormInput } from '../schemas';
import type { CompanySection } from '../types';
import { useIsFormValid } from '../useIsFormValid';

/** Debounce for the "new company" name field's live availability check —
 * querying on every keystroke would spam the backend. There is no equivalent
 * check for picking an *existing* company: a Company may hold any number of
 * simultaneously-active Client tenants, so any existing company is always a
 * valid pick. */
const NEW_NAME_CHECK_DEBOUNCE_MS = 400;

interface CompanyStepProps {
  initial?: CompanySection;
  isSubmitting?: boolean;
  onSubmit: (values: CompanyFormInput) => Promise<void>;
  /** Persists the current form values without advancing to the next step —
   * same backend write as `onSubmit`, just no navigation afterward. */
  onSaveDraft: (values: CompanyFormInput) => Promise<void>;
  /** Abandons the wizard entirely — Company is step 1, so there's no prior
   * step to go "Back" to; this is the wizard's own exit instead. */
  onCancel: () => void;
}

/**
 * The backend's CreateCustomerDto field names don't all match this form's —
 * `primaryEmail`/`primaryContactName`/`phone` vs `contactEmail`/`contactName`/
 * `contactPhone` — so a server-reported field name has to be translated
 * before it can be used with `setError`, or the highlight silently lands on
 * nothing. `companyName` is CompanyService's own duplicate-name conflict
 * field (thrown when "new company" collides with an existing one) — it maps
 * to `name`, the only visible input in "new" mode.
 */
const BACKEND_TO_FORM_FIELD: Record<string, keyof CompanyFormInput> = {
  name: 'name',
  clientName: 'clientName',
  clientEmail: 'clientEmail',
  primaryContactName: 'contactName',
  primaryEmail: 'contactEmail',
  phone: 'contactPhone',
  newCompanyName: 'name',
  companyName: 'name',
};

export function CompanyStep({ initial, isSubmitting = false, onSubmit, onSaveDraft, onCancel }: CompanyStepProps) {
  const dispatch = useAppDispatch();
  const { data: companies = [], isLoading: companiesLoading } = useGetCompaniesDropdownQuery();

  const form = useForm<CompanyFormInput>({
    resolver: zodResolver(companySchema),
    mode: 'onChange',
    defaultValues: initial ?? {
      // No mode pre-selected — the admin must explicitly choose Existing or
      // New before the company field becomes usable. Cast is needed because
      // the field itself is typed as a required enum; leaving it unset here
      // is what drives "neither chip selected, field disabled" on first
      // render, and the schema already fails validation (Next stays
      // disabled) until a real choice is made.
      companyMode: undefined as unknown as CompanyFormInput['companyMode'],
      companyId: undefined,
      name: '',
      clientName: '',
      primaryUserMode: 'new',
      existingUserId: undefined,
      contactName: '',
      contactEmail: '',
      contactPhone: '',
    },
  });

  const {
    register,
    handleSubmit,
    control,
    setValue,
    setError,
    clearErrors,
    reset,
    formState: { errors },
  } = form;

  // A resumed draft's `initial` arrives asynchronously (after this step has
  // already mounted with `defaultValues` computed from whatever `initial`
  // was at that moment, usually `undefined`) — react-hook-form only reads
  // `defaultValues` once, on mount, so a later-arriving `initial` never
  // reaches the form on its own. Same gotcha/fix as ProductFormStep's own
  // "templates load after mount" reset.
  useEffect(() => {
    if (initial) reset(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const companyMode = useWatch({ control, name: 'companyMode' });
  const hasChosenMode = companyMode === 'existing' || companyMode === 'new';
  const watchedCompanyId = useWatch({ control, name: 'companyId' });
  const primaryUserMode = useWatch({ control, name: 'primaryUserMode' });

  // "Existing user" tab (Primary User Details) — scoped to whichever
  // company is picked above, same pattern as AddClientUserDialog.tsx's own
  // existing-user picker: ClientUserAssignment has no numeric companyId of
  // its own, so company-scoping joins on companyName instead (backend
  // guarantees it unique).
  const { data: existingUsers = [], isLoading: existingUsersLoading } = useGetClientUsersQuery();
  const sortedExistingUsers = useMemo(
    () => [...existingUsers].sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [existingUsers],
  );
  const selectedCompanyName =
    companyMode === 'existing'
      ? companies.find((c) => c.companyId === watchedCompanyId)?.companyName
      : undefined;
  const existingUsersForCompany = useMemo(
    () =>
      selectedCompanyName === undefined
        ? []
        : sortedExistingUsers.filter((u) =>
            u.assignments.some((a) => a.companyName === selectedCompanyName),
          ),
    [sortedExistingUsers, selectedCompanyName],
  );
  const existingUserId = useWatch({ control, name: 'existingUserId' });

  // A brand-new company can't have existing users yet — force the tab back
  // to "New user" if the admin switches company mode away from "existing"
  // while it was selected (schema's own refine backstops this too).
  useEffect(() => {
    if (companyMode !== 'new') return;
    setValue('primaryUserMode', 'new');
    setValue('existingUserId', undefined);
  }, [companyMode, setValue]);

  // A pick only stays valid while it's still in the *current* company's
  // list — clears itself if the company changed underneath it (switched to
  // a different existing company) rather than silently leaving a
  // Company-Two person's details filled in for a Company-One client.
  // Skipped while `existingUsersForCompany` hasn't loaded yet, so a resumed
  // draft's still-valid pick isn't wiped before the query even returns.
  useEffect(() => {
    if (existingUsersLoading || primaryUserMode !== 'existing' || !existingUserId) return;
    if (existingUsersForCompany.some((u) => u.id === existingUserId)) return;
    setValue('existingUserId', undefined);
    setValue('contactName', '');
    setValue('contactEmail', '');
    setValue('contactPhone', '');
  }, [existingUserId, existingUsersForCompany, existingUsersLoading, primaryUserMode, setValue]);

  const handleExistingUserPick = (u: (typeof sortedExistingUsers)[number]) => {
    setValue('existingUserId', u.id, { shouldValidate: true });
    setValue('contactName', u.fullName, { shouldValidate: true });
    setValue('contactEmail', u.email, { shouldValidate: true });
    // Not returned by this endpoint (ClientUserPerson has no phone field) —
    // left blank rather than guessed.
    setValue('contactPhone', '');
  };

  const handlePrimaryUserModeChange = (mode: 'new' | 'existing') => {
    setValue('primaryUserMode', mode, { shouldValidate: true });
    // Switching tabs clears whichever side isn't active, so no stale pick
    // (or stale typed-in name/email) lingers invisibly underneath.
    setValue('existingUserId', undefined);
    setValue('contactName', '');
    setValue('contactEmail', '');
    setValue('contactPhone', '');
  };

  const isFormValid = useIsFormValid(control, companySchema);

  // Live "is this name available?" check — only "New Company" mode has an
  // availability concept (a new company name can already be taken).
  // Picking an *existing* company has none: a Company may hold any number
  // of simultaneously-active Client tenants, so any existing company is
  // always a valid pick — no check needed there.
  const newNameValue = useWatch({ control, name: 'name' });

  const [debouncedNewName, setDebouncedNewName] = useState('');
  useEffect(() => {
    if (companyMode !== 'new') {
      setDebouncedNewName('');
      return;
    }
    const trimmed = (newNameValue ?? '').trim();
    const timer = setTimeout(() => setDebouncedNewName(trimmed), NEW_NAME_CHECK_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [newNameValue, companyMode]);

  const { data: newAvailability, isFetching: isCheckingNew } = useCheckCompanyNameAvailableQuery(
    { newCompanyName: debouncedNewName },
    { skip: companyMode !== 'new' || debouncedNewName.length === 0 },
  );

  useEffect(() => {
    if (companyMode !== 'new') return;
    if (newAvailability?.available === false) {
      setError('name', { type: 'server', message: newAvailability.message });
    } else if (newAvailability?.available === true) {
      clearErrors('name');
    }
  }, [newAvailability, companyMode, setError, clearErrors]);

  const isCompanyAvailable = companyMode === 'new' ? newAvailability?.available !== false : true;
  const canSubmit = isFormValid && isCompanyAvailable && !isCheckingNew;

  // Field-level state is preserved automatically — react-hook-form only
  // resets values on an explicit reset() call, and neither the duplicate
  // nor validation error paths below ever call one, so a rejected
  // submission leaves everything the admin typed exactly as it was.
  // Shared by both "Next" and "Save Draft" — the only difference between
  // them is which callback runs (advance vs. stay), the persistence and
  // server-error handling underneath is identical either way.
  const buildSubmitHandler = (cb: (values: CompanyFormInput) => Promise<void>) =>
    handleSubmit(async (values) => {
      try {
        await cb(values);
      } catch (err) {
        const parsed = parseApiError(err, 'Failed to create customer record.');

        if (isDuplicateConflict(parsed)) {
          dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
          const formField = parsed.field ? BACKEND_TO_FORM_FIELD[parsed.field] : undefined;
          if (formField) {
            // No message here — the banner above already says it. Setting the
            // error with an empty message still marks the field invalid (red
            // border via aria-invalid), it just skips the redundant repeat
            // underneath the input.
            setError(formField, { type: 'server' });
          }
          return;
        }

        if (isFieldValidationError(parsed)) {
          for (const fieldError of parsed.fields!) {
            const formField = BACKEND_TO_FORM_FIELD[fieldError.field];
            if (formField) {
              setError(formField, { type: 'server', message: fieldError.message });
            }
          }
          return;
        }

        // Anything else (network error, 5xx) is already surfaced by the
        // parent's toast — nothing further to show inline here.
      }
    });

  const handleFormSubmit = buildSubmitHandler(onSubmit);
  const handleSaveDraft = buildSubmitHandler(onSaveDraft);

  return (
    <form onSubmit={handleFormSubmit} className="flex h-full min-h-0 flex-col gap-5">
      {/* Cancel/Save Draft/Next below stays fixed — this region takes
          whatever space is left in the wizard's viewport and scrolls
          internally only if its own content doesn't fit. */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-1">
      <div>
        <h2 className="text-base font-semibold">Company details</h2>
        <p className="text-sm text-muted-foreground">
          Basic company information. Written to the customer record on
          activation.
        </p>
      </div>

      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="f-company-mode">Company / Organisation *</Label>
          <Select
            value={companyMode ?? undefined}
            onValueChange={(v) => {
              const mode = v as CompanyFormInput['companyMode'];
              // Not validated on selection alone — switching modes shouldn't
              // flash a "required" error on the field it just revealed
              // before the admin has had a chance to fill it in. It'll
              // validate normally once they type, or on Next.
              setValue('companyMode', mode);
              setValue('companyId', undefined);
              setValue('name', '');
            }}
            disabled={isSubmitting}
          >
            <SelectTrigger id="f-company-mode">
              <SelectValue placeholder="Select Existing or New Company" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="existing">Existing Company</SelectItem>
              <SelectItem value="new">New Company</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {!hasChosenMode ? (
          <p className="rounded-md border border-dashed border-border bg-muted/30 px-3.5 py-2.5 text-sm text-muted-foreground">
            Choose "Existing Company" or "New Company" above to continue.
          </p>
        ) : companyMode === 'existing' ? (
          <div className="space-y-1.5">
            <Label htmlFor="f-company-existing">Select company *</Label>
            <Controller
              name="companyId"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value !== undefined ? String(field.value) : undefined}
                  onValueChange={(v) => {
                    const id = Number(v);
                    field.onChange(id);
                    const picked = companies.find((c) => c.companyId === id);
                    setValue('name', picked?.companyName ?? '', { shouldValidate: true });
                  }}
                  disabled={isSubmitting || companiesLoading}
                >
                  <SelectTrigger id="f-company-existing" aria-invalid={!!errors.companyId}>
                    <SelectValue
                      placeholder={companiesLoading ? 'Loading companies…' : 'Select a company'}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {companies.map((c) => (
                      <SelectItem key={c.companyId} value={String(c.companyId)}>
                        {c.companyName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.companyId ? (
              <p className="text-xs font-medium text-destructive">{errors.companyId.message}</p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="f-company-new">Company name *</Label>
            <Input
              id="f-company-new"
              placeholder="Legal company name"
              disabled={isSubmitting}
              aria-invalid={!!errors.name}
              {...register('name')}
            />
            {errors.name ? (
              <p className="text-xs font-medium text-destructive">{errors.name.message}</p>
            ) : null}
          </div>
        )}

        <FieldRow label="Client" error={errors.clientName?.message}>
          <Input
            placeholder="Client name"
            disabled={isSubmitting}
            aria-invalid={!!errors.clientName}
            {...register('clientName')}
          />
        </FieldRow>

        <FieldRow label="Client Email Address" error={captionError(errors.clientEmail)}>
          <Input
            type="email"
            placeholder="client@company.com"
            disabled={isSubmitting}
            aria-invalid={!!errors.clientEmail}
            {...register('clientEmail')}
          />
        </FieldRow>
        <CrossFieldAlert message={crossFieldAlertMessage(errors.clientEmail)} />
      </div>

      <div>
        <h2 className="text-base font-semibold">Primary User Details</h2>
        <p className="text-sm text-muted-foreground">
          The main contact for this client — seeded as the primary client
          user on activation.
        </p>
      </div>

      <Tabs
        value={primaryUserMode ?? 'new'}
        onValueChange={(v) => handlePrimaryUserModeChange(v as 'new' | 'existing')}
      >
        <TabsList className="grid w-full grid-cols-2 md:w-[360px]">
          <TabsTrigger value="new">New user</TabsTrigger>
          <TabsTrigger
            value="existing"
            disabled={!selectedCompanyName || existingUsersForCompany.length === 0}
          >
            Existing user
          </TabsTrigger>
        </TabsList>

        <TabsContent value="new" className="pt-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FieldRow label="User Name *" error={errors.contactName?.message}>
              <Input
                placeholder="Full name"
                disabled={isSubmitting}
                aria-invalid={!!errors.contactName}
                {...register('contactName')}
              />
            </FieldRow>
            <FieldRow label="User Email *" error={captionError(errors.contactEmail)}>
              <Input
                type="email"
                placeholder="name@company.com"
                disabled={isSubmitting}
                aria-invalid={!!errors.contactEmail}
                {...register('contactEmail')}
              />
            </FieldRow>
            <CrossFieldAlert message={crossFieldAlertMessage(errors.contactEmail)} className="md:col-start-2" />

            <FieldRow className="md:col-span-2" label="User Phone Number" error={errors.contactPhone?.message}>
              <Input
                type="tel"
                placeholder="+1 (555) 000-0000"
                disabled={isSubmitting}
                aria-invalid={!!errors.contactPhone}
                {...register('contactPhone')}
              />
            </FieldRow>
          </div>
        </TabsContent>

        <TabsContent value="existing" className="space-y-4 pt-4">
          <div className="space-y-1.5">
            <Label>Pick an existing user *</Label>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border px-3 py-2">
              {!selectedCompanyName ? (
                <p className="text-xs text-muted-foreground">Select a company first.</p>
              ) : existingUsersForCompany.length === 0 ? (
                <p className="text-xs text-muted-foreground">No existing users in this company.</p>
              ) : (
                existingUsersForCompany.map((u) => (
                  <label key={u.id} className="flex items-center gap-2 py-1 text-sm">
                    <input
                      type="radio"
                      name="existingUserPick"
                      className="h-4 w-4 border-gray-300"
                      checked={existingUserId === u.id}
                      disabled={isSubmitting}
                      onChange={() => handleExistingUserPick(u)}
                    />
                    <span className="truncate">
                      {u.fullName} <span className="text-muted-foreground">— {u.email}</span>
                    </span>
                  </label>
                ))
              )}
            </div>
            {errors.existingUserId ? (
              <p className="text-xs font-medium text-destructive">{errors.existingUserId.message}</p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FieldRow label="User Name *" hint="From the selected user's existing record">
              <Input disabled {...register('contactName')} />
            </FieldRow>
            <FieldRow label="User Email *" hint="From the selected user's existing record">
              <Input type="email" disabled {...register('contactEmail')} />
            </FieldRow>
            <FieldRow className="md:col-span-2" label="User Phone Number">
              <Input type="tel" placeholder="—" disabled {...register('contactPhone')} />
            </FieldRow>
          </div>
        </TabsContent>
      </Tabs>
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-border pt-5">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting || !canSubmit}
            onClick={handleSaveDraft}
          >
            {isSubmitting ? 'Saving…' : 'Save Draft'}
          </Button>
          <Button type="submit" disabled={isSubmitting || !canSubmit}>
            {isSubmitting ? 'Creating…' : 'Next'}
          </Button>
        </div>
      </div>
    </form>
  );
}

function FieldRow({
  label,
  error,
  hint,
  hintClassName,
  className,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  hintClassName?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const id = `f-${label.replace(/[^a-z0-9]/gi, '').toLowerCase()}`;
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        {hint ? <span className={`text-xs ${hintClassName ?? 'text-muted-foreground'}`}>{hint}</span> : null}
      </div>
      <div id={id}>{children}</div>
      {error ? (
        <p className="text-xs font-medium text-destructive">{error}</p>
      ) : null}
    </div>
  );
}

/**
 * `companySchema`'s cross-field rules (currently: Client Email vs. User
 * Email must differ) use `superRefine` + `ctx.addIssue`, which always tags
 * the issue `type: 'custom'` — the one react-hook-form error type no
 * built-in zod check (`.email()`, `.min()`, etc.) ever produces. That's the
 * split point: a field's own ordinary format/required error still reads as
 * `FieldRow`'s normal small caption (`captionError`), while a cross-field
 * issue is elevated into the bigger `CrossFieldAlert` box below the field
 * (`crossFieldAlertMessage`) — a plain-invalid field otherwise looks
 * untouched even though it's equally the reason Next stays disabled.
 */
function captionError(error?: FieldError): string | undefined {
  return error?.type === 'custom' ? undefined : error?.message;
}

function crossFieldAlertMessage(error?: FieldError): string | undefined {
  return error?.type === 'custom' ? error.message : undefined;
}

function CrossFieldAlert({ message, className }: { message?: string; className?: string }) {
  if (!message) return null;
  return (
    // `inline-flex` + `w-fit`, not `flex` — a grid item stretches to fill
    // its cell by default even with `display:flex`, which is what made this
    // stretch across an otherwise-empty second column. `w-fit` overrides
    // that so the box sizes to the message instead.
    <div
      className={cn(
        'inline-flex w-fit items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700',
        className,
      )}
    >
      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
      {message}
    </div>
  );
}
