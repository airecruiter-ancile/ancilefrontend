import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  addFormTemplate,
  formTemplates,
  mutateFormTemplate,
  nextFormTemplateId,
} from '@/lib/api/mockDb';
import type {
  FormField,
  FormFieldType,
  FormTemplate,
  FormTemplateStatus,
  ProductId,
} from '@/types/domain';

/**
 * Dynamic form template CRUD. Each template attaches to exactly one product
 * and versions bump on publish (v1.2 → v1.3). The onboarding wizard's product
 * form step will read the published template for the selected product once
 * this API is wired to Phase 2.
 */

interface CreateFormArgs {
  name: string;
  productId: ProductId;
  productName: string;
}

interface AddFieldArgs {
  formId: string;
  type: FormFieldType;
}

interface UpdateFieldArgs {
  formId: string;
  fieldId: string;
  patch: Partial<Omit<FormField, 'id'>>;
}

interface DeleteFieldArgs {
  formId: string;
  fieldId: string;
}

interface SetStatusArgs {
  formId: string;
  status: FormTemplateStatus;
}

function bumpVersion(version: string): string {
  const match = /^v(\d+)\.(\d+)$/.exec(version);
  if (!match) return 'v1.0';
  const major = Number(match[1]);
  const minor = Number(match[2]);
  return `v${major}.${minor + 1}`;
}

function defaultLabel(type: FormFieldType): string {
  const labels: Record<FormFieldType, string> = {
    text: 'Text field',
    number: 'Number',
    email: 'Email',
    phone: 'Phone',
    date: 'Date',
    dropdown: 'Dropdown',
    multiselect: 'Multi-select',
    checkbox: 'Checkbox',
    textarea: 'Long text',
    file: 'File upload',
  };
  return labels[type];
}

const formBuilderApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getFormTemplates: build.query<FormTemplate[], void>({
      queryFn: () => withLatency([...formTemplates]),
      providesTags: (result) =>
        result
          ? [
              ...result.map((f) => ({
                type: 'FormTemplate' as const,
                id: f.id,
              })),
              { type: 'FormTemplate' as const, id: 'LIST' },
            ]
          : [{ type: 'FormTemplate' as const, id: 'LIST' }],
    }),

    getFormTemplate: build.query<FormTemplate | null, string>({
      queryFn: (id) => {
        const f = formTemplates.find((x) => x.id === id) ?? null;
        return withLatency(f);
      },
      providesTags: (_r, _e, id) => [{ type: 'FormTemplate', id }],
    }),

    createFormTemplate: build.mutation<FormTemplate, CreateFormArgs>({
      queryFn: ({ name, productId, productName }) => {
        const form: FormTemplate = {
          id: nextFormTemplateId(name),
          name,
          productId,
          productName,
          version: 'v1.0',
          status: 'draft',
          fields: [],
          submissionCount: 0,
          updatedAt: new Date().toISOString(),
        };
        addFormTemplate(form);
        return withLatency(form);
      },
      invalidatesTags: [{ type: 'FormTemplate', id: 'LIST' }],
    }),

    addField: build.mutation<FormTemplate, AddFieldArgs>({
      queryFn: ({ formId, type }) => {
        const updated = mutateFormTemplate(formId, (f) => ({
          ...f,
          updatedAt: new Date().toISOString(),
          fields: [
            ...f.fields,
            {
              id: crypto.randomUUID(),
              type,
              label: defaultLabel(type),
              required: false,
            },
          ],
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Form ${formId} not found` } },
          });
        }
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'FormTemplate', id: arg.formId },
        { type: 'FormTemplate', id: 'LIST' },
      ],
    }),

    updateField: build.mutation<FormTemplate, UpdateFieldArgs>({
      queryFn: ({ formId, fieldId, patch }) => {
        const updated = mutateFormTemplate(formId, (f) => ({
          ...f,
          updatedAt: new Date().toISOString(),
          fields: f.fields.map((fld) =>
            fld.id === fieldId ? { ...fld, ...patch } : fld,
          ),
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Form ${formId} not found` } },
          });
        }
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'FormTemplate', id: arg.formId },
      ],
    }),

    deleteField: build.mutation<FormTemplate, DeleteFieldArgs>({
      queryFn: ({ formId, fieldId }) => {
        const updated = mutateFormTemplate(formId, (f) => ({
          ...f,
          updatedAt: new Date().toISOString(),
          fields: f.fields.filter((fld) => fld.id !== fieldId),
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Form ${formId} not found` } },
          });
        }
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'FormTemplate', id: arg.formId },
      ],
    }),

    setFormStatus: build.mutation<FormTemplate, SetStatusArgs>({
      queryFn: ({ formId, status }) => {
        const updated = mutateFormTemplate(formId, (f) => ({
          ...f,
          status,
          version: status === 'published' ? bumpVersion(f.version) : f.version,
          updatedAt: new Date().toISOString(),
        }));
        if (!updated) {
          return Promise.resolve({
            error: { status: 404, data: { message: `Form ${formId} not found` } },
          });
        }
        return withLatency(updated);
      },
      invalidatesTags: (_r, _e, arg) => [
        { type: 'FormTemplate', id: arg.formId },
        { type: 'FormTemplate', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useGetFormTemplatesQuery,
  useGetFormTemplateQuery,
  useCreateFormTemplateMutation,
  useAddFieldMutation,
  useUpdateFieldMutation,
  useDeleteFieldMutation,
  useSetFormStatusMutation,
} = formBuilderApi;
