import { Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  useAddFieldMutation,
  useDeleteFieldMutation,
  useSetFormStatusMutation,
  useUpdateFieldMutation,
} from '@/features/formBuilder/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDate } from '@/lib/format';
import type { FormField, FormFieldType, FormTemplate } from '@/types/domain';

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
}

export function FormEditor({ form }: FormEditorProps) {
  const dispatch = useAppDispatch();
  const [addField] = useAddFieldMutation();
  const [updateField] = useUpdateFieldMutation();
  const [deleteField] = useDeleteFieldMutation();
  const [setStatus, { isLoading: isPublishing }] = useSetFormStatusMutation();

  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(
    form.fields[0]?.id ?? null,
  );

  useEffect(() => {
    if (!form.fields.some((f) => f.id === selectedFieldId)) {
      setSelectedFieldId(form.fields[0]?.id ?? null);
    }
  }, [form.fields, selectedFieldId]);

  const selectedField = useMemo<FormField | null>(
    () => form.fields.find((f) => f.id === selectedFieldId) ?? null,
    [form.fields, selectedFieldId],
  );

  const handleAddField = async (type: FormFieldType) => {
    try {
      const updated = await addField({ formId: form.id, type }).unwrap();
      const newField = updated.fields[updated.fields.length - 1];
      setSelectedFieldId(newField?.id ?? null);
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${type} field added.`,
        }),
      );
    } catch {
      dispatch(
        toastPushed({ variant: 'destructive', message: 'Could not add field.' }),
      );
    }
  };

  const handleUpdateField = async (patch: Partial<Omit<FormField, 'id'>>) => {
    if (!selectedField) return;
    try {
      await updateField({
        formId: form.id,
        fieldId: selectedField.id,
        patch,
      }).unwrap();
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not save field.',
        }),
      );
    }
  };

  const handleDeleteField = async () => {
    if (!selectedField) return;
    try {
      await deleteField({
        formId: form.id,
        fieldId: selectedField.id,
      }).unwrap();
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
            <Badge variant={form.status === 'published' ? 'success' : 'warning'}>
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
            onClick={() =>
              dispatch(
                toastPushed({
                  variant: 'info',
                  message: 'Preview opens in the client-facing renderer (Phase 2).',
                }),
              )
            }
          >
            Preview
          </Button>
          <Button size="sm" onClick={handlePublish} disabled={isPublishing}>
            {isPublishing ? 'Publishing…' : 'Publish new version'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-0 md:grid-cols-[220px_1fr_280px]">
        <aside className="border-b bg-muted/30 p-3 md:border-b-0 md:border-r">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Field types
          </div>
          <ul className="space-y-1">
            {FIELD_TYPES.map((ft) => (
              <li key={ft.type}>
                <button
                  type="button"
                  onClick={() => handleAddField(ft.type)}
                  className="flex w-full items-center gap-2 rounded-md border bg-background px-2 py-1.5 text-left text-xs font-medium hover:border-primary hover:bg-primary/5"
                >
                  <span aria-hidden className="text-sm">
                    {ft.icon}
                  </span>
                  <span>{ft.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <div className="border-b bg-background p-4 md:border-b-0 md:border-r">
          <div className="mb-2 text-xs font-semibold text-muted-foreground">
            Form canvas — click a field to edit
          </div>
          {form.fields.length === 0 ? (
            <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
              No fields yet. Add fields from the sidebar to build the form.
            </div>
          ) : (
            <ul className="space-y-2">
              {form.fields.map((field) => {
                const active = field.id === selectedFieldId;
                return (
                  <li key={field.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedFieldId(field.id)}
                      className={`relative w-full rounded-md border p-3 text-left transition-colors ${
                        active
                          ? 'border-primary bg-primary/5'
                          : 'hover:border-primary/40'
                      }`}
                    >
                      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        {field.type}
                      </div>
                      <div className="text-sm font-medium">{field.label}</div>
                      {field.required ? (
                        <span className="absolute right-3 top-3 text-[10px] font-semibold text-destructive">
                          Required
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <aside className="bg-muted/30 p-4">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Field properties
          </div>
          {selectedField ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="fld-label">Label</Label>
                <Input
                  id="fld-label"
                  value={selectedField.label}
                  onChange={(e) =>
                    handleUpdateField({ label: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fld-placeholder">Placeholder</Label>
                <Input
                  id="fld-placeholder"
                  value={selectedField.placeholder ?? ''}
                  onChange={(e) =>
                    handleUpdateField({ placeholder: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fld-help">Help text</Label>
                <Textarea
                  id="fld-help"
                  rows={2}
                  value={selectedField.helpText ?? ''}
                  onChange={(e) =>
                    handleUpdateField({ helpText: e.target.value })
                  }
                />
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="fld-required">Required</Label>
                <Switch
                  id="fld-required"
                  checked={selectedField.required}
                  onCheckedChange={(next) => handleUpdateField({ required: next })}
                />
              </div>
              <Button
                variant="destructive"
                size="sm"
                className="w-full"
                onClick={handleDeleteField}
              >
                <Trash2 className="mr-2 h-4 w-4" aria-hidden />
                Delete field
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Select a field to edit its properties, or add a new field from the
              sidebar.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
