import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Controller, useForm, useWatch, type FieldError } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PhoneInput } from '@/components/ui/phone-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useGetCompaniesDropdownQuery, useGetDirectoryClientsDropdownQuery } from '@/features/clients/directoryApi';
import { useCheckClientUserEmailStatusQuery } from '@/features/clientUsers/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';
import { maskStoredPhone } from '@/lib/phoneMask';
import { useResetScrollOnResize } from '@/lib/useResetScrollOnResize';
import { cn } from '@/lib/utils';

import { useCheckClientEmailAvailableQuery } from '../api';
import { companySchema, type CompanyFormInput } from '../schemas';
import type { CompanySection } from '../types';
import { useIsFormValid } from '../useIsFormValid';
import { clientChoiceComplete, mustPickExistingClient } from './existingClientRule';

/** Debounce for this step's live email-availability checks (Client email,
 * Contact email) — querying on every keystroke would spam the backend.
 * Picking an *existing* company itself has no equivalent check: a Company
 * may hold any number of simultaneously-active Client tenants, so any
 * existing company is always a valid pick. */
const EMAIL_CHECK_DEBOUNCE_MS = 400;

/** Loose shape check, not full validation (the zod schema's own `.email()`
 * already owns that) — just enough to avoid firing the live email-check
 * against an obviously-unfinished string while the admin is still typing. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
  /** Mirrors the form's live, not-yet-submitted field values into the
   * wizard's own `draft` state (debounced) — purely so the local
   * crash/tab-close recovery snapshot (`wizardDraftStorage.ts`) reflects
   * whatever was actually typed, not just what was last committed via Next
   * or Save Draft. Never validated, never sent anywhere else — `onSubmit`/
   * `onSaveDraft` remain the only real persistence paths. Optional so a
   * caller that doesn't care about local recovery (none today, but no
   * reason to force it) isn't required to pass a no-op. */
  onLiveChange?: (values: CompanyFormInput) => void;
}

/**
 * The backend's CreateCustomerDto field names don't all match this form's —
 * `primaryEmail`/`primaryContactName`/`phone` vs `contactEmail`/`contactName`/
 * `contactPhone` — so a server-reported field name has to be translated
 * before it can be used with `setError`, or the highlight silently lands on
 * nothing. `newCompanyName`/`companyName` map to `name` for compatibility
 * with the shared backend DTO (still used by external registration's own
 * "New Company" mode) — 2026-10-29: this form itself can no longer trigger
 * either, since internal onboarding dropped the "New Company" mode.
 */
const BACKEND_TO_FORM_FIELD: Record<string, keyof CompanyFormInput> = {
  name: 'name',
  clientName: 'clientName',
  clientEmail: 'clientEmail',
  // The billing contact IS the primary client user (no separate fields) —
  // a problem with the primary user's name/email lands on the billing ones.
  primaryContactName: 'clientName',
  primaryEmail: 'clientEmail',
  email: 'clientEmail',
  phone: 'contactPhone',
  newCompanyName: 'name',
  companyName: 'name',
};

export function CompanyStep({
  initial,
  isSubmitting = false,
  onSubmit,
  onSaveDraft,
  onCancel,
  onLiveChange,
}: CompanyStepProps) {
  const dispatch = useAppDispatch();
  // activeOnly: true (2026-10-14) — this picker should only ever offer
  // active companies/clients to onboard a new subscription against.
  // withClientUsers: true (2026-12-15, user request) — and only companies
  // with an active client that has a client user (the client picked below).
  const { data: companies = [], isLoading: companiesLoading } = useGetCompaniesDropdownQuery({
    activeOnly: true,
    withClientUsers: true,
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  useResetScrollOnResize(scrollRef);

  const form = useForm<CompanyFormInput>({
    resolver: zodResolver(companySchema),
    mode: 'onChange',
    defaultValues: initial ?? {
      // Always 'existing' — internal onboarding no longer offers a "New
      // Company" mode (2026-10-29, explicit decision): every onboarding
      // picks an already-real company (created separately via the
      // Companies page). `companyMode` is kept on the schema/payload only
      // because downstream consumers (OnboardingWizardPage's submit
      // translation, PaymentStep) still read it — external registration's
      // own schema is untouched and still supports both modes.
      companyMode: 'existing',
      companyId: undefined,
      existingClientId: undefined,
      name: '',
      clientName: '',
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
    if (initial) {
      reset(initial);
      setExistingClientId(initial.existingClientId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  // Mirrors every live keystroke (debounced) into the wizard's own local
  // crash/tab-close recovery snapshot — previously that snapshot only ever
  // reflected a step's LAST COMMITTED values (via onSubmit/onSaveDraft), so
  // an interruption before either was clicked lost everything typed so far
  // even though the Onboarding Requests list's own banner claimed work had
  // been "recovered." Validity is irrelevant here — an incomplete/invalid
  // in-progress form is still worth restoring exactly as typed.
  const liveValues = useWatch({ control });
  useEffect(() => {
    if (!onLiveChange) return;
    const timeout = window.setTimeout(() => {
      onLiveChange(liveValues as CompanyFormInput);
    }, 400);
    return () => window.clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveValues]);

  const watchedCompanyId = useWatch({ control, name: 'companyId' });

  const selectedCompanyUuid = companies.find((c) => c.companyId === watchedCompanyId)?.id;

  // A Client can hold any number of Subscriptions — this dropdown lets the
  // admin pick an already-real client of the selected company to open a new
  // subscription for, instead of always creating a brand-new Client (which
  // the backend has no other way to avoid — see `existingClientId` below).
  // The real, unpaginated `clients/dropdown` endpoint (2026-09-22) — already
  // sorted by name server-side — not the Clients directory page's own
  // paginated one padded with a large page size.
  const { data: companyClients = [], isFetching: companyClientsLoading } = useGetDirectoryClientsDropdownQuery(
    { companyId: selectedCompanyUuid, activeOnly: true, withUsers: true },
    { skip: !selectedCompanyUuid },
  );
  // The single source of truth for "which existing client, if any, is
  // currently picked" — drives the dropdown's own displayed value AND
  // whether Client Name/Email Address are hidden in favour of the
  // confirmation summary below. (Previously two separate state variables
  // that were supposed to always move together but could drift apart —
  // unified into one so that's no longer possible.) Plain component state,
  // not `useWatch`: this field has no actual `<input>`/`<Controller>` ever
  // registering it with react-hook-form, and driving the UI off a watch of
  // an unregistered field doesn't reliably re-render; `setValue` below
  // still keeps the real RHF field in sync for submission.
  const [existingClientId, setExistingClientId] = useState<string | undefined>(
    initial?.existingClientId,
  );
  // Whether the picked existing client came with a phone — then it's locked
  // like its name and email; with none on file it stays fillable (required).
  const [existingClientHasPhone, setExistingClientHasPhone] = useState(
    Boolean(initial?.existingClientId && initial.contactPhone),
  );

  const isFormValid = useIsFormValid(control, companySchema);

  // Live "is this client email available" check — a Client's name may
  // repeat (see BRD/schema doc comment), its email may not. The field
  // itself is optional, so an empty/unfinished value skips the check
  // entirely rather than reporting a false duplicate.
  const clientEmailValue = useWatch({ control, name: 'clientEmail' });
  const [debouncedClientEmail, setDebouncedClientEmail] = useState('');
  useEffect(() => {
    const trimmed = (clientEmailValue ?? '').trim();
    const timer = setTimeout(() => setDebouncedClientEmail(trimmed), EMAIL_CHECK_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [clientEmailValue]);

  // Skipped entirely once an existing client is picked — the field is now
  // just a locked, prefilled display of that SAME client's own email, not a
  // new value to check for a duplicate against (it would always "conflict"
  // with the very client it's showing).
  const { data: clientEmailAvailability, isFetching: isCheckingClientEmail } =
    useCheckClientEmailAvailableQuery(
      { clientEmail: debouncedClientEmail },
      { skip: existingClientId !== undefined || !EMAIL_SHAPE.test(debouncedClientEmail) },
    );

  useEffect(() => {
    if (existingClientId !== undefined) {
      clearErrors('clientEmail');
      return;
    }
    if (!EMAIL_SHAPE.test(debouncedClientEmail)) return;
    if (clientEmailAvailability?.available === false) {
      setError('clientEmail', { type: 'server', message: clientEmailAvailability.message });
    } else if (clientEmailAvailability?.available === true) {
      clearErrors('clientEmail');
    }
  }, [clientEmailAvailability, debouncedClientEmail, existingClientId, setError, clearErrors]);

  const isClientEmailAvailable = existingClientId !== undefined || clientEmailAvailability?.available !== false;

  // The Billing Contact is the primary client user: its name and email are
  // copied into the primary-user fields (contactName/contactEmail), which
  // the rest of the wizard and the API still read — no separate inputs.
  const billingName = useWatch({ control, name: 'clientName' });
  useEffect(() => {
    setValue('contactName', billingName ?? '', { shouldValidate: true });
  }, [billingName, setValue]);
  useEffect(() => {
    setValue('contactEmail', clientEmailValue ?? '', { shouldValidate: true });
  }, [clientEmailValue, setValue]);

  // Live email check — same debounce pattern as the name-availability check
  // above, watching contactEmail instead. Runs for BOTH company modes: a
  // brand-new company has no assignments of its own, but the real question
  // is whether this email already belongs to some OTHER company — that can
  // happen regardless of mode, and the backend's write-time
  // assertSameCompany() throws exactly that unconditionally (create() 409s
  // with USER_COMPANY_MISMATCH regardless of new-vs-existing company).
  const contactEmailValue = useWatch({ control, name: 'contactEmail' });
  const [debouncedContactEmail, setDebouncedContactEmail] = useState('');
  useEffect(() => {
    const trimmed = (contactEmailValue ?? '').trim().toLowerCase();
    const timer = setTimeout(() => setDebouncedContactEmail(trimmed), EMAIL_CHECK_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [contactEmailValue]);

  // Purpose-built backend lookup (2026-09-22) — same status check the public
  // external-registration flow already uses, `includeName: true` server-side
  // since staff are already authenticated. Replaces fetching an entire
  // client-user list and re-deriving mapped/different-company client-side —
  // see clientUsers/api.ts's own doc comment on `checkClientUserEmailStatus`.
  // `companyId` is only passed once a company has actually been picked —
  // omitting it (see that endpoint's own doc comment) makes the backend
  // treat any existing assignment at all as a mismatch, which is exactly
  // right before a company pick exists yet to compare against.
  // Skipped for a picked existing client (2026-12-20, found live): its
  // contact is shown for confirmation only and nothing is mapped from it —
  // the existing-client path sends just the client's id — so a "belongs to
  // a different company" result there wrongly blocked Next.
  const emailCheckSkip = existingClientId !== undefined || !EMAIL_SHAPE.test(debouncedContactEmail);
  const { data: rawEmailCheck, isFetching: emailCheckLoading } = useCheckClientUserEmailStatusQuery(
    {
      email: debouncedContactEmail,
      ...(watchedCompanyId !== undefined ? { companyId: watchedCompanyId } : {}),
    },
    { skip: emailCheckSkip },
  );
  // RTK Query's `skip: true` only prevents a NEW fetch — it does not clear
  // `data` back to `undefined`, so `rawEmailCheck` keeps serving whatever the
  // LAST non-empty email looked up actually resolved to even after the User
  // Email field is cleared back to empty. Without this, clearing the email
  // left the "Existing user — X will be mapped..." message (and the Name
  // field it locks) stuck showing a stale match for an email that's no
  // longer even in the box. Same stale-skip-cache class of bug as the
  // subscription Upgrade-dialog preview fix elsewhere in this app.
  const emailCheck = emailCheckSkip ? undefined : rawEmailCheck;

  // 2026-10-25, explicit user decision: the Name field used to auto-fill
  // from a matched existing person and lock (not editable) — removed. That
  // was built on a premise that's no longer true: the backend's find-or-
  // create-by-email upsert (OnboardingRequestRepository, 2026-10-13) was
  // changed to use THIS submission's own name on a reused email, not
  // silently discard it in favor of the old one. An admin can now freely
  // type any name here regardless of whether the email matches someone
  // already on file — it's no longer a misleading, ignored field.

  // Bug fix, found live 2026-10-25: switching which company is selected —
  // either the top-level Existing/New toggle, or re-picking a different
  // company while already in "Existing Company" mode — only ever cleared
  // `companyId`/`name`/`existingClientId`. Everything downstream of "which
  // company" (the picked client's Billing Contact/Email, and the Primary
  // User's Name/Email/Phone) was left showing the PREVIOUS company's data,
  // which then got submitted as-is if the admin didn't notice and manually
  // clear it themselves. All of it is scoped to one specific company/client
  // pick, so none of it can still be valid once that pick changes.
  const clearDownstreamOfCompanyChange = () => {
    // No `shouldValidate` here — same reasoning as the mode-switch handler
    // above: clearing a field the admin hasn't gotten to yet shouldn't
    // flash a "required" error on it. It validates normally once they type
    // into it, or on Next/Save Draft.
    setExistingClientId(undefined);
    setExistingClientHasPhone(false);
    setValue('existingClientId', undefined);
    setValue('clientName', '');
    setValue('clientEmail', '');
    setValue('contactName', '');
    setValue('contactEmail', '');
    setValue('contactPhone', '');
  };

  // A company that already has clients: one of them must be picked (no new
  // client under it here) — see existingClientRule.ts.
  const existingClientRequired = mustPickExistingClient({
    companySelected: selectedCompanyUuid !== undefined,
    clientsLoading: companyClientsLoading,
    clientCount: companyClients.length,
  });

  const canSubmit =
    clientChoiceComplete({ mustPick: existingClientRequired, existingClientId }) &&
    isFormValid &&
    isClientEmailAvailable &&
    !isCheckingClientEmail &&
    !emailCheckLoading &&
    emailCheck?.status !== 'different_company';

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
        await cb({ ...values, contactName: values.clientName, contactEmail: values.clientEmail });
      } catch (err) {
        const parsed = parseApiError(err, 'Failed to create client record.');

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
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-1 py-1">
      <div>
        <h2 className="text-base font-semibold">Company details</h2>
        <p className="text-sm text-muted-foreground">
          Basic company information. Written to the client record on
          activation.
        </p>
      </div>

      <div className="space-y-4">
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
                  // A different company's client list no longer applies —
                  // don't leave a stale prior selection (or that prior
                  // selection's Billing Contact/Email/Phone) showing.
                  clearDownstreamOfCompanyChange();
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
                  {!companiesLoading && companies.length === 0 ? (
                    <div className="px-2 py-1.5 text-xs text-muted-foreground">
                      No companies found. Create the company first from the Companies page.
                    </div>
                  ) : null}
                </SelectContent>
              </Select>
            )}
          />
          {errors.companyId ? (
            <p className="text-xs font-medium text-destructive">{errors.companyId.message}</p>
          ) : null}
        </div>

        {selectedCompanyUuid && companyClients.length > 0 ? (
          <div className="space-y-1.5">
            <Label htmlFor="f-prefill-client">Use an existing client *</Label>
            <Select
              // '' shows the placeholder — no client picked means a new
              // client is created from the fields below.
              value={existingClientId ?? ''}
              onValueChange={(v) => {
                const picked = companyClients.find((c) => c.id === v);
                if (!picked) return;
                // A Client can hold any number of Subscriptions — picking
                // one here opens a NEW subscription for that same, already-
                // real Client instead of creating another Client under the
                // company. Client Name/Email below are prefilled with this
                // SAME client's own values purely so the admin can see who
                // they picked — locked (not editable) and never actually
                // submitted, so the live duplicate-email check is skipped
                // for them too (it would otherwise always "conflict" with
                // the very client being shown).
                setExistingClientId(picked.id);
                setValue('existingClientId', picked.id, { shouldValidate: true });
                setValue('clientName', picked.clientName, { shouldValidate: true });
                setValue('clientEmail', picked.email ?? '', { shouldValidate: true });
                // The phone on file (primary user's, else the client's) —
                // locked like the name and email (2026-12-20); only a
                // client with no phone on file leaves it to fill in, since
                // it's required.
                setExistingClientHasPhone(Boolean(picked.phone));
                setValue('contactPhone', maskStoredPhone(picked.phone), { shouldValidate: true });
              }}
              disabled={isSubmitting || companyClientsLoading}
            >
              <SelectTrigger id="f-prefill-client" aria-required>
                <SelectValue
                  placeholder={companyClientsLoading ? 'Loading clients…' : 'Select a client'}
                />
              </SelectTrigger>
              <SelectContent>
                {companyClients.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.clientName}
                    {c.email ? ` — ${c.email}` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              This company already has clients. The new subscription is added to the client you pick
              and paid with its payment method on file.
            </p>
          </div>
        ) : null}

        {/* Locked (not just disabled-while-submitting) once an existing
            client is picked — this is that SAME client's own name/email,
            shown for confirmation only, never actually submitted (the
            existing-client commit path only sends its id). Editing them
            wouldn't do anything, so they're read-only rather than
            misleadingly editable. */}
        <FieldRow label="Billing Contact *" error={errors.clientName?.message}>
          <Input
            placeholder="John Smith"
            disabled={isSubmitting || existingClientId !== undefined || existingClientRequired}
            aria-invalid={!!errors.clientName}
            {...register('clientName')}
          />
        </FieldRow>

        <FieldRow label="Billing Email Address *" error={captionError(errors.clientEmail)}>
          <Input
            type="email"
            placeholder="client@company.com"
            disabled={isSubmitting || existingClientId !== undefined || existingClientRequired}
            aria-invalid={!!errors.clientEmail}
            {...register('clientEmail')}
          />
        </FieldRow>
        <CrossFieldAlert message={crossFieldAlertMessage(errors.clientEmail)} />

        {/* The billing contact becomes the primary client user — its email
            is live-checked against existing people (debounced backend
            lookup), only once it's a complete address. */}
        {existingClientId === undefined && emailCheck?.status === 'mapped' ? (
          <p className="text-xs font-medium text-emerald-700">
            Existing user — {emailCheck.fullName ?? 'this person'} will be mapped to this client too.
          </p>
        ) : emailCheck?.status === 'different_company' ? (
          <CrossFieldAlert message="This email already belongs to a person in a different company and can't be added here." />
        ) : null}

        <FieldRow label="Billing Phone Number *" error={errors.contactPhone?.message}>
          <PhoneInput
            placeholder="+1 (555) 000-0000"
            // Locked with the name and email: while an existing client has
            // to be picked, and once one with a phone on file is.
            disabled={
              isSubmitting ||
              (existingClientId === undefined
                ? existingClientRequired
                : existingClientHasPhone)
            }
            aria-invalid={!!errors.contactPhone}
            {...register('contactPhone')}
          />
        </FieldRow>

        <p className="text-xs text-muted-foreground">
          The billing contact is set up as this client&apos;s primary user and receives the dashboard login.
        </p>
      </div>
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
