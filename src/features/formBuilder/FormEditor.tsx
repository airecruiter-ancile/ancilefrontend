import { Info, Loader2, Plus, Trash2, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useEffect, useMemo, useRef, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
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
import {
  useAddFieldMutation,
  useDeleteFieldMutation,
  useGetProductDataRequirementsQuery,
  useSetFormStatusMutation,
  useUpdateFieldMutation,
} from '@/features/formBuilder/api';
import { BACKEND_PRODUCT_IDS } from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDate } from '@/lib/format';
import type { DataRequirement, FormField, FormFieldType, FormTemplate } from '@/types/domain';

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
  const words = label.toLowerCase().split(/[\s_\-]+/).filter((w) => w.length > 1);
  if (words.length === 0) return [];
  return reqs.filter((req) => {
    const keywords = getReqKeywords(req);
    return words.some((w) => keywords.some((k) => k.includes(w) || w.includes(k)));
  });
}

const FIELD_TYPES: { type: FormFieldType; label: string; icon: string }[] = [
  { type: 'text', label: 'Text input', icon: 'Aa' },
  { type: 'number', label: 'Number', icon: '#' },
  { type: 'email', label: 'Email', icon: '@' },
  { type: 'phone', label: 'Phone', icon: '☎' },
  { type: 'date', label: 'Date', icon: '📅' },
  { type: 'dropdown', label: 'Dropdown', icon: '▾' },
  { type: 'multiselect', label: 'Multi-select', icon: '☰' },
  { type: 'checkbox', label: 'Checkbox', icon: '☑' },
  { type: 'textarea', label: 'Long text', icon: '¶' },
  { type: 'file', label: 'File upload', icon: '📎' },
];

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
  const [setStatus, { isLoading: isPublishing }] = useSetFormStatusMutation();

  const [previewOpen, setPreviewOpen] = useState(false);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  // Local draft — synced from server only when the selected field changes.
  // Saved explicitly via the Save button to avoid a PATCH on every keystroke.
  const [draft, setDraft] = useState<{ type: FormFieldType; label: string; placeholder: string; helpText: string; required: boolean }>({ type: 'text', label: '', placeholder: '', helpText: '', required: false });
  // Optimistic requirement selection: set immediately on dropdown pick so the
  // badge appears before the async PATCH completes. undefined = use server value.
  const [pendingReqId, setPendingReqId] = useState<number | null | undefined>(undefined);
  // True while the user is configuring a brand-new field that hasn't been POSTed yet.
  const [isAddingNew, setIsAddingNew] = useState(false);

  const backendProductId = BACKEND_PRODUCT_IDS[form.productId];
  const { data: dataRequirements = [] } = useGetProductDataRequirementsQuery(backendProductId, {
    skip: !backendProductId,
  });

  useEffect(() => {
    if (selectedFieldId !== null && !form.fields.some((f) => f.id === selectedFieldId)) {
      setSelectedFieldId(form.fields[0]?.id ?? null);
    }
  }, [form.fields, selectedFieldId]);

  // Sync draft when the selected field changes (not on every server update).
  const prevSelectedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (selectedFieldId !== prevSelectedIdRef.current) {
      prevSelectedIdRef.current = selectedFieldId;
      const f = form.fields.find((fld) => fld.id === selectedFieldId);
      setDraft({
        type: f?.type ?? 'text',
        label: f?.label ?? '',
        placeholder: f?.placeholder ?? '',
        helpText: f?.helpText ?? '',
        required: f?.required ?? false,
      });
      setPendingReqId(undefined);
    }
  }, [selectedFieldId, form.fields]);

  const selectedField = useMemo<FormField | null>(
    () => form.fields.find((f) => f.id === selectedFieldId) ?? null,
    [form.fields, selectedFieldId],
  );

  const selectedReq = useMemo(() => {
    // pendingReqId is set optimistically on dropdown pick — use it over the server
    // value so the badge appears immediately without waiting for the PATCH to return.
    const reqId = pendingReqId !== undefined ? pendingReqId : selectedField?.dataRequirementId;
    return reqId != null
      ? (dataRequirements.find((r) => r.dataRequirementId === reqId) ?? null)
      : null;
  }, [dataRequirements, selectedField, pendingReqId]);

  // Requirements already used by other fields — excluded from the dropdown.
  const usedReqIds = useMemo(() => {
    return new Set(
      form.fields
        .filter((f) => f.id !== selectedField?.id && f.dataRequirementId != null)
        .map((f) => f.dataRequirementId as number),
    );
  }, [form.fields, selectedField]);

  const availableRequirements = useMemo(
    () => dataRequirements.filter((r) => !usedReqIds.has(r.dataRequirementId)),
    [dataRequirements, usedReqIds],
  );

  const suggestions = useMemo(() => {
    const label = isAddingNew ? draft.label : selectedField?.label;
    if (!label?.trim()) return [];
    const currentReqId = isAddingNew
      ? (pendingReqId !== undefined ? pendingReqId : null)
      : selectedField?.dataRequirementId;
    return suggestRequirements(label, availableRequirements).filter(
      (r) => r.dataRequirementId !== currentReqId,
    );
  }, [isAddingNew, draft.label, selectedField, availableRequirements, pendingReqId]);

  const hasUnsavedChanges = useMemo(() => {
    if (!selectedField) return false;
    return (
      draft.type !== selectedField.type ||
      draft.label !== selectedField.label ||
      draft.placeholder !== (selectedField.placeholder ?? '') ||
      draft.helpText !== (selectedField.helpText ?? '') ||
      draft.required !== selectedField.required
    );
  }, [draft, selectedField]);

  // Start adding a new field — no API call yet; just prime the draft.
  const startAddingField = (type: FormFieldType) => {
    setIsAddingNew(true);
    setSelectedFieldId(null);
    prevSelectedIdRef.current = null;
    setPendingReqId(undefined);
    setDraft({ type, label: '', placeholder: '', helpText: '', required: false });
  };

  // Sidebar type button: change type of pending/selected field, or start a new one.
  const handleTypeSelect = (type: FormFieldType) => {
    if (isAddingNew || selectedField) {
      setDraft((d) => ({ ...d, type }));
    } else {
      startAddingField(type);
    }
  };

  // Save button: creates when isAddingNew, updates when editing existing field.
  const handleSaveField = async () => {
    if (isAddingNew) {
      try {
        const pendingReq = pendingReqId != null
          ? dataRequirements.find((r) => r.dataRequirementId === pendingReqId)
          : null;
        const updated = await addField({
          formId: form.id,
          type: draft.type,
          ...(draft.label && { label: draft.label }),
          ...(draft.placeholder && { placeholder: draft.placeholder }),
          ...(draft.helpText && { helpText: draft.helpText }),
          required: draft.required,
          ...(pendingReq && { dataRequirementId: pendingReq.dataRequirementId, requirementCode: pendingReq.code }),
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
      });
    }
  };

  const handleUpdateField = async (patch: Partial<Omit<FormField, 'id'>>) => {
    if (!selectedField) return;
    try {
      const updated = await updateField({
        formId: form.id,
        fieldId: selectedField.id,
        patch,
      }).unwrap();
      onFormUpdated?.(updated);
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not update field.',
        }),
      );
    }
  };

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

  const handlePublish = async () => {
    try {
      const next = await setStatus({
        formId: form.id,
        status: 'published',
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Published ${next.version}.`,
        }),
      );
    } catch {
      dispatch(
        toastPushed({ variant: 'destructive', message: 'Could not publish.' }),
      );
    }
  };

  return (
    <div className="rounded-md border">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold">{form.name}</h3>
            <Badge variant={form.status === 'published' ? 'info' : form.status === 'archived' ? 'success' : 'warning'}>
              {form.status} · {form.version}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {form.productName} · updated {formatDate(form.updatedAt, 'dd MMM · HH:mm')}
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
          <Button size="sm" onClick={handlePublish} disabled={isPublishing}>
            {isPublishing ? 'Publishing…' : 'Publish new version'}
          </Button>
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

      <div className="grid grid-cols-1 gap-0 md:grid-cols-[220px_1fr_280px]">
        <aside className="border-b bg-muted/30 p-3 md:border-b-0 md:border-r">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Field types
          </div>
          <ul className="space-y-1">
            {FIELD_TYPES.map((ft) => {
              const isActive = (isAddingNew || !!selectedField) && draft.type === ft.type;
              return (
                <li key={ft.type}>
                  <button
                    type="button"
                    onClick={() => handleTypeSelect(ft.type)}
                    className={`flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-xs font-medium transition-colors hover:border-primary hover:bg-primary/5 ${
                      isActive ? 'border-primary bg-primary/5 font-semibold text-primary' : 'bg-background'
                    }`}
                  >
                    <span aria-hidden className="text-sm">{ft.icon}</span>
                    <span>{ft.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <div className="flex max-h-[60vh] flex-col overflow-y-auto border-b bg-background p-4 md:border-b-0 md:border-r">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">
              Form canvas — click a field to edit
            </span>
            <button
              type="button"
              aria-label="Add field"
              onClick={() => startAddingField('text')}
              className="flex h-6 w-6 items-center justify-center rounded-md border text-muted-foreground hover:border-primary hover:text-primary transition-colors"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>

          {form.fields.length === 0 && !isAddingNew ? (
            <div className="flex flex-col items-center rounded-md border border-dashed p-8 text-center">
              <p className="text-sm text-muted-foreground">No fields yet — start building your form.</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => startAddingField('text')}
              >
                <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                Add Field
              </Button>
            </div>
          ) : (
            <ul className="space-y-2">
              {form.fields.map((field) => {
                const active = field.id === selectedFieldId && !isAddingNew;
                return (
                  <li key={field.id}>
                    <button
                      type="button"
                      onClick={() => { setIsAddingNew(false); setSelectedFieldId(field.id); }}
                      className={`w-full rounded-md border px-3 py-2 text-left transition-colors ${
                        active ? 'border-primary bg-primary/5' : 'hover:border-primary/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                            {field.type}
                          </div>
                          <div className="truncate text-sm font-medium">{field.label}</div>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          {field.required && (
                            <span className="text-[10px] font-semibold text-destructive">Required</span>
                          )}
                          {field.requirementCode && (
                            <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                              {field.requirementCode}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
              {isAddingNew && (
                <li className="rounded-md border-2 border-dashed border-primary/50 bg-primary/5 px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {FIELD_TYPES.find((ft) => ft.type === draft.type)?.label ?? draft.type}
                  </div>
                  <div className="text-sm italic text-muted-foreground">
                    {draft.label || 'New field — fill in properties and save'}
                  </div>
                </li>
              )}
            </ul>
          )}

        </div>

        <aside className="bg-muted/30 p-4">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Field properties
          </div>
          {(selectedField || isAddingNew) ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="fld-type">Field type</Label>
                <Input
                  id="fld-type"
                  value={FIELD_TYPES.find((ft) => ft.type === draft.type)?.label ?? draft.type}
                  disabled
                  readOnly
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fld-label">Label</Label>
                <Input
                  id="fld-label"
                  value={draft.label}
                  onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fld-placeholder">Placeholder</Label>
                <Input
                  id="fld-placeholder"
                  value={draft.placeholder}
                  onChange={(e) => setDraft((d) => ({ ...d, placeholder: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fld-help">Help text</Label>
                <Textarea
                  id="fld-help"
                  rows={2}
                  value={draft.helpText}
                  onChange={(e) => setDraft((d) => ({ ...d, helpText: e.target.value }))}
                />
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="fld-required">Required</Label>
                <Switch
                  id="fld-required"
                  checked={draft.required}
                  onCheckedChange={(next) => setDraft((d) => ({ ...d, required: next }))}
                />
              </div>

              {dataRequirements.length > 0 && (
                <TooltipProvider>
                  <div className="space-y-1.5">
                    <Label>Requirement tag</Label>
                    {selectedReq ? (
                      <div className="flex items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-2.5 py-2">
                        <span className="flex-1 truncate text-xs font-medium text-primary">
                          {selectedReq.name}
                        </span>
                        {selectedReq.description && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="shrink-0 cursor-help">
                                <Info className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="max-w-52 text-xs">
                              {selectedReq.description}
                            </TooltipContent>
                          </Tooltip>
                        )}
                        <button
                          type="button"
                          aria-label="Remove tag"
                          onClick={() => {
                            setPendingReqId(null);
                            if (!isAddingNew) {
                              handleUpdateField({ dataRequirementId: null, requirementCode: null });
                            }
                          }}
                          className="shrink-0 text-muted-foreground hover:text-destructive"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </div>
                    ) : (
                      <>
                        <Select
                          value="__none__"
                          onValueChange={(val) => {
                            if (val === '__none__') return;
                            const req = dataRequirements.find(
                              (r) => r.dataRequirementId.toString() === val,
                            );
                            if (req) {
                              setPendingReqId(req.dataRequirementId);
                              if (!isAddingNew) {
                                handleUpdateField({
                                  dataRequirementId: req.dataRequirementId,
                                  requirementCode: req.code,
                                });
                              }
                            }
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="+ Tag a requirement" />
                          </SelectTrigger>
                          <SelectContent>
                            {availableRequirements.map((req) => (
                              <SelectItem key={req.id} value={req.dataRequirementId.toString()}>
                                {req.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {suggestions.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[10px] text-muted-foreground">Suggested:</span>
                            {suggestions.map((req) => (
                              <button
                                key={req.id}
                                type="button"
                                onClick={() => {
                                  setPendingReqId(req.dataRequirementId);
                                  if (!isAddingNew) {
                                    handleUpdateField({
                                      dataRequirementId: req.dataRequirementId,
                                      requirementCode: req.code,
                                    });
                                  }
                                }}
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

              <Button
                size="sm"
                className="w-full"
                disabled={isAddingNew ? isCreating : (isUpdating || !hasUnsavedChanges)}
                onClick={handleSaveField}
              >
                {isAddingNew ? (
                  isCreating ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />Saving…</>
                  ) : 'Save field'
                ) : (
                  isUpdating ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />Updating…</>
                  ) : 'Update Field'
                )}
              </Button>

              {!isAddingNew && (
              <Button
                variant="destructive"
                size="sm"
                className="w-full"
                onClick={handleDeleteField}
              >
                <Trash2 className="mr-2 h-4 w-4" aria-hidden />
                Delete field
              </Button>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Select a field to edit its properties, or add a new field from the sidebar.
            </p>
          )}
        </aside>
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form.name} — Preview</DialogTitle>
          </DialogHeader>
          <div className="max-h-[65vh] overflow-y-auto space-y-5 py-1 pr-1">
            {form.fields.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No fields added yet.
              </p>
            ) : (
              form.fields.map((field) => (
                <PreviewField key={field.id} field={field} />
              ))
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPreviewOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PreviewField({ field }: { field: FormField }) {
  return (
    <div className="space-y-1.5">
      <Label>
        {field.label}
        {field.required && <span className="ml-1 text-destructive" aria-hidden>*</span>}
      </Label>
      {field.helpText && (
        <p className="text-xs text-muted-foreground">{field.helpText}</p>
      )}
      <PreviewInput field={field} />
    </div>
  );
}

function PreviewInput({ field }: { field: FormField }) {
  switch (field.type) {
    case 'text':
      return <Input type="text" placeholder={field.placeholder} disabled />;
    case 'number':
      return <Input type="number" placeholder={field.placeholder} disabled />;
    case 'email':
      return <Input type="email" placeholder={field.placeholder} disabled />;
    case 'phone':
      return <Input type="tel" placeholder={field.placeholder} disabled />;
    case 'date':
      return <Input type="date" disabled />;
    case 'textarea':
      return <Textarea placeholder={field.placeholder} rows={3} disabled />;
    case 'checkbox':
      return (
        <div className="flex items-center gap-2">
          <Switch id={`prev-${field.id}`} disabled />
          <label htmlFor={`prev-${field.id}`} className="text-sm text-muted-foreground">
            {field.placeholder || field.label}
          </label>
        </div>
      );
    case 'dropdown':
      return (
        <Select disabled>
          <SelectTrigger>
            <SelectValue placeholder={field.placeholder || 'Select an option'} />
          </SelectTrigger>
          <SelectContent>
            {(field.options ?? []).map((opt) => (
              <SelectItem key={opt} value={opt}>{opt}</SelectItem>
            ))}
            {(!field.options || field.options.length === 0) && (
              <div className="px-2 py-1.5 text-xs text-muted-foreground">No options configured</div>
            )}
          </SelectContent>
        </Select>
      );
    case 'multiselect':
      return (
        <Select disabled>
          <SelectTrigger>
            <SelectValue placeholder={field.placeholder || 'Select options'} />
          </SelectTrigger>
          <SelectContent>
            {(field.options ?? []).map((opt) => (
              <SelectItem key={opt} value={opt}>{opt}</SelectItem>
            ))}
            {(!field.options || field.options.length === 0) && (
              <div className="px-2 py-1.5 text-xs text-muted-foreground">No options configured</div>
            )}
          </SelectContent>
        </Select>
      );
    case 'file':
      return (
        <div className="flex items-center gap-2 rounded-md border border-dashed px-3 py-2.5 text-sm text-muted-foreground opacity-60 cursor-not-allowed">
          <Plus className="h-4 w-4" aria-hidden />
          Choose file
        </div>
      );
    default:
      return <Input placeholder={field.placeholder} disabled />;
  }
}
