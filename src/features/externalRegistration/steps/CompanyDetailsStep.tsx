import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PhoneInput } from '@/components/ui/phone-input';
import { Separator } from '@/components/ui/separator';

import { useIsFormValid } from '@/features/onboarding/useIsFormValid';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';
import { useResetScrollOnResize } from '@/lib/useResetScrollOnResize';

import {
  useCheckExternalEmailStatusQuery,
  useLookupExternalCompanyByIdQuery,
  useMatchExternalCompanyQuery,
} from '../api';
import { externalCompanySchema, type ExternalCompanyFormInput } from '../schemas';

interface CompanyDetailsStepProps {
  initial?: ExternalCompanyFormInput;
  isSubmitting?: boolean;
  /** Locked, view-only mode — every field disabled, Continue disabled, Back
   * still works. Set once payment has succeeded: these details are already
   * paid for and can no longer be edited, but staff/the client can still
   * look back at what was submitted. */
  readOnly?: boolean;
  onSubmit: (values: ExternalCompanyFormInput) => Promise<void>;
  onBack: () => void;
}

/**
 * The backend's CreateCustomerDto field names don't all match this form's —
 * `primaryEmail`/`primaryContactName`/`phone` vs `contactEmail`/`contactName`/
 * `contactPhone` — same translation the internal wizard's CompanyStep.tsx
 * needs for the same reason (see BACKEND_TO_FORM_FIELD there).
 */
const BACKEND_TO_FORM_FIELD: Record<string, keyof ExternalCompanyFormInput> = {
  name: 'name',
  companyId: 'companyId',
  clientName: 'clientName',
  clientEmail: 'clientEmail',
  primaryContactName: 'contactName',
  primaryEmail: 'contactEmail',
  // userAlreadyExistsException() (backend) sets field: 'email', not
  // 'primaryEmail' — the "this email is already registered" duplicate
  // conflict needs its own entry here or it silently falls through to a
  // toast-only error with no field highlighted.
  email: 'contactEmail',
  phone: 'contactPhone',
};

const DEBOUNCE_MS = 400;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function CompanyDetailsStep({
  initial,
  isSubmitting = false,
  readOnly = false,
  onSubmit,
  onBack,
}: CompanyDetailsStepProps) {
  const fieldsDisabled = isSubmitting || readOnly;
  const scrollRef = useRef<HTMLDivElement>(null);
  useResetScrollOnResize(scrollRef);
  const dispatch = useAppDispatch();
  const { register, control, handleSubmit, setValue, setError, formState: { errors } } = useForm<ExternalCompanyFormInput>({
    resolver: zodResolver(externalCompanySchema),
    mode: 'onChange',
    defaultValues: initial ?? {
      companyMode: 'new',
      companyId: undefined,
      name: '',
      clientName: '',
      clientEmail: '',
      contactName: '',
      contactEmail: '',
      contactPhone: '',
    },
  });
  const isFormValid = useIsFormValid(control, externalCompanySchema);

  const companyMode = useWatch({ control, name: 'companyMode' });
  const watchedCompanyId = useWatch({ control, name: 'companyId' });

  // The input always shows exactly what was typed (never overwritten with
  // an existing company's official name — only its id gets used), while a
  // debounced call to `matchExternalCompany` silently decides behind the
  // scenes whether this links to an existing company or creates a new one
  // — no visible indication either way. The match check itself stays a
  // single exact match or null, never a list (see matchExternalCompany's
  // own doc comment). The authoritative version of this same check runs
  // again server-side at submit time.
  //
  // Restored from `companyDisplayName` (not `name`) when re-opening a saved
  // draft: `name` is deliberately left `undefined` in 'existing' mode (only
  // `companyId` is ever submitted there), so falling back to it here would
  // show a blank box even though the match itself is still correctly
  // restored — confusing, since nothing was actually lost. `companyDisplayName`
  // is purely cosmetic (see its own doc comment in schemas.ts) and mirrors
  // whatever this box showed at save time, in either mode.
  const [companyText, setCompanyText] = useState(initial?.companyDisplayName ?? initial?.name ?? '');
  const [debouncedCompanyText, setDebouncedCompanyText] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedCompanyText(companyText.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [companyText]);

  const { data: companyMatch } = useMatchExternalCompanyQuery(debouncedCompanyText, {
    skip: readOnly || debouncedCompanyText.length < 2,
  });

  const handleCompanyTextChange = (value: string) => {
    setCompanyText(value);
    // Optimistic default for every keystroke — upgraded to 'existing' below
    // once the debounced match check resolves. Keeps `name` (the field
    // actually submitted) in sync even if the user hits Continue before the
    // 400ms debounce settles. `companyDisplayName` mirrors the box
    // cosmetically either way (see its own doc comment) so a later draft
    // reload can restore this same visible text.
    setValue('companyMode', 'new', { shouldValidate: true });
    setValue('companyId', undefined);
    setValue('name', value, { shouldValidate: true });
    setValue('companyDisplayName', value);
  };

  useEffect(() => {
    if (debouncedCompanyText.length < 2 || !companyMatch) {
      return;
    }
    setValue('companyMode', 'existing', { shouldValidate: true });
    setValue('companyId', companyMatch.companyId, { shouldValidate: true });
    setValue('name', undefined);
    setValue('companyDisplayName', companyText);
  }, [companyMatch, companyText, debouncedCompanyText, setValue]);

  // One-time fallback for a draft saved BEFORE `companyDisplayName` existed
  // (or any other draft that otherwise never captured it) — `companyMode`
  // restores as 'existing' with a real `companyId`, but the visible box has
  // nothing to show (`companyText` initialized blank above). Rather than
  // leaving it permanently blank, look the company's real name back up by
  // id once on mount. Only fires when genuinely needed: skipped once
  // `companyText` is already non-empty (either `companyDisplayName` DID
  // restore it, or the person has since typed something themselves).
  const needsCompanyNameLookup = initial?.companyMode === 'existing' && companyText.trim().length === 0;
  const { data: lookedUpCompany } = useLookupExternalCompanyByIdQuery(initial?.companyId ?? 0, {
    skip: readOnly || !needsCompanyNameLookup || !initial?.companyId,
  });
  useEffect(() => {
    if (!lookedUpCompany) return;
    setCompanyText(lookedUpCompany.companyName);
    setValue('companyDisplayName', lookedUpCompany.companyName);
  }, [lookedUpCompany, setValue]);

  // Live "is this email already registered?" check — runs for BOTH company
  // modes now. A brand-new company has no assignments of its own, but the
  // real question is whether this email already belongs to any OTHER
  // company — that can absolutely happen even when registering a new one,
  // and the backend's write-time assertSameCompany() throws exactly that
  // case unconditionally (create() 409s with USER_COMPANY_MISMATCH
  // regardless of new-vs-existing company mode). `companyId` is only
  // included in 'existing' mode — omitting it (see checkExternalEmailStatus's
  // own doc comment) makes checkEmailStatus treat any existing assignment at
  // all as a mismatch, which is exactly right for 'new' mode: there's no
  // company yet to compare against. Public endpoint, so — unlike the
  // internal wizard, which can check client-side against already-loaded
  // staff data — this hits the external/users/check-email route and never
  // learns a matched person's name (see checkEmailStatus's own doc comment,
  // backend).
  const contactEmailValue = useWatch({ control, name: 'contactEmail' });
  const [debouncedEmail, setDebouncedEmail] = useState('');
  useEffect(() => {
    const trimmed = (contactEmailValue ?? '').trim().toLowerCase();
    const timer = setTimeout(() => setDebouncedEmail(trimmed), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [contactEmailValue]);

  // `emailStatus` itself is intentionally unused below — this live,
  // pre-submit check used to block Continue / show a red error for
  // `'different_company'`, but that's no longer correct: since the
  // 2026-09-15 deferred-checkout rewrite, the real company/client-mismatch
  // check doesn't run until `createCustomer()` fires at the end of the
  // Payment step (after a real card charge), not here at Step 1 — so this
  // live check was blocking users for a condition that, by the time they'd
  // actually reach the real gate, is now staged for staff review instead of
  // rejected outright (see onboarding-staging-review.spec.md's addendum).
  // Keeping the query call itself (rather than deleting the hook) since
  // `GET external/users/check-email` may still serve other legitimate
  // purposes; only this call site's use of its result was removed.
  useCheckExternalEmailStatusQuery(
    {
      email: debouncedEmail,
      ...(companyMode === 'existing' && watchedCompanyId !== undefined ? { companyId: watchedCompanyId } : {}),
    },
    {
      skip: readOnly || !EMAIL_SHAPE.test(debouncedEmail),
    },
  );

  // Field-level state is preserved automatically — react-hook-form only
  // resets values on an explicit reset() call, and neither error path below
  // calls one, so a rejected submission leaves everything typed as-is.
  const handleFormSubmit = handleSubmit(async (values) => {
    try {
      await onSubmit(values);
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to create your registration. Please try again.');

      if (isDuplicateConflict(parsed)) {
        dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
        const formField = parsed.field ? BACKEND_TO_FORM_FIELD[parsed.field] : undefined;
        if (formField) {
          // No message here — the toast already says it. Setting the error
          // with no message still marks the field invalid (red border via
          // aria-invalid) without repeating the same text under the input.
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

      // Anything else (network error, 5xx — including a company deleted
      // between search and submit, resolveCompany's own 404) is already
      // surfaced by the parent's toast — nothing further to show inline
      // here, there's no field left to attach a "company not found" to.
    }
  });

  return (
    // `h-full min-h-0 flex-col` — mirrors SelectPackageStep.tsx's own fix:
    // the header and the Back/Continue footer stay fixed in place, and only
    // the field list (the part that can grow long depending on breakpoint/
    // company-match state) scrolls, in its own bounded region below.
    <form onSubmit={handleFormSubmit} className="flex h-full min-h-0 flex-col gap-4 sm:gap-5">
      <div className="shrink-0">
        <p className="text-[11px] font-bold uppercase tracking-wider text-primary sm:text-xs">Company details</p>
        <h2 className="client-ops-heading mt-1 text-lg font-bold text-foreground sm:text-2xl">Tell us about the company</h2>
        <p className="mt-1 text-[13px] text-muted-foreground sm:text-sm">
          {/* Shorter copy below `sm` so it holds to two lines on a phone. */}
          <span className="sm:hidden">Enter your company and client contact information.</span>
          <span className="hidden sm:inline">
            Enter your company’s name and client contact information. This will be used for account setup and
            registration.
          </span>
        </p>
      </div>

      {/* `px-1` (both axes, not just `pr-1`) — without it the first/last
          field's own focus ring gets clipped by this scroll container's
          edge, since `overflow-y-auto` forces `overflow-x` to `auto` too per
          the CSS spec, clipping the ring on that axis as well. Same fix
          already applied to the internal onboarding wizard's own step
          components (CompanyStep.tsx et al.). */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1 sm:space-y-5">
      <Field label="Company / Organisation" required error={errors.name?.message ?? errors.companyId?.message}>
        <Input
          value={companyText}
          onChange={(e) => handleCompanyTextChange(e.target.value)}
          placeholder="Your company or organisation's name"
          disabled={fieldsDisabled}
          aria-invalid={!!errors.name || !!errors.companyId}
        />
      </Field>

      <Field label="Billing Contact" required error={errors.clientName?.message}>
        <Input
          placeholder="John Smith"
          disabled={fieldsDisabled}
          aria-invalid={!!errors.clientName}
          {...register('clientName')}
        />
      </Field>

      <Field label="Billing Email Address" required error={errors.clientEmail?.message}>
        <Input
          type="email"
          placeholder="client@company.com"
          disabled={fieldsDisabled}
          aria-invalid={!!errors.clientEmail}
          {...register('clientEmail')}
        />
      </Field>

      <Separator />

      <div>
        <h2 className="text-base font-semibold">Primary User Details</h2>
        <p className="text-[13px] text-muted-foreground sm:text-sm">
          <span className="sm:hidden">The main contact for this client.</span>
          <span className="hidden sm:inline">
            The main contact for this client — seeded as the primary client user on activation.
          </span>
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="User Name" required error={errors.contactName?.message}>
          <Input
            placeholder="Full name"
            disabled={fieldsDisabled}
            aria-invalid={!!errors.contactName}
            {...register('contactName')}
          />
        </Field>
        <Field label="User Email" required error={errors.contactEmail?.message}>
          <Input
            type="email"
            placeholder="name@company.com"
            disabled={fieldsDisabled}
            aria-invalid={!!errors.contactEmail}
            {...register('contactEmail')}
          />
        </Field>
      </div>

      <Field label="User Phone Number" required error={errors.contactPhone?.message}>
        <PhoneInput
          placeholder="+1 (555) 000-0000"
          disabled={fieldsDisabled}
          aria-invalid={!!errors.contactPhone}
          {...register('contactPhone')}
        />
      </Field>
      </div>

      <div className="flex shrink-0 justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack} disabled={isSubmitting}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
        <Button type="submit" disabled={fieldsDisabled || !isFormValid}>
          {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Continue
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </form>
  );
}

function Field({
  label,
  required,
  error,
  hint,
  hintClassName,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  hintClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label>
          {label}
          {required ? ' *' : ''}
        </Label>
        {hint ? <span className={`text-xs ${hintClassName ?? 'text-muted-foreground'}`}>{hint}</span> : null}
      </div>
      {children}
      {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
    </div>
  );
}
