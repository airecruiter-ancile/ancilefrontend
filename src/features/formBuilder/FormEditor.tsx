import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Calendar,
  Check,
  CircleDot,
  Eye,
  GripVertical,
  Hash,
  Heading1,
  Heading2,
  ImageOff,
  ImagePlus,
  ImageUp,
  Info,
  Italic,
  ListChecks,
  ListTodo,
  Loader2,
  Mail,
  Paperclip,
  Phone,
  Pilcrow,
  Plus,
  Signature,
  SquareCheck,
  SquareChevronDown,
  SquarePen,
  TextAlignJustify,
  Trash2,
  Type,
  Underline,
  X,
  type LucideIcon,
} from 'lucide-react';
import { RichTextContent } from '@/components/RichTextContent';
import { FORM_TEMPLATE_STATUS } from '@/components/StatusBadge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { Can } from '@/features/auth/Can';
import { Badge } from '@/components/ui/badge';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import {
  formExampleImageSrc,
  useAddFieldMutation,
  useDeleteFieldMutation,
  useGetProductDataRequirementsQuery,
  useReorderFieldsMutation,
  useSetFormStatusMutation,
  useUpdateFieldMutation,
  useUploadFormExampleImageMutation,
} from '@/features/formBuilder/api';
import { EditFormSettingsDialog } from '@/features/formBuilder/EditFormSettingsDialog';
import { FormAppearanceDialog } from '@/features/formBuilder/FormAppearanceDialog';
import { checkImageFile, IMAGE_ACCEPT } from '@/features/formBuilder/formImages';
import { FormPreview } from '@/features/formBuilder/FormPreview';
import { PageBreakControl } from '@/features/formBuilder/PageBreakControl';
import { canStartPage, pageStarts } from '@/features/formBuilder/pageFlow';
import { ParagraphContentDialog } from '@/features/formBuilder/ParagraphContentDialog';
import { groupFieldsIntoRows } from '@/features/formBuilder/formLayout';
import { fieldOptionEntries, optionLabelFor, optionValueSlug } from '@/features/formBuilder/optionValues';
import { CountryCodePicker } from '@/features/formBuilder/CountryCodePicker';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDateTime } from '@/lib/format';
import { richTextToPlain } from '@/lib/richText';
import { getFieldKind, type DataRequirement, type FormField, type FormFieldType, type FormTemplate } from '@/types/domain';

// Keywords added to supplement code/name matching for specific requirements
const REQ_EXTRA_KEYWORDS: Record<string, string[]> = {
  COMPANY_SIZE: ['scale'],
  INDUSTRY: ['sector', 'domain'],
  RECRUITMENT_VOLUME: ['hiring'],
};

function getReqKeywords(req: DataRequirement): string[] {
  return [
    ...req.code.toLowerCase().split('_'),
    ...req.name.toLowerCase().split(/\s+/),
    ...(REQ_EXTRA_KEYWORDS[req.code] ?? []),
  ];
}

function suggestRequirements(label: string, reqs: DataRequirement[]): DataRequirement[] {
  const words = label.toLowerCase().split(/[\s_-]+/).filter((w) => w.length > 1);
  if (words.length === 0) return [];
  return reqs.filter((req) => {
    const keywords = getReqKeywords(req);
    return words.some((w) => keywords.some((k) => k.includes(w) || w.includes(k)));
  });
}

/** The field palette's sections, in display order. */
const FIELD_TYPE_GROUPS = ['Text & contact', 'Choices', 'Date & files', 'Layout'] as const;
type FieldTypeGroup = (typeof FIELD_TYPE_GROUPS)[number];

// Listed in palette order, section by section (lucide-react icons only).
export const FIELD_TYPES: {
  type: FormFieldType;
  label: string;
  icon: LucideIcon;
  /** One line under the type's name in the Field properties panel. */
  hint: string;
  group: FieldTypeGroup;
}[] = [
  { type: 'text', label: 'Text input', icon: Type, hint: 'Single-line answer', group: 'Text & contact' },
  { type: 'textarea', label: 'Long text', icon: TextAlignJustify, hint: 'Multi-line answer', group: 'Text & contact' },
  { type: 'email', label: 'Email', icon: Mail, hint: 'Email address, format checked', group: 'Text & contact' },
  { type: 'phone', label: 'Phone', icon: Phone, hint: 'Phone number, optional country code', group: 'Text & contact' },
  { type: 'number', label: 'Number', icon: Hash, hint: 'Numbers only, optional min/max', group: 'Text & contact' },
  { type: 'dropdown', label: 'Dropdown', icon: SquareChevronDown, hint: 'Pick one option from a list', group: 'Choices' },
  { type: 'multiselect', label: 'Multi-select', icon: ListChecks, hint: 'Dropdown, pick several', group: 'Choices' },
  { type: 'radio', label: 'Single choice', icon: CircleDot, hint: 'Radio buttons, pick one', group: 'Choices' },
  { type: 'checkbox', label: 'Checkbox', icon: SquareCheck, hint: 'A tick box, or one choice from options', group: 'Choices' },
  { type: 'multicheckbox', label: 'Multi Checkbox', icon: ListTodo, hint: 'Checkboxes, pick several', group: 'Choices' },
  { type: 'date', label: 'Date', icon: Calendar, hint: 'A calendar date', group: 'Date & files' },
  { type: 'file', label: 'File upload', icon: Paperclip, hint: 'A file attachment', group: 'Date & files' },
  { type: 'image', label: 'Image upload', icon: ImageUp, hint: 'Named JPG / PNG images, e.g. ID cards', group: 'Date & files' },
  { type: 'signature', label: 'Signature', icon: Signature, hint: 'A drawn signature', group: 'Date & files' },
  { type: 'heading', label: 'Heading', icon: Heading1, hint: 'Section title (can start a new page)', group: 'Layout' },
  { type: 'subheading', label: 'Sub heading', icon: Heading2, hint: 'Sub-section title (can start a new page)', group: 'Layout' },
  { type: 'paragraph', label: 'Paragraph', icon: Pilcrow, hint: 'Text shown to the client, no answer', group: 'Layout' },
];

// 12-column-grid-style width presets. Adjacent fields whose colSpan sums to
// <=12 render side by side (see groupFieldsIntoRows below) — this is how
// "Phone next to Email" is achieved, as a separate action from drag-reorder.
const WIDTH_OPTIONS: { label: string; value: number }[] = [
  { label: 'Full', value: 12 },
  { label: 'Half', value: 6 },
  { label: 'Third', value: 4 },
];

/** Choice types whose options have a Label and a separate Stored value
 * (fbe.AC8–AC10). The older Checkbox-with-options keeps label = value. */
const STORED_VALUE_TYPES: ReadonlySet<FormFieldType> = new Set([
  'dropdown',
  'multiselect',
  'multicheckbox',
  'radio',
]);
function usesStoredValues(type: FormFieldType): boolean {
  return STORED_VALUE_TYPES.has(type);
}

interface FormEditorProps {
  form: FormTemplate;
  preFilled?: boolean;
  onDismissBanner?: () => void;
  onFormUpdated?: (updated: FormTemplate) => void;
}

export function FormEditor({ form, preFilled = false, onDismissBanner, onFormUpdated }: FormEditorProps) {
  const dispatch = useAppDispatch();
  const [addField, { isLoading: isCreating }] = useAddFieldMutation();
  const [updateField, { isLoading: isUpdating }] = useUpdateFieldMutation();
  const [deleteField] = useDeleteFieldMutation();
  const [reorderFields] = useReorderFieldsMutation();
  const [setStatus, { isLoading: isPublishing }] = useSetFormStatusMutation();

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const [previewOpen, setPreviewOpen] = useState(false);
  const [paragraphEditorOpen, setParagraphEditorOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  // Local draft — synced from server only when the selected field changes.
  // Saved explicitly via the Save button to avoid a PATCH on every keystroke.
  const [draft, setDraft] = useState<{
    type: FormFieldType;
    label: string;
    placeholder: string;
    helpText: string;
    required: boolean;
    options: string[];
    optionColSpans: number[];
    dependsOnFieldId: string | null;
    dependsOnValue: string | null;
    pageBreak: boolean;
    textAlign: FormField['textAlign'];
    fontSize: FormField['fontSize'];
    fontFamily: FormField['fontFamily'];
    fontBold: boolean;
    fontItalic: boolean;
    fontUnderline: boolean;
    defaultOption: string | null;
    minValue: string;
    maxValue: string;
    minLength: string;
    maxLength: string;
    /** Phone only. */
    countryCode: string | null;
    /** Image upload only — parallel to `options` (the document names). */
    optionImageUrls: string[];
    /** Dropdown only — stored value per option, parallel to `options`. */
    optionValues: string[];
    /** Image upload only — string-backed like minValue etc. */
    maxFileSizeMb: string;
  }>({
    type: 'text',
    label: '',
    placeholder: '',
    helpText: '',
    required: false,
    options: [],
    optionColSpans: [],
    dependsOnFieldId: null,
    dependsOnValue: null,
    pageBreak: false,
    textAlign: undefined,
    fontSize: undefined,
    fontFamily: undefined,
    fontBold: false,
    fontItalic: false,
    fontUnderline: false,
    defaultOption: null,
    minValue: '',
    maxValue: '',
    minLength: '',
    maxLength: '',
    countryCode: null,
    optionImageUrls: [],
    optionValues: [],
    maxFileSizeMb: '',
  });
  // Optimistic requirement selection: set immediately on dropdown pick so the
  // chips appear before the async PATCH completes. undefined = use server value.
  // A field can hold more than one tag (2026-10-12), so this is the full set,
  // not a single id — add/remove always replaces the whole array server-side.
  const [pendingReqIds, setPendingReqIds] = useState<number[] | undefined>(undefined);
  // True while the user is configuring a brand-new field that hasn't been POSTed yet.
  const [isAddingNew, setIsAddingNew] = useState(false);
  // Filters the "Requirement tag" dropdown's option list as the admin types —
  // reset whenever the dropdown closes so it doesn't stay filtered next time
  // it's reopened (possibly for a different field).
  const [reqSearch, setReqSearch] = useState('');

  // `form.productId` is already the real backend product UUID (toFrontendTemplate
  // reads it straight from the API response) — no lookup table needed.
  const { data: dataRequirements = [] } = useGetProductDataRequirementsQuery(form.productId, {
    skip: !form.productId,
  });

  useEffect(() => {
    if (selectedFieldId !== null && !form.fields.some((f) => f.id === selectedFieldId)) {
      setSelectedFieldId(form.fields[0]?.id ?? null);
    }
  }, [form.fields, selectedFieldId]);

  // Sync draft when the selected field changes (not on every server update).
  // `draftFieldId` is the field the draft was loaded from: until this effect
  // has run after a click, the draft still holds the previous field's values,
  // and the canvas must not read them as unsaved edits of the new one.
  const prevSelectedIdRef = useRef<string | null>(null);
  const [draftFieldId, setDraftFieldId] = useState<string | null>(null);
  useEffect(() => {
    if (selectedFieldId !== prevSelectedIdRef.current) {
      prevSelectedIdRef.current = selectedFieldId;
      setDraftFieldId(selectedFieldId);
      const f = form.fields.find((fld) => fld.id === selectedFieldId);
      setDraft({
        type: f?.type ?? 'text',
        label: f?.label ?? '',
        placeholder: f?.placeholder ?? '',
        helpText: f?.helpText ?? '',
        required: f?.required ?? false,
        options: f?.options ?? [],
        // Backfilled to the same length as `options` (defaulting each
        // missing entry to 12/full width) right from the sync, not left
        // shorter — an in-place `optionColSpans[idx] = ...` write below
        // must never produce a sparse array with holes (those serialize to
        // `null` in JSON, which the backend's `@IsInt({each:true})` rejects).
        optionColSpans: (f?.options ?? []).map((_, i) => f?.optionColSpans?.[i] ?? 12),
        dependsOnFieldId: f?.dependsOnFieldId ?? null,
        dependsOnValue: f?.dependsOnValue ?? null,
        pageBreak: f?.pageBreak ?? false,
        textAlign: f?.textAlign ?? undefined,
        fontSize: f?.fontSize ?? undefined,
        fontFamily: f?.fontFamily ?? undefined,
        fontBold: f?.fontBold ?? false,
        fontItalic: f?.fontItalic ?? false,
        fontUnderline: f?.fontUnderline ?? false,
        defaultOption: f?.defaultOption ?? null,
        minValue: f?.minValue != null ? String(f.minValue) : '',
        maxValue: f?.maxValue != null ? String(f.maxValue) : '',
        minLength: f?.minLength != null ? String(f.minLength) : '',
        maxLength: f?.maxLength != null ? String(f.maxLength) : '',
        countryCode: f?.countryCode ?? null,
        // Backfilled to `options`' length, same reason as optionColSpans.
        optionImageUrls: (f?.options ?? []).map((_, i) => f?.optionImageUrls?.[i] ?? ''),
        // A dropdown saved before stored values existed uses the label as
        // the value — shown as such, so its existing answers keep matching.
        optionValues: (f?.options ?? []).map((o, i) => f?.optionValues?.[i] || o),
        maxFileSizeMb: f?.maxFileSizeMb != null ? String(f.maxFileSizeMb) : '',
      });
      setPendingReqIds(undefined);
    }
  }, [selectedFieldId, form.fields]);

  const selectedField = useMemo<FormField | null>(
    () => form.fields.find((f) => f.id === selectedFieldId) ?? null,
    [form.fields, selectedFieldId],
  );

  const canvasRows = useMemo(() => groupFieldsIntoRows(form.fields), [form.fields]);
  // The page each block really opens, by the public form's own rule
  // (pageFlow.ts) — a "new page" heading at the very top opens nothing. The
  // field being edited counts with its unsaved "Start a new page here".
  const editingPageBreak =
    selectedFieldId !== null && selectedFieldId === draftFieldId && !isAddingNew ? draft.pageBreak : undefined;
  const pageStartMap = useMemo(
    () =>
      pageStarts(
        editingPageBreak === undefined
          ? form.fields
          : form.fields.map((f) => (f.id === selectedFieldId ? { ...f, pageBreak: editingPageBreak } : f)),
      ),
    [form.fields, selectedFieldId, editingPageBreak],
  );
  const pageCount = pageStartMap.size + 1;
  // Example images for an Image upload field's documents — uploaded the
  // moment one is picked (public store), saved with the field on Update.
  const [uploadExampleImage] = useUploadFormExampleImageMutation();
  const exampleInputRef = useRef<HTMLInputElement>(null);
  const exampleTargetRef = useRef<number | null>(null);
  const [uploadingExampleIdx, setUploadingExampleIdx] = useState<number | null>(null);

  // Every requirement currently tagged on the selected field — pendingReqIds
  // is set optimistically on dropdown pick/chip removal, so it wins over the
  // server value until the PATCH round-trips.
  const selectedReqIds = useMemo(() => {
    const ids = pendingReqIds !== undefined ? pendingReqIds : (selectedField?.dataRequirementIds ?? []);
    return ids;
  }, [selectedField, pendingReqIds]);

  const selectedReqs = useMemo(
    () => selectedReqIds.map((id) => dataRequirements.find((r) => r.dataRequirementId === id)).filter(
      (r): r is DataRequirement => r != null,
    ),
    [dataRequirements, selectedReqIds],
  );

  // Requirements already used by other fields — excluded from the dropdown
  // (each requirement still belongs to at most one field, same as before
  // multi-tag — only now "one field" can claim several).
  const usedReqIds = useMemo(() => {
    return new Set(
      form.fields
        .filter((f) => f.id !== selectedField?.id)
        .flatMap((f) => f.dataRequirementIds ?? []),
    );
  }, [form.fields, selectedField]);

  const availableRequirements = useMemo(
    () =>
      dataRequirements.filter(
        (r) => !usedReqIds.has(r.dataRequirementId) && !selectedReqIds.includes(r.dataRequirementId),
      ),
    [dataRequirements, usedReqIds, selectedReqIds],
  );

  const filteredRequirements = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    if (!q) return availableRequirements;
    return availableRequirements.filter((r) => r.name.toLowerCase().includes(q));
  }, [availableRequirements, reqSearch]);

  const suggestions = useMemo(() => {
    const label = isAddingNew ? draft.label : selectedField?.label;
    if (!label?.trim()) return [];
    // availableRequirements already excludes every already-selected id, so no
    // extra filter is needed here (unlike the single-tag version, which had
    // to filter out the one current pick by hand).
    return suggestRequirements(label, availableRequirements);
  }, [isAddingNew, draft.label, selectedField, availableRequirements]);

  // Which properties-panel controls to show for the selected/pending type
  // (form-builder.AC2, AC2_REV1) — input types show everything; Heading/Sub
  // heading show only Label; Paragraph shows only a multi-line Text field.
  const visibleControls = getVisibleFieldControls(draft.type);

  // Fields this one could depend on — a Checkbox-with-options field that
  // appears strictly earlier in the form. `form.fields` is already sorted by
  // fieldOrder (toFrontendTemplate), so array index doubles as order; a
  // brand-new field is always appended last (form-template.repository.ts),
  // so every existing field qualifies as "earlier" for it.
  const selectedIndex = isAddingNew
    ? form.fields.length
    : form.fields.findIndex((f) => f.id === selectedFieldId);
  const eligibleTriggers = useMemo(
    () =>
      form.fields.filter(
        (f, idx) =>
          idx < selectedIndex && (f.type === 'checkbox' || f.type === 'radio') && (f.options?.length ?? 0) > 0,
      ),
    [form.fields, selectedIndex],
  );

  const hasUnsavedChanges = useMemo(() => {
    if (!selectedField) return false;
    const savedOptions = selectedField.options ?? [];
    // Backfilled the same way the sync effect seeds `draft.optionColSpans`,
    // so an untouched field (never customized any option's width) doesn't
    // read as "changed" just because the saved array is shorter/empty.
    const savedColSpans = savedOptions.map((_, i) => selectedField.optionColSpans?.[i] ?? 12);
    const savedImageUrls = savedOptions.map((_, i) => selectedField.optionImageUrls?.[i] ?? '');
    const savedValues = savedOptions.map((o, i) => selectedField.optionValues?.[i] || o);
    const valuesChanged =
      usesStoredValues(draft.type) &&
      (draft.optionValues.length !== savedValues.length ||
        draft.optionValues.some((value, i) => value !== savedValues[i]));
    return (
      draft.type !== selectedField.type ||
      draft.label !== selectedField.label ||
      draft.placeholder !== (selectedField.placeholder ?? '') ||
      draft.helpText !== (selectedField.helpText ?? '') ||
      draft.required !== selectedField.required ||
      draft.options.length !== savedOptions.length ||
      draft.options.some((opt, i) => opt !== savedOptions[i]) ||
      draft.optionColSpans.length !== savedColSpans.length ||
      draft.optionColSpans.some((span, i) => span !== savedColSpans[i]) ||
      draft.dependsOnFieldId !== (selectedField.dependsOnFieldId ?? null) ||
      draft.dependsOnValue !== (selectedField.dependsOnValue ?? null) ||
      draft.pageBreak !== (selectedField.pageBreak ?? false) ||
      draft.textAlign !== (selectedField.textAlign ?? undefined) ||
      draft.fontSize !== (selectedField.fontSize ?? undefined) ||
      draft.fontFamily !== (selectedField.fontFamily ?? undefined) ||
      draft.fontBold !== (selectedField.fontBold ?? false) ||
      draft.fontItalic !== (selectedField.fontItalic ?? false) ||
      draft.fontUnderline !== (selectedField.fontUnderline ?? false) ||
      draft.defaultOption !== (selectedField.defaultOption ?? null) ||
      // minValue/maxValue/minLength/maxLength are string-backed in `draft`
      // (so an in-progress, not-yet-valid-number keystroke like "-" or ""
      // can be typed at all) but numeric on `selectedField` — compared as
      // strings both sides so a round-tripped "4444" vs 4444 don't read as
      // different just from type. Confirmed live: these four were missing
      // from this check entirely, so editing Min/Max value (or Min/Max
      // characters) never enabled "Update Field" no matter what was typed.
      draft.minValue !== (selectedField.minValue != null ? String(selectedField.minValue) : '') ||
      draft.maxValue !== (selectedField.maxValue != null ? String(selectedField.maxValue) : '') ||
      draft.minLength !== (selectedField.minLength != null ? String(selectedField.minLength) : '') ||
      draft.maxLength !== (selectedField.maxLength != null ? String(selectedField.maxLength) : '') ||
      valuesChanged ||
      draft.countryCode !== (selectedField.countryCode ?? null) ||
      draft.optionImageUrls.length !== savedImageUrls.length ||
      draft.optionImageUrls.some((url, i) => url !== savedImageUrls[i]) ||
      draft.maxFileSizeMb !== (selectedField.maxFileSizeMb != null ? String(selectedField.maxFileSizeMb) : '')
    );
  }, [draft, selectedField]);

  // Start adding a new field — no API call yet; just prime the draft.
  const startAddingField = (type: FormFieldType) => {
    setIsAddingNew(true);
    setSelectedFieldId(null);
    prevSelectedIdRef.current = null;
    setPendingReqIds(undefined);
    setDraft({
      type,
      label: '',
      placeholder: '',
      helpText: '',
      required: false,
      options: [],
      optionColSpans: [],
      dependsOnFieldId: null,
      dependsOnValue: null,
      pageBreak: false,
      textAlign: undefined,
      fontSize: undefined,
      fontFamily: undefined,
      fontBold: false,
      fontItalic: false,
      fontUnderline: false,
      defaultOption: null,
      minValue: '',
      maxValue: '',
      minLength: '',
      maxLength: '',
      // New phone fields start as US numbers; new Image upload fields at the
      // backend's own 5 MB default, shown so the designer sees the limit.
      countryCode: type === 'phone' ? '+1' : null,
      optionImageUrls: [],
      optionValues: [],
      maxFileSizeMb: type === 'image' ? '5' : '',
    });
  };

  // Sidebar type button: changes the type of the pending new field or the
  // currently-selected existing field (both just update `draft.type` —
  // nothing is persisted until "Update Field"/"Save field" is clicked), or
  // starts a new field when nothing is selected. Re-typing an existing
  // field is intentionally allowed — the "Field type" box in Field
  // properties is read-only only because it's driven by this palette, not
  // because changing it later is disallowed.
  //
  // The canvas card for the selected field must reflect this pending pick
  // immediately (see SortableFieldCard's own `pendingType` prop), not just
  // the properties panel — confirmed live: when only the panel updated, the
  // canvas badge kept showing the field's old, still-saved type while the
  // panel already showed the new one, so the two visibly disagreed right up
  // until Update Field was clicked (and clicking it DID silently persist
  // the new type, despite the panel's own input looking locked) — a field
  // labelled "Number" ended up saved as type 'email' this way with no
  // indication anything had changed.
  const handleTypeSelect = (type: FormFieldType) => {
    if (isAddingNew || selectedField) {
      setDraft((d) => ({ ...d, type }));
    } else {
      startAddingField(type);
    }
  };

  // Save button: creates when isAddingNew, updates when editing existing field.
  const handleSaveField = async () => {
    // Blank rows (started via "Add option" but never typed into) are dropped
    // at save time, not as the user types — keeping them in `draft.options`
    // while editing lets an in-progress row stay visible instead of
    // vanishing the instant it's added. optionColSpans is filtered by the
    // same kept indexes so the two arrays stay aligned.
    const keptIndexes = draft.options
      .map((o, i) => (o.trim().length > 0 ? i : -1))
      .filter((i) => i !== -1);
    const cleanedOptions = keptIndexes.map((i) => draft.options[i]!.trim());
    const cleanedOptionColSpans = keptIndexes.map((i) => draft.optionColSpans[i] ?? 12);
    const cleanedOptionImageUrls = keptIndexes.map((i) => draft.optionImageUrls[i] ?? '');
    // Dropdown stored values: a blank one is filled from its label; they
    // must be unique, or two options would save the same answer.
    const cleanedOptionValues =
      usesStoredValues(draft.type)
        ? keptIndexes.map(
            (i) =>
              (draft.optionValues[i] ?? '').trim() ||
              optionValueSlug(draft.options[i] ?? '') ||
              (draft.options[i] ?? '').trim(),
          )
        : [];
    if (new Set(cleanedOptionValues).size !== cleanedOptionValues.length) {
      dispatch(
        toastPushed({ variant: 'destructive', message: 'Each option needs a different stored value.' }),
      );
      return;
    }
    const hasCondition = draft.dependsOnFieldId != null && draft.dependsOnValue != null;
    // A default that no longer matches any surviving option (removed/
    // retyped since it was picked) is dropped rather than saved stale.
    // Single choice defaults to a stored value; Checkbox-with-options to a label.
    const defaultCandidates = usesStoredValues(draft.type) ? cleanedOptionValues : cleanedOptions;
    const validDefaultOption =
      draft.defaultOption && defaultCandidates.includes(draft.defaultOption) ? draft.defaultOption : null;
    // Number fields only — both sides independent, either can be left blank.
    // A non-numeric or empty string parses to NaN, which becomes `null`
    // (unbounded on that side) rather than silently saving garbage.
    const parsedMinValue = draft.minValue.trim() === '' ? null : Number(draft.minValue);
    const parsedMaxValue = draft.maxValue.trim() === '' ? null : Number(draft.maxValue);
    const minValue = parsedMinValue !== null && !Number.isNaN(parsedMinValue) ? parsedMinValue : null;
    const maxValue = parsedMaxValue !== null && !Number.isNaN(parsedMaxValue) ? parsedMaxValue : null;
    // Text input / Long text fields — same blank-or-garbage-becomes-null
    // handling. minLength only applies to Text input; maxLength applies to
    // both.
    const parsedMinLength = draft.minLength.trim() === '' ? null : Number(draft.minLength);
    const minLength =
      parsedMinLength !== null && Number.isInteger(parsedMinLength) && parsedMinLength > 0
        ? parsedMinLength
        : null;
    const parsedMaxLength = draft.maxLength.trim() === '' ? null : Number(draft.maxLength);
    const maxLength =
      parsedMaxLength !== null && Number.isInteger(parsedMaxLength) && parsedMaxLength > 0
        ? parsedMaxLength
        : null;
    // Image upload only — a whole number of MB within the backend's 1–25.
    const parsedMaxFileSizeMb = draft.maxFileSizeMb.trim() === '' ? null : Number(draft.maxFileSizeMb);
    const maxFileSizeMb =
      draft.type === 'image' &&
      parsedMaxFileSizeMb !== null &&
      Number.isInteger(parsedMaxFileSizeMb) &&
      parsedMaxFileSizeMb >= 1 &&
      parsedMaxFileSizeMb <= 25
        ? parsedMaxFileSizeMb
        : null;
    const countryCode = draft.type === 'phone' ? draft.countryCode : null;

    if (isAddingNew) {
      try {
        const pendingReqs =
          pendingReqIds !== undefined
            ? pendingReqIds
                .map((id) => dataRequirements.find((r) => r.dataRequirementId === id))
                .filter((r): r is DataRequirement => r != null)
            : [];
        const updated = await addField({
          formId: form.id,
          type: draft.type,
          ...(draft.label && { label: draft.label }),
          ...(draft.placeholder && { placeholder: draft.placeholder }),
          ...(draft.helpText && { helpText: draft.helpText }),
          required: draft.required,
          pageBreak: draft.pageBreak,
          ...(draft.textAlign !== undefined && { textAlign: draft.textAlign }),
          ...(draft.fontSize !== undefined && { fontSize: draft.fontSize }),
          ...(draft.fontFamily !== undefined && { fontFamily: draft.fontFamily }),
          fontBold: draft.fontBold,
          fontItalic: draft.fontItalic,
          fontUnderline: draft.fontUnderline,
          ...(validDefaultOption && { defaultOption: validDefaultOption }),
          ...(cleanedOptions.length > 0 && { options: cleanedOptions, optionColSpans: cleanedOptionColSpans }),
          ...(hasCondition && {
            dependsOnFieldId: draft.dependsOnFieldId as string,
            dependsOnValue: draft.dependsOnValue as string,
          }),
          ...(pendingReqs.length > 0 && {
            dataRequirementIds: pendingReqs.map((r) => r.dataRequirementId),
            requirementCodes: pendingReqs.map((r) => r.code),
          }),
          ...(minValue !== null && { minValue }),
          ...(maxValue !== null && { maxValue }),
          ...(minLength !== null && { minLength }),
          ...(maxLength !== null && { maxLength }),
          ...(countryCode !== null && { countryCode }),
          ...(draft.type === 'image' && cleanedOptions.length > 0 && { optionImageUrls: cleanedOptionImageUrls }),
          ...(cleanedOptionValues.length > 0 && { optionValues: cleanedOptionValues }),
          ...(maxFileSizeMb !== null && { maxFileSizeMb }),
        }).unwrap();
        setIsAddingNew(false);
        const newField = updated.fields[updated.fields.length - 1];
        setSelectedFieldId(newField?.id ?? null);
        onFormUpdated?.(updated);
        dispatch(toastPushed({ variant: 'success', message: 'Field created.' }));
      } catch {
        dispatch(toastPushed({ variant: 'destructive', message: 'Could not create field.' }));
      }
    } else {
      await handleUpdateField({
        type: draft.type,
        label: draft.label,
        placeholder: draft.placeholder,
        helpText: draft.helpText,
        required: draft.required,
        options: cleanedOptions,
        optionColSpans: cleanedOptionColSpans,
        dependsOnFieldId: hasCondition ? draft.dependsOnFieldId : null,
        dependsOnValue: hasCondition ? draft.dependsOnValue : null,
        pageBreak: draft.pageBreak,
        textAlign: draft.textAlign ?? null,
        fontSize: draft.fontSize ?? null,
        fontFamily: draft.fontFamily ?? null,
        fontBold: draft.fontBold,
        fontItalic: draft.fontItalic,
        fontUnderline: draft.fontUnderline,
        defaultOption: validDefaultOption,
        minValue,
        maxValue,
        minLength,
        maxLength,
        countryCode,
        optionImageUrls: draft.type === 'image' ? cleanedOptionImageUrls : [],
        optionValues: cleanedOptionValues,
        maxFileSizeMb,
      });
    }
  };

  // Image upload documents: reorder / example images. The three parallel
  // arrays always move together.
  const moveDocument = (idx: number, delta: -1 | 1) =>
    setDraft((d) => {
      const target = idx + delta;
      if (target < 0 || target >= d.options.length) return d;
      const swap = <T,>(list: T[], fill: T): T[] => {
        const next = d.options.map((_, i) => list[i] ?? fill);
        [next[idx], next[target]] = [next[target]!, next[idx]!];
        return next;
      };
      return {
        ...d,
        options: swap(d.options, ''),
        optionColSpans: swap(d.optionColSpans, 12),
        optionImageUrls: swap(d.optionImageUrls, ''),
      };
    });
  // Dropdown options: the stored value follows its label as a slug until
  // it's edited by hand (fbe.AC8).
  const setDropdownLabel = (idx: number, label: string) =>
    setDraft((d) => {
      const previous = d.options[idx] ?? '';
      const value = d.optionValues[idx] ?? '';
      const follows = value === '' || value === optionValueSlug(previous);
      return {
        ...d,
        options: d.options.map((o, i) => (i === idx ? label : o)),
        optionValues: d.options.map((_, i) =>
          i === idx ? (follows ? optionValueSlug(label) : value) : (d.optionValues[i] ?? ''),
        ),
      };
    });
  const moveDropdownOption = (idx: number, delta: -1 | 1) =>
    setDraft((d) => {
      const target = idx + delta;
      if (target < 0 || target >= d.options.length) return d;
      const swap = <T,>(list: T[], fill: T): T[] => {
        const next = d.options.map((_, i) => list[i] ?? fill);
        [next[idx], next[target]] = [next[target]!, next[idx]!];
        return next;
      };
      return {
        ...d,
        options: swap(d.options, ''),
        optionValues: swap(d.optionValues, ''),
        optionColSpans: swap(d.optionColSpans, 12),
      };
    });
  const setDocumentExample = (idx: number, url: string) =>
    setDraft((d) => ({
      ...d,
      optionImageUrls: d.options.map((_, i) => (i === idx ? url : (d.optionImageUrls[i] ?? ''))),
    }));
  const pickExampleImage = (idx: number) => {
    exampleTargetRef.current = idx;
    exampleInputRef.current?.click();
  };
  const handleExampleFile = async (file: File | undefined) => {
    const idx = exampleTargetRef.current;
    if (!file || idx === null) return;
    const problem = checkImageFile(file, 5);
    if (problem) {
      dispatch(toastPushed({ variant: 'destructive', message: problem }));
      return;
    }
    setUploadingExampleIdx(idx);
    try {
      const { url } = await uploadExampleImage(file).unwrap();
      setDocumentExample(idx, url);
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not upload the example image.' }));
    } finally {
      setUploadingExampleIdx(null);
    }
  };

  /** Resolves true when the field was saved. */
  const handleUpdateField = async (patch: Partial<Omit<FormField, 'id'>>): Promise<boolean> => {
    if (!selectedField) return false;
    try {
      const updated = await updateField({
        formId: form.id,
        fieldId: selectedField.id,
        patch,
      }).unwrap();
      onFormUpdated?.(updated);
      return true;
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not update field.',
        }),
      );
      return false;
    }
  };

  // Add/remove one tag from the selected field's full requirement set —
  // the backend always replaces the whole array, so both build the new full
  // list rather than sending a single diff.
  const applyRequirementIds = (newIds: number[]) => {
    setPendingReqIds(newIds);
    if (!isAddingNew) {
      const codes = newIds.map(
        (id) => dataRequirements.find((r) => r.dataRequirementId === id)?.code ?? '',
      );
      void handleUpdateField({ dataRequirementIds: newIds, requirementCodes: codes });
    }
  };
  const addRequirement = (req: DataRequirement) => applyRequirementIds([...selectedReqIds, req.dataRequirementId]);
  const removeRequirement = (id: number) =>
    applyRequirementIds(selectedReqIds.filter((x) => x !== id));

  const handleDeleteField = async () => {
    if (!selectedField) return;
    try {
      const updated = await deleteField({
        formId: form.id,
        fieldId: selectedField.id,
      }).unwrap();
      onFormUpdated?.(updated);
      dispatch(
        toastPushed({ variant: 'success', message: 'Field removed.' }),
      );
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not remove field.',
        }),
      );
    }
  };

  // Drag-drop: reorders only (position, not width) — one drop is one discrete
  // action, so this fires immediately with no debounce.
  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = form.fields.findIndex((f) => f.id === active.id);
    const newIndex = form.fields.findIndex((f) => f.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(form.fields, oldIndex, newIndex);
    const positions = reordered.map((f, index) => ({
      fieldId: f.id,
      fieldOrder: index,
      colSpan: f.colSpan,
    }));

    try {
      const updated = await reorderFields({ formId: form.id, positions }).unwrap();
      onFormUpdated?.(updated);
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not reorder fields.' }));
    }
  };

  // Width toggle: a single-field PATCH (not the bulk reorder endpoint) — used
  // from both the canvas card and the properties panel for any field, not
  // just the currently-selected one, so it doesn't reuse handleUpdateField.
  const handleFieldWidthChange = async (field: FormField, colSpan: number) => {
    if (colSpan === field.colSpan) return;
    try {
      const updated = await updateField({ formId: form.id, fieldId: field.id, patch: { colSpan } }).unwrap();
      onFormUpdated?.(updated);
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not update field width.' }));
    }
  };

  const handlePublish = async () => {
    try {
      await setStatus({
        formId: form.id,
        status: 'published',
      }).unwrap();
      // No local success toast — form.published is now a real-time
      // notification event; the global toast from useNotificationSocket
      // already confirms this without a second one stacking on top.
    } catch {
      dispatch(
        toastPushed({ variant: 'destructive', message: 'Could not publish.' }),
      );
    }
  };

  return (
    <div className="rounded-md border xl:flex xl:h-full xl:min-h-[440px] xl:flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold">{form.name}</h3>
            <Badge variant={FORM_TEMPLATE_STATUS[form.status].variant}>
              {FORM_TEMPLATE_STATUS[form.status].label} · {form.version}
            </Badge>
            {/* Separate from the field canvas below — this edits the
                form's own name/product, not what's inside it. */}
            <Can permission="forms:edit">
              <TooltipProvider delayDuration={300}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label="Edit form name and product"
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                      onClick={() => setSettingsOpen(true)}
                    >
                      <SquarePen className="h-3.5 w-3.5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Edit name / product</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </Can>
          </div>
          <p className="text-xs text-muted-foreground">
            {form.productName} · updated {formatDateTime(form.updatedAt, { short: true })}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPreviewOpen(true)}
          >
            Preview
          </Button>
          <Can permission="forms:edit">
            <Button variant="outline" size="sm" onClick={() => setAppearanceOpen(true)}>
              Appearance
            </Button>
          </Can>
          <Can permission="forms:edit">
            {form.fields.length === 0 ? (
              // Disabled buttons swallow pointer events, so the tooltip
              // hangs off a wrapper span instead.
              <TooltipProvider delayDuration={200}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={0} className="inline-flex">
                      <Button size="sm" disabled className="pointer-events-none">
                        Publish new version
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>Add at least one field before publishing.</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ) : (
              <Button size="sm" onClick={handlePublish} disabled={isPublishing}>
                {isPublishing ? 'Publishing…' : 'Publish new version'}
              </Button>
            )}
          </Can>
        </div>
      </div>

      {preFilled && (
        <div className="mx-4 mt-4 flex items-start gap-3 rounded-md border border-primary/20 bg-primary/5 p-3 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span className="flex-1 text-foreground">
            We pre-filled this form with fields from the product's registered features and data requirements. Review and adjust as needed.
          </span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={onDismissBanner}
            className="shrink-0 rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 2026-09-22 — a long field list previously grew this whole grid to
          full content height, pushing the page far past one screen. From xl
          the editor fills the page's scroll area (FormBuilderPage sizes the
          section to it) and each column scrolls its own content internally.
          A fixed `calc(var(--vh)*100-…)` guess left the editor taller than that area,
          cutting off the bottom of every column. The three columns stay aligned and
          the field list becomes a scrollable panel instead of an
          ever-growing page.
          Responsive: phones stack all three; tablets/small laptops (md–xl)
          put the palette in a strip on top and the canvas beside the
          properties; only from xl is there room for three columns.
          `minmax(0,…)` lets the canvas column shrink instead of overflowing.
          Field properties takes ¾ of the canvas width (never under 320px),
          the same split as the FormCraft builder, so its controls get room. */}
      <div className="grid grid-cols-1 gap-0 md:grid-cols-[minmax(0,1fr)_minmax(320px,0.75fr)] xl:min-h-0 xl:flex-1 xl:grid-cols-[250px_minmax(0,1fr)_minmax(320px,0.75fr)] xl:grid-rows-[minmax(0,1fr)]">
        <aside className="flex min-w-0 flex-col border-b bg-muted/40 p-4 md:col-span-2 xl:col-span-1 xl:border-b-0 xl:border-r xl:overflow-hidden">
          <div className="mb-3 shrink-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Build your form
            </p>
            <h3 className="mt-1 text-lg font-bold text-foreground">Add fields</h3>
            <p className="text-xs text-muted-foreground">Click a field to add it to your canvas.</p>
          </div>
          <div className="max-h-64 min-h-0 overflow-y-auto md:max-h-52 xl:max-h-none xl:flex-1">
            <FieldTypePalette
              activeType={(isAddingNew || !!selectedField) ? draft.type : null}
              onSelect={handleTypeSelect}
            />
          </div>
        </aside>

        <div className="flex min-w-0 flex-col border-b bg-background p-4 md:h-[min(72vh,680px)] md:min-h-[420px] md:border-b-0 md:border-r md:overflow-hidden xl:h-auto xl:min-h-0">
          <div className="-mx-4 -mt-4 mb-3 flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3">
            <span className="text-xs font-semibold text-muted-foreground">
              Form canvas — click a field to edit
            </span>
            <div className="flex shrink-0 items-center gap-2">
              {pageCount > 1 && (
                <Badge variant="outline" className="shrink-0 text-[10px] font-normal">
                  {pageCount} pages
                </Badge>
              )}
              <Can permission="forms:add">
                <button
                  type="button"
                  aria-label="Add field"
                  onClick={() => startAddingField('text')}
                  className="flex h-7 w-7 items-center justify-center rounded-md border text-muted-foreground hover:border-primary hover:text-primary transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                </button>
              </Can>
            </div>
          </div>

          <div className="max-h-[calc(var(--vh)*60)] min-h-0 overflow-y-auto pr-1 md:max-h-none md:flex-1">
          {form.fields.length === 0 && !isAddingNew ? (
            <div className="flex flex-col items-center rounded-md border border-dashed p-8 text-center">
              <p className="text-sm text-muted-foreground">No fields yet — start building your form.</p>
              <Can permission="forms:add">
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => startAddingField('text')}
                >
                  <Plus className="h-4 w-4" aria-hidden />
                  Add Field
                </Button>
              </Can>
            </div>
          ) : (
            <div className="space-y-3">
              <DndContext
                sensors={dndSensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={form.fields.map((f) => f.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-3">
                    {canvasRows.map((row, rowIdx) => (
                      <div key={row.map((f) => f.id).join('-') || rowIdx} className="grid grid-cols-12 gap-3">
                        {row.map((field) => (
                          <SortableFieldCard
                            key={field.id}
                            field={field}
                            active={field.id === selectedFieldId && !isAddingNew}
                            // The card for the field currently being edited
                            // shows its pending (unsaved) type the instant a
                            // different palette entry is clicked, not just
                            // the real saved `field.type` — otherwise this
                            // card and the Field Properties panel beside it
                            // visibly disagree about the field's type for as
                            // long as the edit is in progress (see
                            // handleTypeSelect's own comment for the bug
                            // this caused: a type change that looked
                            // unsaved/reversible was actually already
                            // committed the moment "Update Field" was
                            // clicked).
                            pendingType={
                              field.id === selectedFieldId && field.id === draftFieldId && !isAddingNew
                                ? draft.type
                                : undefined
                            }
                            conditionLabel={
                              field.dependsOnFieldId
                                ? form.fields.find((f) => f.id === field.dependsOnFieldId)?.label
                                : undefined
                            }
                            conditionValueLabel={(() => {
                              const trigger = form.fields.find((f) => f.id === field.dependsOnFieldId);
                              return trigger && field.dependsOnValue
                                ? optionLabelFor(trigger, field.dependsOnValue)
                                : undefined;
                            })()}
                            startsPage={pageStartMap.get(field.id)}
                            onSelect={() => { setIsAddingNew(false); setSelectedFieldId(field.id); }}
                            onWidthChange={(colSpan) => handleFieldWidthChange(field, colSpan)}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
              {isAddingNew && (
                <div className="rounded-md border-2 border-dashed border-primary/50 bg-primary/5 px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {FIELD_TYPES.find((ft) => ft.type === draft.type)?.label ?? draft.type}
                  </div>
                  <div className="text-sm italic text-muted-foreground">
                    {(draft.type === 'paragraph' ? richTextToPlain(draft.label) : draft.label) ||
                      'New field — fill in properties and save'}
                  </div>
                </div>
              )}
            </div>
          )}
          </div>

        </div>

        <aside className="flex min-w-0 flex-col bg-muted/30 p-4 md:h-[min(72vh,680px)] md:min-h-[420px] md:overflow-hidden xl:h-auto xl:min-h-0">
          <div className="mb-2 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Field properties
          </div>
          <div className="min-h-0 md:flex-1 md:overflow-y-auto">
          {(selectedField || isAddingNew) ? (
            <div className="space-y-3">
              <FieldTypeCard type={draft.type} />
              {visibleControls.label && (
                <div className="space-y-1.5">
                  <Label htmlFor="fld-label">Label</Label>
                  <Input
                    id="fld-label"
                    value={draft.label}
                    onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
                  />
                </div>
              )}
              {visibleControls.textStyle && (
                <div className="space-y-3 rounded-md border border-dashed p-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Position</Label>
                      <div className="flex gap-1">
                        {(
                          [
                            { value: 'left' as const, Icon: AlignLeft, label: 'Align left' },
                            { value: 'center' as const, Icon: AlignCenter, label: 'Align center' },
                            { value: 'right' as const, Icon: AlignRight, label: 'Align right' },
                          ]
                        ).map(({ value, Icon, label }) => {
                          const active = (draft.textAlign ?? 'left') === value;
                          return (
                            <button
                              key={value}
                              type="button"
                              aria-label={label}
                              aria-pressed={active}
                              onClick={() => setDraft((d) => ({ ...d, textAlign: value }))}
                              className={cn(
                                'flex h-7 w-7 items-center justify-center rounded-md border transition-colors',
                                active
                                  ? 'border-primary bg-primary/10 text-primary'
                                  : 'text-muted-foreground hover:border-primary/40',
                              )}
                            >
                              <Icon className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Style</Label>
                      <div className="flex gap-1">
                        {(
                          [
                            { key: 'fontBold' as const, Icon: Bold, label: 'Bold' },
                            { key: 'fontItalic' as const, Icon: Italic, label: 'Italic' },
                            { key: 'fontUnderline' as const, Icon: Underline, label: 'Underline' },
                          ]
                        ).map(({ key, Icon, label }) => {
                          const active = draft[key];
                          return (
                            <button
                              key={key}
                              type="button"
                              aria-label={label}
                              aria-pressed={active}
                              onClick={() => setDraft((d) => ({ ...d, [key]: !d[key] }))}
                              className={cn(
                                'flex h-7 w-7 items-center justify-center rounded-md border transition-colors',
                                active
                                  ? 'border-primary bg-primary/10 text-primary'
                                  : 'text-muted-foreground hover:border-primary/40',
                              )}
                            >
                              <Icon className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="fld-font-size" className="text-xs">Size</Label>
                      <Select
                        value={draft.fontSize ?? '__default__'}
                        onValueChange={(v) =>
                          setDraft((d) => ({
                            ...d,
                            fontSize: v === '__default__' ? undefined : (v as FormField['fontSize']),
                          }))
                        }
                      >
                        <SelectTrigger id="fld-font-size" className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__default__">Default</SelectItem>
                          <SelectItem value="sm">Small</SelectItem>
                          <SelectItem value="md">Medium</SelectItem>
                          <SelectItem value="lg">Large</SelectItem>
                          <SelectItem value="xl">Extra large</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fld-font-family" className="text-xs">Font</Label>
                      <Select
                        value={draft.fontFamily ?? '__default__'}
                        onValueChange={(v) =>
                          setDraft((d) => ({
                            ...d,
                            fontFamily: v === '__default__' ? undefined : (v as FormField['fontFamily']),
                          }))
                        }
                      >
                        <SelectTrigger id="fld-font-family" className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__default__">Default</SelectItem>
                          <SelectItem value="sans">Sans-serif</SelectItem>
                          <SelectItem value="serif">Serif</SelectItem>
                          <SelectItem value="mono">Monospace</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              )}
              {visibleControls.pageBreak && (
                <PageBreakControl
                  checked={draft.pageBreak}
                  canStartPage={canStartPage(form.fields, isAddingNew ? '' : (selectedFieldId ?? ''))}
                  onChange={(next) => setDraft((d) => ({ ...d, pageBreak: next }))}
                />
              )}
              {visibleControls.text && (
                <div className="space-y-1.5">
                  <Label>Text</Label>
                  <button
                    type="button"
                    onClick={() => setParagraphEditorOpen(true)}
                    className="block max-h-48 w-full overflow-hidden rounded-md border bg-background p-2 text-left hover:border-primary/50"
                    aria-label="Edit paragraph content"
                  >
                    {draft.label ? (
                      <RichTextContent value={draft.label} className="text-xs" />
                    ) : (
                      <span className="text-xs italic text-muted-foreground">No content yet</span>
                    )}
                  </button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => setParagraphEditorOpen(true)}
                  >
                    <SquarePen className="h-3.5 w-3.5" />
                    Edit content / upload HTML
                  </Button>
                  <ParagraphContentDialog
                    open={paragraphEditorOpen}
                    onOpenChange={setParagraphEditorOpen}
                    value={draft.label}
                    onApply={(html) => {
                      setDraft((d) => ({ ...d, label: html }));
                      setParagraphEditorOpen(false);
                      // An existing paragraph is saved straight away — Preview
                      // and the client form read the saved field, so leaving
                      // it as an unsaved draft looked like the formatting was
                      // lost. A brand-new field is still created via Save.
                      if (!isAddingNew && selectedField) {
                        void handleUpdateField({ label: html }).then((saved) => {
                          if (saved) dispatch(toastPushed({ variant: 'success', message: 'Paragraph saved.' }));
                        });
                      }
                    }}
                  />
                </div>
              )}
              {visibleControls.placeholder && (
                <div className="space-y-1.5">
                  <Label htmlFor="fld-placeholder">Placeholder</Label>
                  <Input
                    id="fld-placeholder"
                    value={draft.placeholder}
                    onChange={(e) => setDraft((d) => ({ ...d, placeholder: e.target.value }))}
                  />
                  {draft.type === 'dropdown' && (
                    <p className="text-[11px] text-muted-foreground">Shown as the empty first choice.</p>
                  )}
                </div>
              )}
              {visibleControls.helpText && (
                <div className="space-y-1.5">
                  <Label htmlFor="fld-help">Help text</Label>
                  <Textarea
                    id="fld-help"
                    rows={2}
                    value={draft.helpText}
                    onChange={(e) => setDraft((d) => ({ ...d, helpText: e.target.value }))}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Extra guidance respondents open with the ⓘ button next to the label.
                  </p>
                </div>
              )}
              {visibleControls.required && (
                <div className="flex items-center justify-between">
                  <div>
                    <Label htmlFor="fld-required">Required</Label>
                    <p className="text-[11px] text-muted-foreground">
                      {draft.type === 'image'
                        ? 'Respondents must upload an image for every document (at least one image when no documents are listed).'
                        : 'Respondents must answer this field.'}
                    </p>
                  </div>
                  <Switch
                    id="fld-required"
                    checked={draft.required}
                    onCheckedChange={(next) => setDraft((d) => ({ ...d, required: next }))}
                  />
                </div>
              )}

              {visibleControls.numberRange && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="fld-min-value">Min value</Label>
                    <Input
                      id="fld-min-value"
                      type="number"
                      placeholder="0"
                      value={draft.minValue}
                      onChange={(e) => setDraft((d) => ({ ...d, minValue: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="fld-max-value">Max value</Label>
                    <Input
                      id="fld-max-value"
                      type="number"
                      placeholder="0"
                      value={draft.maxValue}
                      onChange={(e) => setDraft((d) => ({ ...d, maxValue: e.target.value }))}
                    />
                  </div>
                </div>
              )}

              {visibleControls.textLength && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="fld-min-length">Min characters</Label>
                    <Input
                      id="fld-min-length"
                      type="number"
                      min={1}
                      placeholder="0"
                      value={draft.minLength}
                      onChange={(e) => setDraft((d) => ({ ...d, minLength: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="fld-max-length">Max characters</Label>
                    <Input
                      id="fld-max-length"
                      type="number"
                      min={1}
                      placeholder="0"
                      value={draft.maxLength}
                      onChange={(e) => setDraft((d) => ({ ...d, maxLength: e.target.value }))}
                    />
                  </div>
                </div>
              )}

              {visibleControls.phone && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="fld-country-code">Country code</Label>
                    <CountryCodePicker
                      id="fld-country-code"
                      value={draft.countryCode}
                      onChange={(code) => setDraft((d) => ({ ...d, countryCode: code }))}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Shown in front of the number and saved with every answer.
                    </p>
                  </div>
                  {/* Digit bounds reuse minLength/maxLength (see FormField.countryCode). */}
                  <fieldset className="space-y-2 rounded-md border p-2.5">
                    <legend className="px-1 text-xs font-semibold">Validation</legend>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="fld-min-digits">Min digits</Label>
                        <Input
                          id="fld-min-digits"
                          type="number"
                          min={1}
                          value={draft.minLength}
                          onChange={(e) => setDraft((d) => ({ ...d, minLength: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="fld-max-digits">Max digits</Label>
                        <Input
                          id="fld-max-digits"
                          type="number"
                          min={1}
                          value={draft.maxLength}
                          onChange={(e) => setDraft((d) => ({ ...d, maxLength: e.target.value }))}
                        />
                      </div>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Only digits are counted (spaces, dashes and + are ignored). Use the same number in both
                      for an exact length, e.g. 10. Leave both empty to allow 7–15 digits.
                    </p>
                  </fieldset>
                </div>
              )}

              {visibleControls.imageDocuments && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label>Document names</Label>
                    <input
                      ref={exampleInputRef}
                      type="file"
                      accept={IMAGE_ACCEPT}
                      className="sr-only"
                      tabIndex={-1}
                      aria-hidden
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        void handleExampleFile(file);
                      }}
                    />
                    {draft.options.map((doc, idx) => {
                      const exampleUrl = draft.optionImageUrls[idx] ?? '';
                      const iconButton =
                        'flex h-8 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground disabled:opacity-30';
                      return (
                        <div key={idx} className="flex items-center gap-1">
                          <Input
                            value={doc}
                            aria-label={`Document ${idx + 1} name`}
                            placeholder={`Document ${idx + 1}, e.g. PAN card`}
                            className="h-8 min-w-0 flex-1 text-xs"
                            onChange={(e) =>
                              setDraft((d) => ({
                                ...d,
                                options: d.options.map((o, i) => (i === idx ? e.target.value : o)),
                              }))
                            }
                          />
                          <button
                            type="button"
                            title={exampleUrl ? 'Change the example image' : 'Add an example image'}
                            aria-label={
                              exampleUrl
                                ? `Change the example image for document ${idx + 1}`
                                : `Add an example image for document ${idx + 1}`
                            }
                            onClick={() => pickExampleImage(idx)}
                            disabled={uploadingExampleIdx !== null}
                            className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-dashed text-muted-foreground hover:border-primary hover:text-primary"
                          >
                            {uploadingExampleIdx === idx ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                            ) : exampleUrl ? (
                              <img src={formExampleImageSrc(exampleUrl)} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <ImagePlus className="h-3.5 w-3.5" aria-hidden />
                            )}
                          </button>
                          {exampleUrl && (
                            <button
                              type="button"
                              aria-label={`Remove the example image for document ${idx + 1}`}
                              title="Remove the example image"
                              onClick={() => setDocumentExample(idx, '')}
                              className={iconButton}
                            >
                              <ImageOff className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Move document ${idx + 1} up`}
                            disabled={idx === 0}
                            onClick={() => moveDocument(idx, -1)}
                            className={iconButton}
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move document ${idx + 1} down`}
                            disabled={idx === draft.options.length - 1}
                            onClick={() => moveDocument(idx, 1)}
                            className={iconButton}
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove document ${idx + 1}`}
                            onClick={() =>
                              setDraft((d) => ({
                                ...d,
                                options: d.options.filter((_, i) => i !== idx),
                                optionColSpans: d.optionColSpans.filter((_, i) => i !== idx),
                                optionImageUrls: d.optionImageUrls.filter((_, i) => i !== idx),
                              }))
                            }
                            className={cn(iconButton, 'hover:text-destructive')}
                          >
                            <X className="h-3.5 w-3.5" aria-hidden />
                          </button>
                        </div>
                      );
                    })}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          options: [...d.options, ''],
                          optionColSpans: [...d.optionColSpans, 12],
                          optionImageUrls: [...d.options.map((_, i) => d.optionImageUrls[i] ?? ''), ''],
                        }))
                      }
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden />
                      Add document
                    </Button>
                    <p className="text-[11px] text-muted-foreground">
                      Respondents upload one image for each document. Without names, they add their own images
                      and name each one. Add an example image to a document to show respondents what to upload
                      (they open it with the &ldquo;i&rdquo; button).
                    </p>
                  </div>
                  <fieldset className="space-y-2 rounded-md border p-2.5">
                    <legend className="px-1 text-xs font-semibold">Image rules</legend>
                    <p className="text-[11px] text-muted-foreground">Accepts JPG, JPEG and PNG images only.</p>
                    <div className="space-y-1.5">
                      <Label htmlFor="fld-max-file-size">Maximum size per image (MB)</Label>
                      <Input
                        id="fld-max-file-size"
                        type="number"
                        min={1}
                        max={25}
                        placeholder="5"
                        value={draft.maxFileSizeMb}
                        onChange={(e) => setDraft((d) => ({ ...d, maxFileSizeMb: e.target.value }))}
                      />
                      <p className="text-[11px] text-muted-foreground">1 to 25 MB.</p>
                    </div>
                  </fieldset>
                </div>
              )}

              {visibleControls.options && usesStoredValues(draft.type) && (
                <div className="space-y-1.5">
                  <Label>Options</Label>
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-x-1.5 gap-y-1.5">
                    <span className="text-[11px] text-muted-foreground">Label</span>
                    <span className="text-[11px] text-muted-foreground">Stored value</span>
                    <span />
                    {draft.options.map((opt, idx) => (
                      <Fragment key={idx}>
                        <Input
                          value={opt}
                          aria-label={`Option ${idx + 1} label`}
                          placeholder={`Option ${idx + 1}`}
                          className="h-8 text-xs"
                          onChange={(e) => setDropdownLabel(idx, e.target.value)}
                        />
                        <Input
                          value={draft.optionValues[idx] ?? ''}
                          aria-label={`Option ${idx + 1} stored value`}
                          placeholder={optionValueSlug(opt) || 'value'}
                          className="h-8 text-xs"
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              optionValues: d.options.map((_, i) =>
                                i === idx ? e.target.value : (d.optionValues[i] ?? ''),
                              ),
                            }))
                          }
                        />
                        <div className="flex items-center">
                          <button
                            type="button"
                            aria-label={`Move option ${idx + 1} up`}
                            disabled={idx === 0}
                            onClick={() => moveDropdownOption(idx, -1)}
                            className="flex h-8 w-6 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move option ${idx + 1} down`}
                            disabled={idx === draft.options.length - 1}
                            onClick={() => moveDropdownOption(idx, 1)}
                            className="flex h-8 w-6 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove option ${idx + 1}`}
                            onClick={() =>
                              setDraft((d) => ({
                                ...d,
                                options: d.options.filter((_, i) => i !== idx),
                                optionValues: d.optionValues.filter((_, i) => i !== idx),
                                optionColSpans: d.optionColSpans.filter((_, i) => i !== idx),
                              }))
                            }
                            className="flex h-8 w-6 items-center justify-center text-muted-foreground hover:text-destructive"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden />
                          </button>
                        </div>
                        {/* Radio buttons / tickboxes lay their options out
                            in a grid, so each keeps its own width. */}
                        {(draft.type === 'radio' || draft.type === 'multicheckbox') && (
                          <div className="col-span-3 -mt-1 flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground">
                            Width
                            <FieldWidthSelect
                              value={draft.optionColSpans[idx] ?? 12}
                              onChange={(colSpan) =>
                                setDraft((d) => ({
                                  ...d,
                                  optionColSpans: d.options.map((_, i) =>
                                    i === idx ? colSpan : (d.optionColSpans[i] ?? 12),
                                  ),
                                }))
                              }
                            />
                          </div>
                        )}
                      </Fragment>
                    ))}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        options: [...d.options, ''],
                        optionValues: [...d.options.map((_, i) => d.optionValues[i] ?? ''), ''],
                        optionColSpans: [...d.optionColSpans, 12],
                      }))
                    }
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden />
                    Add option
                  </Button>
                  <p className="text-[11px] text-muted-foreground">
                    The stored value is saved with each response and used in exports. Changing it later does
                    not update existing responses.
                  </p>
                </div>
              )}

              {visibleControls.options && !usesStoredValues(draft.type) && (
                <div className="space-y-1.5">
                  <Label>
                    Options
                    {draft.type === 'checkbox' && (
                      <span className="ml-1 font-normal text-muted-foreground">
                        (leave empty for a plain yes/no toggle)
                      </span>
                    )}
                  </Label>
                  {/* Per-option width only matters for the two types that
                      actually lay options out as a visible list (radio
                      buttons / tickboxes) — Dropdown and Multi-select show
                      their options inside a closed picklist, where a width
                      per option would have nothing to apply to. */}
                  <div className="space-y-1.5">
                    {draft.options.map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <Input
                          value={opt}
                          placeholder={`Option ${idx + 1}`}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              options: d.options.map((o, i) => (i === idx ? e.target.value : o)),
                            }))
                          }
                        />
                        {(draft.type === 'checkbox' || draft.type === 'multicheckbox') && (
                          <FieldWidthSelect
                            value={draft.optionColSpans[idx] ?? 12}
                            onChange={(colSpan) =>
                              setDraft((d) => {
                                const next = [...d.optionColSpans];
                                next[idx] = colSpan;
                                return { ...d, optionColSpans: next };
                              })
                            }
                          />
                        )}
                        <button
                          type="button"
                          aria-label="Remove option"
                          onClick={() =>
                            setDraft((d) => ({
                              ...d,
                              options: d.options.filter((_, i) => i !== idx),
                              optionColSpans: d.optionColSpans.filter((_, i) => i !== idx),
                            }))
                          }
                          className="shrink-0 text-muted-foreground hover:text-destructive"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          options: [...d.options, ''],
                          optionColSpans: [...d.optionColSpans, 12],
                        }))
                      }
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden />
                      Add option
                    </Button>
                  </div>
                </div>
              )}

              {visibleControls.selectionBounds && (
                // Selection bounds reuse minLength/maxLength (fbe.AC9).
                <fieldset className="space-y-2 rounded-md border p-2.5">
                  <legend className="px-1 text-xs font-semibold">Validation</legend>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="fld-min-selections">Min selections</Label>
                      <Input
                        id="fld-min-selections"
                        type="number"
                        min={1}
                        value={draft.minLength}
                        onChange={(e) => setDraft((d) => ({ ...d, minLength: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="fld-max-selections">Max selections</Label>
                      <Input
                        id="fld-max-selections"
                        type="number"
                        min={1}
                        value={draft.maxLength}
                        onChange={(e) => setDraft((d) => ({ ...d, maxLength: e.target.value }))}
                      />
                    </div>
                  </div>
                </fieldset>
              )}

              {(draft.type === 'checkbox' || draft.type === 'radio') &&
                draft.options.some((o) => o.trim().length > 0) && (
                <div className="space-y-1.5">
                  <Label htmlFor="fld-default-option">Default selection</Label>
                  <Select
                    value={draft.defaultOption ?? '__none__'}
                    onValueChange={(v) =>
                      setDraft((d) => ({ ...d, defaultOption: v === '__none__' ? null : v }))
                    }
                  >
                    <SelectTrigger id="fld-default-option">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">None</SelectItem>
                      {draft.options
                        .map((label, i) => ({
                          label: label.trim(),
                          // Same value the option will be saved with.
                          value:
                            draft.type === 'radio'
                              ? (draft.optionValues[i] ?? '').trim() || optionValueSlug(label) || label.trim()
                              : label.trim(),
                        }))
                        .filter((o) => o.label.length > 0 && o.value.length > 0)
                        .map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    Pre-selected when the form first loads — the person filling it out can still change it.
                  </p>
                </div>
              )}

              {visibleControls.conditional && eligibleTriggers.length > 0 && (
                <div className="space-y-1.5">
                  <Label>Show this field only when…</Label>
                  <Select
                    value={draft.dependsOnFieldId ?? '__none__'}
                    onValueChange={(val) =>
                      setDraft((d) => ({
                        ...d,
                        dependsOnFieldId: val === '__none__' ? null : val,
                        dependsOnValue: null,
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Always shown" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Always shown</SelectItem>
                      {eligibleTriggers.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {draft.dependsOnFieldId && (
                    <Select
                      value={draft.dependsOnValue ?? undefined}
                      onValueChange={(val) => setDraft((d) => ({ ...d, dependsOnValue: val }))}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select the matching value" />
                      </SelectTrigger>
                      <SelectContent>
                        {fieldOptionEntries(
                          eligibleTriggers.find((t) => t.id === draft.dependsOnFieldId) ?? {},
                        ).map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              )}

              {selectedField && !isAddingNew && (
                <div className="flex items-center justify-between">
                  <Label htmlFor="fld-width">Width</Label>
                  <FieldWidthSelect
                    value={selectedField.colSpan}
                    onChange={(colSpan) => handleFieldWidthChange(selectedField, colSpan)}
                    className="h-8 w-24 text-xs"
                  />
                </div>
              )}

              {visibleControls.dataRequirement && dataRequirements.length > 0 && (
                <TooltipProvider>
                  <div className="space-y-1.5">
                    <Label>Requirement tags</Label>
                    {selectedReqs.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        {selectedReqs.map((req) => (
                          <div
                            key={req.id}
                            className="flex items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-2.5 py-2"
                          >
                            <span className="flex-1 truncate text-xs font-medium text-primary">
                              {req.name}
                            </span>
                            {req.description && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="shrink-0 cursor-help">
                                    <Info className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="max-w-52 text-xs">
                                  {req.description}
                                </TooltipContent>
                              </Tooltip>
                            )}
                            <button
                              type="button"
                              aria-label={`Remove ${req.name} tag`}
                              onClick={() => removeRequirement(req.dataRequirementId)}
                              className="shrink-0 text-muted-foreground hover:text-destructive"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    {availableRequirements.length > 0 && (
                      <>
                        <Select
                          value="__none__"
                          onOpenChange={(open) => {
                            if (!open) setReqSearch('');
                          }}
                          onValueChange={(val) => {
                            if (val === '__none__') return;
                            const req = dataRequirements.find(
                              (r) => r.dataRequirementId.toString() === val,
                            );
                            if (req) addRequirement(req);
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="+ Tag a requirement" />
                          </SelectTrigger>
                          <SelectContent>
                            <div className="sticky top-0 z-10 bg-popover p-1.5">
                              <Input
                                autoFocus
                                placeholder="Search options"
                                value={reqSearch}
                                onChange={(e) => setReqSearch(e.target.value)}
                                onKeyDown={(e) => e.stopPropagation()}
                                className="h-8 text-xs"
                              />
                            </div>
                            {filteredRequirements.length === 0 ? (
                              <div className="px-2 py-1.5 text-xs text-muted-foreground">
                                No matching requirements
                              </div>
                            ) : (
                              filteredRequirements.map((req) => (
                                <SelectItem key={req.id} value={req.dataRequirementId.toString()}>
                                  {req.name}
                                </SelectItem>
                              ))
                            )}
                          </SelectContent>
                        </Select>
                        {suggestions.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[10px] text-muted-foreground">Suggested:</span>
                            {suggestions.map((req) => (
                              <button
                                key={req.id}
                                type="button"
                                onClick={() => addRequirement(req)}
                                className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary hover:bg-primary/20"
                              >
                                {req.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </TooltipProvider>
              )}

              {/* Save creates a field when isAddingNew, otherwise updates one —
                  gated on forms:add vs forms:edit to match which action it
                  actually performs. */}
              <Can permission={isAddingNew ? 'forms:add' : 'forms:edit'}>
                <Button
                  size="sm"
                  className="w-full"
                  disabled={isAddingNew ? isCreating : (isUpdating || !hasUnsavedChanges)}
                  onClick={handleSaveField}
                >
                  {isAddingNew ? (
                    isCreating ? (
                      <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Saving…</>
                    ) : 'Save field'
                  ) : (
                    isUpdating ? (
                      <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Updating…</>
                    ) : 'Update Field'
                  )}
                </Button>
              </Can>

              {!isAddingNew && (
              <Can permission="forms:delete">
                <Button
                  variant="destructive"
                  size="sm"
                  className="w-full"
                  onClick={handleDeleteField}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                  Delete field
                </Button>
              </Can>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Select a field to edit its properties, or add a new field from the sidebar.
            </p>
          )}
          </div>
        </aside>
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        {/* Header / scrolling form card / footer — the card is how the form
            itself looks to a client (its Appearance settings apply to it).
            FormPreview is a real, fillable form (fbe.AC1) and remounts on
            every open, so each preview starts blank. */}
        <DialogContent className="flex max-h-[calc(var(--vh)*90)] flex-col gap-0 p-0 sm:max-w-3xl">
          <DialogHeader className="space-y-1 border-b px-6 pb-4 pt-5 text-left">
            <DialogTitle className="flex items-center gap-2 text-base">
              <Eye className="h-4 w-4 text-primary" aria-hidden />
              {form.name} — Preview
            </DialogTitle>
            <DialogDescription>
              This is how clients will see the form, with the same required-field checks. Nothing entered in
              the preview is saved.
            </DialogDescription>
          </DialogHeader>
          {previewOpen && <FormPreview form={form} onClose={() => setPreviewOpen(false)} />}
        </DialogContent>
      </Dialog>

      <FormAppearanceDialog form={form} open={appearanceOpen} onOpenChange={setAppearanceOpen} />
      <EditFormSettingsDialog form={form} open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}

export interface PropertiesPanelVisibility {
  /** Single-line "Label" input — the field's own name/title. */
  label: boolean;
  /** Multi-line "Text" textarea — paragraph's displayed content, replaces Label. */
  text: boolean;
  placeholder: boolean;
  helpText: boolean;
  required: boolean;
  /** Configurable value list — Dropdown, Multi-select, and Checkbox (a
   * Checkbox with options renders one tickable box per value instead of a
   * single boolean toggle). */
  options: boolean;
  /** "Show this field only when…" — any input-kind field may be a dependent;
   * only a Checkbox-with-options field may be the trigger it points at. */
  conditional: boolean;
  dataRequirement: boolean;
  /** "Start a new page here" toggle — Heading/Sub heading only (form-pagination
   * feature); these fields already mark a section, so they double as the
   * page-break markers a long form can be split on. */
  pageBreak: boolean;
  /** Position/Size/Font + Bold/Italic/Underline — Heading/Sub heading only. */
  textStyle: boolean;
  /** Min/Max value bounds — Number fields only. */
  numberRange: boolean;
  /** Character-length limits (min + max) — Text input and Long text fields. */
  textLength: boolean;
  /** Country code + Min/Max digits — Phone fields only. */
  phone: boolean;
  /** Document names (with example images) + Image rules — Image upload only. */
  imageDocuments: boolean;
  /** Min/Max selections — Multi-select and Multi Checkbox only. */
  selectionBounds: boolean;
}

const OPTION_FIELD_TYPES: ReadonlySet<FormFieldType> = new Set([
  'dropdown',
  'multiselect',
  'checkbox',
  'multicheckbox',
  'radio',
]);

/**
 * Which properties-panel controls show for a given field type (form-builder.AC2,
 * AC2_REV1). Input types show every control. Heading/Sub heading show only
 * Label. Paragraph shows only a multi-line Text field in place of Label.
 * Placeholder, Help text, Required, and Data Requirement are hidden for all
 * three display types. Options is additionally restricted to Dropdown/
 * Multi-select/Checkbox; conditional visibility is offered to every input
 * type (not just choice fields — any field may be a dependent) plus, as of
 * 2026-09-22, Sub heading specifically — a section heading that should only
 * appear alongside the fields it introduces (e.g. a "Billing contact"
 * sub heading shown only when billing differs from the recruiting contact).
 * Heading/Paragraph don't get this control.
 */
export function getVisibleFieldControls(type: FormFieldType): PropertiesPanelVisibility {
  if (getFieldKind(type) === 'input') {
    return {
      label: true,
      text: false,
      // Nothing to type into (signature, image) or every option already
      // on screen (Single choice, Multi Checkbox) — no placeholder.
      placeholder: !['signature', 'image', 'radio', 'multicheckbox'].includes(type),
      helpText: true,
      required: true,
      options: OPTION_FIELD_TYPES.has(type),
      conditional: true,
      dataRequirement: true,
      pageBreak: false,
      textStyle: false,
      numberRange: type === 'number',
      textLength: type === 'textarea' || type === 'text',
      phone: type === 'phone',
      imageDocuments: type === 'image',
      selectionBounds: type === 'multiselect' || type === 'multicheckbox',
    };
  }
  return {
    label: type !== 'paragraph',
    text: type === 'paragraph',
    placeholder: false,
    helpText: false,
    required: false,
    options: false,
    // Sub heading may itself be a conditional dependent (e.g. a "Billing
    // contact" section heading that only appears when the recruiting
    // contact differs from billing) — Heading/Paragraph don't get this
    // control, per the specific request that added it.
    conditional: type === 'subheading',
    dataRequirement: false,
    pageBreak: type === 'heading' || type === 'subheading',
    textStyle: type === 'heading' || type === 'subheading',
    numberRange: false,
    textLength: false,
    phone: false,
    imageDocuments: false,
    selectionBounds: false,
  };
}

/** The selected field's type at the top of the Field properties panel:
 * its icon, name and what it collects. */
function FieldTypeCard({ type }: { type: FormFieldType }) {
  const ft = FIELD_TYPES.find((t) => t.type === type);
  const Icon = ft?.icon ?? Type;
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-background p-3 shadow-sm">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground">{ft?.label ?? type}</p>
        {ft && <p className="text-xs text-primary">{ft.hint}</p>}
      </div>
    </div>
  );
}

export function FieldTypePalette({
  activeType,
  onSelect,
}: {
  activeType: FormFieldType | null;
  onSelect: (type: FormFieldType) => void;
}) {
  return (
    <div className="space-y-4">
      {FIELD_TYPE_GROUPS.map((group) => (
        <section key={group} aria-label={group}>
          <h4 className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {group}
          </h4>
          {/* Several per row while the palette spans the editor (below xl),
              one per row in its own narrow column. */}
          <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-1">
            {FIELD_TYPES.filter((ft) => ft.group === group).map((ft) => {
              const isActive = activeType === ft.type;
              const Icon = ft.icon;
              return (
                <li key={ft.type}>
                  <button
                    type="button"
                    onClick={() => onSelect(ft.type)}
                    aria-pressed={isActive}
                    className={cn(
                      'group flex w-full items-center gap-2.5 rounded-lg border bg-background px-3 py-2 text-left text-sm shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/5',
                      isActive && 'border-primary/50 bg-primary/10 font-medium text-primary',
                    )}
                  >
                    <Icon
                      className={cn('h-4 w-4 shrink-0', isActive ? 'text-primary' : 'text-muted-foreground')}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate">{ft.label}</span>
                    {/* The selected field's type shows a tick instead of "+" (fbe.AC2). */}
                    {isActive ? (
                      <Check data-icon="selected" className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                    ) : (
                      <Plus
                        data-icon="add"
                        className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                        aria-hidden
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function FieldWidthSelect({
  value,
  onChange,
  className,
}: {
  value: number;
  onChange: (value: number) => void;
  className?: string;
}) {
  return (
    <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger className={className ?? 'h-6 w-[74px] text-[10px]'}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {WIDTH_OPTIONS.map((opt) => (
          <SelectItem key={opt.value} value={String(opt.value)} className="text-xs">
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function SortableFieldCard({
  field,
  active,
  pendingType,
  conditionLabel,
  conditionValueLabel,
  startsPage,
  onSelect,
  onWidthChange,
}: {
  field: FormField;
  active: boolean;
  /** This field's in-progress, not-yet-saved type pick (from Field
   * properties' own palette) — set only while this exact card is the one
   * selected and its draft type differs from `field.type`. Shown instead of
   * the real saved type, with its own "· unsaved" marker, so this card and
   * the properties panel beside it never show two different types for the
   * same field at the same time (confirmed live as a real bug: they used to
   * silently disagree right up until "Update Field" was clicked, at which
   * point the type changed for real anyway). */
  pendingType?: FormFieldType;
  /** The trigger field's label, when `field.dependsOnFieldId` is set — shown
   * as a small caption so an admin can see at a glance which fields are
   * conditionally gated, without simulating the live show/hide here. */
  conditionLabel?: string;
  /** The condition's option label (the field stores its stored value). */
  conditionValueLabel?: string;
  /** The page this block really opens in the published form (pageFlow.ts
   * `pageStarts`), or undefined when it opens none — e.g. a "new page"
   * heading at the very top, which is page 1 anyway. */
  startsPage?: number;
  onSelect: () => void;
  onWidthChange: (colSpan: number) => void;
}) {
  const isTypePending = pendingType !== undefined && pendingType !== field.type;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: field.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    gridColumn: `span ${field.colSpan}`,
  };

  return (
    // The whole card selects the field on one click (not just its title);
    // the drag handle and the width dropdown keep their own clicks.
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className={`flex min-w-0 cursor-pointer items-start gap-1.5 rounded-md border px-2.5 py-2 transition-colors ${
        active ? 'border-primary bg-primary/5' : 'hover:border-primary/40'
      } ${isDragging ? 'opacity-50' : ''}`}
    >
      <button
        type="button"
        aria-label="Drag to reorder"
        {...attributes}
        {...listeners}
        className="mt-0.5 shrink-0 cursor-grab touch-none text-muted-foreground hover:text-foreground active:cursor-grabbing"
      >
        <GripVertical className="h-4 w-4" aria-hidden />
      </button>
      <div className="min-w-0 flex-1">
        {/* Wraps in a narrow (half/third-width) card: the width dropdown
            drops under the label instead of squeezing it to one letter. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <button
            type="button"
            onClick={(e) => {
              // Keyboard users select through this button; the card's own
              // onClick already handles a mouse click.
              e.stopPropagation();
              onSelect();
            }}
            className="min-w-[6rem] flex-1 text-left"
          >
            <div
              className={`text-[10px] uppercase tracking-wide ${
                isTypePending ? 'font-semibold text-amber-700' : 'text-muted-foreground'
              }`}
            >
              {isTypePending ? pendingType : field.type}
              {isTypePending && ' · unsaved'}
            </div>
            <div className="truncate text-sm font-medium">
              {field.type === 'paragraph' ? richTextToPlain(field.label) : field.label}
            </div>
          </button>
          <div onClick={(e) => e.stopPropagation()}>
            <FieldWidthSelect value={field.colSpan} onChange={onWidthChange} />
          </div>
        </div>
        {(field.required || (field.requirementCodes && field.requirementCodes.length > 0) || startsPage !== undefined) && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {field.required && (
              <span className="text-[10px] font-semibold text-destructive">Required</span>
            )}
            {field.requirementCodes?.map((code) => (
              // Long codes have no spaces to wrap at — cap at the card width
              // and show the whole code on hover.
              <span
                key={code}
                title={code}
                className="max-w-full truncate rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
              >
                {code}
              </span>
            ))}
            {startsPage !== undefined && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                Page {startsPage} starts here
              </span>
            )}
          </div>
        )}
        {conditionLabel && field.dependsOnValue && (
          <div className="mt-1 text-[10px] italic text-muted-foreground">
            Shows when <span className="font-medium">{conditionLabel}</span> = "
            {conditionValueLabel ?? field.dependsOnValue}"
          </div>
        )}
      </div>
    </div>
  );
}
