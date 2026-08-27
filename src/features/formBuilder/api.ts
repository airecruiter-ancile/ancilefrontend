import { baseApi } from '@/lib/api/baseApi';
import type {
  FormField,
  FormFieldType,
  FormTemplate,
  FormTemplateStatus,
  ProductId,
} from '@/types/domain';

// --- Backend response shapes -------------------------------------------------

interface BackendFormField {
  id: string;
  type: FormFieldType;
  label: string;
  placeholder?: string | null;
  helpText?: string | null;
  required: boolean;
  options: string[];
  fieldOrder: number;
}

interface BackendFormTemplate {
  id: string;
  name: string;
  product: { id: string; name: string; productCode: string };
  version: string;
  status: FormTemplateStatus;
  submissionCount: number;
  updatedAt: string;
  fields: BackendFormField[];
}

const PRODUCT_CODE_TO_ID: Record<string, ProductId> = {
  MANUAL_RECRUITMENT: 'manual-recruitment',
  AI_RECRUITMENT: 'ai-recruitment',
  VIDEO_INTERVIEW: 'video-interview',
  COMPLETE_SUITE: 'complete-suite',
};

function toFrontendField(f: BackendFormField): FormField {
  return {
    id: f.id,
    type: f.type,
    label: f.label,
    placeholder: f.placeholder ?? undefined,
    helpText: f.helpText ?? undefined,
    required: f.required,
    options: f.options.length > 0 ? f.options : undefined,
  };
}

function toFrontendTemplate(t: BackendFormTemplate): FormTemplate {
  return {
    id: t.id,
    name: t.name,
    productId: PRODUCT_CODE_TO_ID[t.product.productCode] ?? ('ai-recruitment' as ProductId),
    productName: t.product.name,
    version: t.version,
    status: t.status,
    fields: t.fields.map(toFrontendField),
    submissionCount: t.submissionCount,
    updatedAt: t.updatedAt,
  };
}

// --- Arg types ---------------------------------------------------------------

interface CreateFormArgs {
  name: string;
  productId: string; // backend product UUID (Product.backendId)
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

// --- API slice ---------------------------------------------------------------

const formBuilderApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getFormTemplates: build.query<FormTemplate[], void>({
      query: () => 'form-templates',
      transformResponse: (raw: BackendFormTemplate[]) => raw.map(toFrontendTemplate),
      providesTags: (result) =>
        result
          ? [
              ...result.map((f) => ({ type: 'FormTemplate' as const, id: f.id })),
              { type: 'FormTemplate' as const, id: 'LIST' },
            ]
          : [{ type: 'FormTemplate' as const, id: 'LIST' }],
    }),

    getFormTemplate: build.query<FormTemplate | null, string>({
      query: (id) => `form-templates/${id}`,
      transformResponse: (raw: BackendFormTemplate) => toFrontendTemplate(raw),
      providesTags: (_r, _e, id) => [{ type: 'FormTemplate', id }],
    }),

    createFormTemplate: build.mutation<FormTemplate, CreateFormArgs>({
      query: ({ name, productId }) => ({
        url: 'form-templates',
        method: 'POST',
        body: { name, productId },
      }),
      transformResponse: (raw: BackendFormTemplate) => toFrontendTemplate(raw),
      invalidatesTags: [{ type: 'FormTemplate', id: 'LIST' }],
    }),

    addField: build.mutation<FormTemplate, AddFieldArgs>({
      query: ({ formId, type }) => ({
        url: `form-templates/${formId}/fields`,
        method: 'POST',
        body: { type },
      }),
      transformResponse: (raw: BackendFormTemplate) => toFrontendTemplate(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'FormTemplate', id: arg.formId },
        { type: 'FormTemplate', id: 'LIST' },
      ],
    }),

    updateField: build.mutation<FormTemplate, UpdateFieldArgs>({
      query: ({ formId, fieldId, patch }) => ({
        url: `form-templates/${formId}/fields/${fieldId}`,
        method: 'PATCH',
        body: patch,
      }),
      transformResponse: (raw: BackendFormTemplate) => toFrontendTemplate(raw),
      invalidatesTags: (_r, _e, arg) => [{ type: 'FormTemplate', id: arg.formId }],
    }),

    deleteField: build.mutation<FormTemplate, DeleteFieldArgs>({
      query: ({ formId, fieldId }) => ({
        url: `form-templates/${formId}/fields/${fieldId}`,
        method: 'DELETE',
      }),
      transformResponse: (raw: BackendFormTemplate) => toFrontendTemplate(raw),
      invalidatesTags: (_r, _e, arg) => [{ type: 'FormTemplate', id: arg.formId }],
    }),

    setFormStatus: build.mutation<FormTemplate, SetStatusArgs>({
      query: ({ formId, status }) => ({
        url: `form-templates/${formId}/status`,
        method: 'PATCH',
        body: { status },
      }),
      transformResponse: (raw: BackendFormTemplate) => toFrontendTemplate(raw),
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
