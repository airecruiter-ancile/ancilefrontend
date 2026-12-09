import { DEFAULT_PAGE_SIZE } from '@/components/PaginationFooter';
import { baseApi } from '@/lib/api/baseApi';
import {
  getFieldKind,
  type DataRequirement,
  type FormField,
  type FormFieldType,
  type FormTemplate,
  type FormTemplateStatus,
} from '@/types/domain';
import type { ListSort } from '@/components/SortSelect';
import type { StoredFormImage } from '@/features/formBuilder/formImages';
import { auditStamp } from '@/lib/auditStamp';

// --- Backend response shapes -------------------------------------------------

interface BackendDataRequirement {
  id: string;
  dataRequirementId: number;
  productId: number;
  code: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

function toFrontendDataRequirement(d: BackendDataRequirement): DataRequirement {
  return {
    id: d.id,
    dataRequirementId: d.dataRequirementId,
    productId: d.productId,
    code: d.code,
    name: d.name,
    description: d.description ?? undefined,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
    deletedAt: d.deletedAt,
  };
}

interface BackendFormField {
  id: string;
  /**
   * The backend's Prisma-generated FormFieldType enum is uppercase on the
   * wire (e.g. "TEXT", "PARAGRAPH") — @map only renames the underlying DB
   * enum label, not the value Prisma/JSON actually carries. `string` here
   * (not the lowercase frontend FormFieldType) keeps that honest; toFrontendField
   * does the lowercasing (form-builder.T04a).
   */
  type: string;
  label: string;
  placeholder?: string | null;
  helpText?: string | null;
  required: boolean;
  options: string[];
  optionColSpans?: number[];
  dependsOnFieldId?: string | null;
  dependsOnValue?: string | null;
  fieldOrder: number;
  colSpan: number;
  dataRequirementIds?: number[];
  requirementCodes?: string[];
  pageBreak?: boolean;
  textAlign?: string | null;
  fontSize?: string | null;
  fontFamily?: string | null;
  fontBold?: boolean;
  fontItalic?: boolean;
  fontUnderline?: boolean;
  defaultOption?: string | null;
  minValue?: number | null;
  maxValue?: number | null;
  minLength?: number | null;
  maxLength?: number | null;
  countryCode?: string | null;
  optionImageUrls?: string[];
  optionValues?: string[];
  maxFileSizeMb?: number | null;
}

interface BackendFormTemplate {
  createdAt?: string;
  createdByName?: string | null;
  id: string;
  name: string;
  product: { id: string; name: string; productCode: string };
  version: string;
  status: string;
  submissionCount: number;
  updatedAt: string;
  fields: BackendFormField[];
  widthPx?: number | null;
  heightPx?: number | null;
  backgroundColor?: string | null;
  borderWidth?: string | null;
  thankYouEnabled?: boolean;
  thankYouHeading?: string | null;
  thankYouMessage?: string | null;
  thankYouAccentColor?: string | null;
}

/**
 * `GET /onboarding/form-templates` omits the nested `product` relation (the
 * caller already knows the product it asked for) — everything else matches
 * `BackendFormTemplate`.
 */
export type BackendOnboardingFormTemplate = Omit<BackendFormTemplate, 'product'>;

interface BackendPageResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface FormTemplatesListFilters {
  /** Sort by (SortSelect) — the backend's `sort` query value. */
  sort?: ListSort;
  page?: number;
  pageSize?: number;
}

export interface FormTemplatesPageResult {
  rows: FormTemplate[];
  page: number;
  totalPages: number;
  total: number;
}

export function toFrontendField(f: BackendFormField): FormField {
  const type = f.type.toLowerCase() as FormFieldType;
  return {
    id: f.id,
    type,
    kind: getFieldKind(type),
    label: f.label,
    placeholder: f.placeholder ?? undefined,
    helpText: f.helpText ?? undefined,
    required: f.required,
    options: f.options.length > 0 ? f.options : undefined,
    optionColSpans: f.optionColSpans && f.optionColSpans.length > 0 ? f.optionColSpans : undefined,
    dependsOnFieldId: f.dependsOnFieldId ?? undefined,
    dependsOnValue: f.dependsOnValue ?? undefined,
    colSpan: f.colSpan ?? 12,
    dataRequirementIds: f.dataRequirementIds ?? [],
    requirementCodes: f.requirementCodes ?? [],
    pageBreak: f.pageBreak ?? false,
    textAlign: (f.textAlign as FormField['textAlign']) ?? undefined,
    fontSize: (f.fontSize as FormField['fontSize']) ?? undefined,
    fontFamily: (f.fontFamily as FormField['fontFamily']) ?? undefined,
    fontBold: f.fontBold ?? false,
    fontItalic: f.fontItalic ?? false,
    fontUnderline: f.fontUnderline ?? false,
    defaultOption: f.defaultOption ?? undefined,
    minValue: f.minValue ?? undefined,
    maxValue: f.maxValue ?? undefined,
    minLength: f.minLength ?? undefined,
    maxLength: f.maxLength ?? undefined,
    countryCode: f.countryCode ?? undefined,
    optionImageUrls:
      f.optionImageUrls && f.optionImageUrls.length > 0 ? f.optionImageUrls : undefined,
    optionValues: f.optionValues && f.optionValues.length > 0 ? f.optionValues : undefined,
    maxFileSizeMb: f.maxFileSizeMb ?? undefined,
  };
}

function toFrontendTemplate(t: BackendFormTemplate): FormTemplate {
  return {
    id: t.id,
    name: t.name,
    productId: t.product.id,
    productName: t.product.name,
    version: t.version,
    status: t.status.toLowerCase() as FormTemplateStatus,
    fields: [...t.fields]
      .sort((a, b) => a.fieldOrder - b.fieldOrder)
      .map(toFrontendField),
    submissionCount: t.submissionCount,
    updatedAt: t.updatedAt,
    widthPx: t.widthPx ?? undefined,
    heightPx: t.heightPx ?? undefined,
    backgroundColor: t.backgroundColor ?? undefined,
    borderWidth: (t.borderWidth as FormTemplate['borderWidth']) ?? undefined,
    thankYouEnabled: t.thankYouEnabled ?? false,
    thankYouHeading: t.thankYouHeading ?? undefined,
    thankYouMessage: t.thankYouMessage ?? undefined,
    thankYouAccentColor: t.thankYouAccentColor ?? undefined,
    ...auditStamp(t),
  };
}

/**
 * Same shape as `toFrontendTemplate` but for the onboarding route's response,
 * which carries no `product` relation — its own `productId`/`productName`
 * aren't in the payload. `productId` is passed in instead: every caller
 * (`getFormTemplateByProduct`/`getFormTemplatesByProducts`) already queried
 * with this exact real backend UUID, so it's just threaded straight through
 * rather than re-derived.
 */
export function toFrontendTemplateFromOnboarding(
  t: BackendOnboardingFormTemplate,
  productId: string,
): FormTemplate {
  return {
    id: t.id,
    name: t.name,
    productId,
    productName: t.name,
    version: t.version,
    status: t.status.toLowerCase() as FormTemplateStatus,
    fields: [...t.fields]
      .sort((a, b) => a.fieldOrder - b.fieldOrder)
      .map(toFrontendField),
    submissionCount: t.submissionCount,
    updatedAt: t.updatedAt,
    widthPx: t.widthPx ?? undefined,
    heightPx: t.heightPx ?? undefined,
    backgroundColor: t.backgroundColor ?? undefined,
    borderWidth: (t.borderWidth as FormTemplate['borderWidth']) ?? undefined,
    thankYouEnabled: t.thankYouEnabled ?? false,
    thankYouHeading: t.thankYouHeading ?? undefined,
    thankYouMessage: t.thankYouMessage ?? undefined,
    thankYouAccentColor: t.thankYouAccentColor ?? undefined,
  };
}

// --- Stats response ----------------------------------------------------------

export interface ProductFormTemplateResult {
  productId: string;
  template: FormTemplate | null;
  error: boolean;
}

export interface FormTemplateStats {
  total: number;
  published: number;
  draft: number;
  archived: number;
  totalSubmissions: number;
  mostUsedForm: { id: string; name: string } | null;
}

// --- Arg types ---------------------------------------------------------------

interface CreateFormArgs {
  name: string;
  productId: string; // backend product UUID (Product.backendId)
}

interface UpdateFormSettingsArgs {
  formId: string;
  name?: string;
  productId?: string; // backend product UUID (Product.backendId)
}

interface AddFieldArgs {
  formId: string;
  type: FormFieldType;
  label?: string;
  placeholder?: string;
  helpText?: string;
  required?: boolean;
  options?: string[];
  optionColSpans?: number[];
  dependsOnFieldId?: string;
  dependsOnValue?: string;
  colSpan?: number;
  dataRequirementIds?: number[];
  requirementCodes?: string[];
  pageBreak?: boolean;
  textAlign?: FormField['textAlign'];
  fontSize?: FormField['fontSize'];
  fontFamily?: FormField['fontFamily'];
  fontBold?: boolean;
  fontItalic?: boolean;
  fontUnderline?: boolean;
  defaultOption?: string;
  minValue?: number;
  maxValue?: number;
  minLength?: number;
  maxLength?: number;
  countryCode?: string;
  optionImageUrls?: string[];
  optionValues?: string[];
  maxFileSizeMb?: number;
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

interface ReorderFieldsArgs {
  formId: string;
  positions: { fieldId: string; fieldOrder: number; colSpan: number }[];
}

interface SetStatusArgs {
  formId: string;
  status: FormTemplateStatus;
}

export interface UpdateFormAppearanceArgs {
  formId: string;
  widthPx?: number | null;
  heightPx?: number | null;
  backgroundColor?: string | null;
  borderWidth?: FormTemplate['borderWidth'];
  thankYouEnabled?: boolean;
  thankYouHeading?: string | null;
  thankYouMessage?: string | null;
  thankYouAccentColor?: string | null;
}

// --- API slice ---------------------------------------------------------------

const formBuilderApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getFormTemplates: build.query<FormTemplatesPageResult, FormTemplatesListFilters | void>({
      query: (filters) => ({ url: 'form-templates', params: {
          limit: filters?.pageSize ?? DEFAULT_PAGE_SIZE,
          page: filters?.page ?? 1,
          ...(filters?.sort && { sort: filters.sort }),
        },
      }),
      transformResponse: (raw: BackendPageResult<BackendFormTemplate>): FormTemplatesPageResult => ({
        rows: raw.data.map(toFrontendTemplate),
        page: raw.page,
        totalPages: raw.totalPages,
        total: raw.total,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.rows.map((f) => ({ type: 'FormTemplate' as const, id: f.id })),
              { type: 'FormTemplate' as const, id: 'LIST' },
            ]
          : [{ type: 'FormTemplate' as const, id: 'LIST' }],
    }),

    getFormTemplateStats: build.query<FormTemplateStats, void>({
      query: () => 'form-templates/stats',
      providesTags: [{ type: 'FormTemplate' as const, id: 'LIST' }],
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

    // Deep-copies a template (and every field, with conditional-visibility
    // links remapped onto the copies) server-side in one transaction — see
    // FormTemplateService.duplicate (backend). Always lands as a DRAFT named
    // "Copy of {name}"; the backend derives the name itself, so this takes
    // no body beyond the source id.
    duplicateFormTemplate: build.mutation<FormTemplate, string>({
      query: (formId) => ({
        url: `form-templates/${formId}/duplicate`,
        method: 'POST',
      }),
      transformResponse: (raw: BackendFormTemplate) => toFrontendTemplate(raw),
      invalidatesTags: [{ type: 'FormTemplate', id: 'LIST' }],
    }),

    // Soft delete (deletedAt set server-side) — only DRAFT/ARCHIVED forms;
    // a PUBLISHED one answers 409 FORM_TEMPLATE_PUBLISHED.
    deleteFormTemplate: build.mutation<void, string>({
      query: (formId) => ({
        url: `form-templates/${formId}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_r, _e, formId) => [
        { type: 'FormTemplate', id: formId },
        { type: 'FormTemplate', id: 'LIST' },
      ],
    }),

    // Renames a template and/or reassigns it to a different product —
    // deliberately separate from updateFormAppearance/addField/updateField
    // (those edit what's inside the form; this edits the form's own name/
    // product). Reassigning product clears every field's dataRequirementIds/
    // requirementCodes server-side (FormTemplateService.updateSettings) since
    // those links are only meaningful against the product they were
    // originally seeded from.
    updateFormSettings: build.mutation<FormTemplate, UpdateFormSettingsArgs>({
      query: ({ formId, name, productId }) => ({
        url: `form-templates/${formId}/settings`,
        method: 'PATCH',
        body: {
          ...(name !== undefined && { name }),
          ...(productId !== undefined && { productId }),
        },
      }),
      transformResponse: (raw: BackendFormTemplate) => toFrontendTemplate(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'FormTemplate', id: arg.formId },
        { type: 'FormTemplate', id: 'LIST' },
      ],
    }),

    addField: build.mutation<FormTemplate, AddFieldArgs>({
      query: ({
        formId,
        type,
        label,
        placeholder,
        helpText,
        required,
        options,
        optionColSpans,
        dependsOnFieldId,
        dependsOnValue,
        colSpan,
        dataRequirementIds,
        requirementCodes,
        pageBreak,
        textAlign,
        fontSize,
        fontFamily,
        fontBold,
        fontItalic,
        fontUnderline,
        defaultOption,
        minValue,
        maxValue,
        minLength,
        maxLength,
        countryCode,
        optionImageUrls,
        optionValues,
        maxFileSizeMb,
      }) => ({
        url: `form-templates/${formId}/fields`,
        method: 'POST',
        body: {
          type,
          ...(label !== undefined && { label }),
          ...(placeholder !== undefined && { placeholder }),
          ...(helpText !== undefined && { helpText }),
          ...(required !== undefined && { required }),
          ...(options !== undefined && { options }),
          ...(optionColSpans !== undefined && { optionColSpans }),
          ...(dependsOnFieldId !== undefined && { dependsOnFieldId }),
          ...(dependsOnValue !== undefined && { dependsOnValue }),
          ...(colSpan !== undefined && { colSpan }),
          ...(dataRequirementIds !== undefined && { dataRequirementIds }),
          ...(requirementCodes !== undefined && { requirementCodes }),
          ...(pageBreak !== undefined && { pageBreak }),
          ...(textAlign !== undefined && { textAlign }),
          ...(fontSize !== undefined && { fontSize }),
          ...(fontFamily !== undefined && { fontFamily }),
          ...(fontBold !== undefined && { fontBold }),
          ...(fontItalic !== undefined && { fontItalic }),
          ...(fontUnderline !== undefined && { fontUnderline }),
          ...(defaultOption !== undefined && { defaultOption }),
          ...(minValue !== undefined && { minValue }),
          ...(maxValue !== undefined && { maxValue }),
          ...(minLength !== undefined && { minLength }),
          ...(maxLength !== undefined && { maxLength }),
          ...(countryCode !== undefined && { countryCode }),
          ...(optionImageUrls !== undefined && { optionImageUrls }),
          ...(optionValues !== undefined && { optionValues }),
          ...(maxFileSizeMb !== undefined && { maxFileSizeMb }),
        },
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
      // Paginated getFormTemplates has no single well-known cache key to
      // optimistically patch any more (it varies by page) — invalidatesTags'
      // refetch of the currently-viewed page is the update path now.
      invalidatesTags: (_r, _e, arg) => [
        { type: 'FormTemplate', id: arg.formId },
        { type: 'FormTemplate', id: 'LIST' },
      ],
    }),

    deleteField: build.mutation<FormTemplate, DeleteFieldArgs>({
      query: ({ formId, fieldId }) => ({
        url: `form-templates/${formId}/fields/${fieldId}`,
        method: 'DELETE',
      }),
      transformResponse: (raw: BackendFormTemplate) => toFrontendTemplate(raw),
      invalidatesTags: (_r, _e, arg) => [{ type: 'FormTemplate', id: arg.formId }],
    }),

    reorderFields: build.mutation<FormTemplate, ReorderFieldsArgs>({
      query: ({ formId, positions }) => ({
        url: `form-templates/${formId}/fields/reorder`,
        method: 'PATCH',
        body: { fields: positions },
      }),
      transformResponse: (raw: BackendFormTemplate) => toFrontendTemplate(raw),
      invalidatesTags: (_r, _e, arg) => [{ type: 'FormTemplate', id: arg.formId }],
    }),

    setFormStatus: build.mutation<FormTemplate, SetStatusArgs>({
      query: ({ formId, status }) => ({
        url: `form-templates/${formId}/status`,
        method: 'PATCH',
        body: { status: status.toUpperCase() },
      }),
      transformResponse: (raw: BackendFormTemplate) => toFrontendTemplate(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'FormTemplate', id: arg.formId },
        { type: 'FormTemplate', id: 'LIST' },
      ],
    }),

    updateFormAppearance: build.mutation<FormTemplate, UpdateFormAppearanceArgs>({
      query: ({ formId, ...patch }) => ({
        url: `form-templates/${formId}/appearance`,
        method: 'PATCH',
        body: patch,
      }),
      transformResponse: (raw: BackendFormTemplate) => toFrontendTemplate(raw),
      invalidatesTags: (_r, _e, arg) => [
        { type: 'FormTemplate', id: arg.formId },
        { type: 'FormTemplate', id: 'LIST' },
      ],
    }),

    // Example image for an Image upload document — stored publicly (shown
    // to respondents via the "i" button); returns its /uploads path.
    uploadFormExampleImage: build.mutation<{ url: string }, File>({
      query: (file) => {
        const body = new FormData();
        body.append('file', file);
        return { url: 'uploads/form-example', method: 'POST', body };
      },
    }),

    // A respondent's image for an Image upload field, uploaded by staff
    // (internal onboarding wizard / edit response). Stored privately.
    uploadFormImage: build.mutation<StoredFormImage, { file: File; fieldId: string }>({
      query: ({ file, fieldId }) => {
        const body = new FormData();
        body.append('fieldId', fieldId);
        body.append('file', file);
        return { url: 'form-uploads', method: 'POST', body };
      },
    }),

    getProductDataRequirements: build.query<DataRequirement[], string>({
      query: (productBackendId) => `products/${productBackendId}/data-requirements`,
      transformResponse: (raw: BackendDataRequirement[]) => raw.map(toFrontendDataRequirement),
      providesTags: (_r, _e, productBackendId) => [
        { type: 'Feature' as const, id: `dr-${productBackendId}` },
      ],
    }),

    getFormTemplateByProduct: build.query<FormTemplate | null, string>({
      query: (productId) =>
        `onboarding/form-templates?productId=${encodeURIComponent(productId)}&status=PUBLISHED`,
      transformResponse: (raw: BackendOnboardingFormTemplate[], _meta, productId) =>
        raw.length > 0 ? toFrontendTemplateFromOnboarding(raw[0]!, productId) : null,
      providesTags: (_r, _e, productId) => [
        { type: 'FormTemplate' as const, id: `product-${productId}` },
        { type: 'FormTemplate' as const, id: 'LIST' },
      ],
    }),

    /**
     * Same lookup as getFormTemplateByProduct, batched across every selected
     * product in one query — lets the onboarding Forms step render every
     * product's fields as one combined form instead of fetching (and gating
     * rendering on) them one at a time.
     */
    getFormTemplatesByProducts: build.query<ProductFormTemplateResult[], string[]>({
      queryFn: async (productIds, _api, _extra, fetchWithBQ) => {
        const results: ProductFormTemplateResult[] = [];
        for (const productId of productIds) {
          const result = await fetchWithBQ(
            `onboarding/form-templates?productId=${encodeURIComponent(productId)}&status=PUBLISHED`,
          );
          if (result.error) {
            results.push({ productId, template: null, error: true });
            continue;
          }
          const raw = result.data as BackendOnboardingFormTemplate[];
          results.push({
            productId,
            template: raw.length > 0 ? toFrontendTemplateFromOnboarding(raw[0]!, productId) : null,
            error: false,
          });
        }
        return { data: results };
      },
      providesTags: (_r, _e, productIds) => [
        ...productIds.map((id) => ({ type: 'FormTemplate' as const, id: `product-${id}` })),
        { type: 'FormTemplate' as const, id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useGetFormTemplatesQuery,
  useGetFormTemplateStatsQuery,
  useGetFormTemplateQuery,
  useCreateFormTemplateMutation,
  useDuplicateFormTemplateMutation,
  useDeleteFormTemplateMutation,
  useUpdateFormSettingsMutation,
  useAddFieldMutation,
  useUpdateFieldMutation,
  useDeleteFieldMutation,
  useReorderFieldsMutation,
  useSetFormStatusMutation,
  useUpdateFormAppearanceMutation,
  useUploadFormExampleImageMutation,
  useUploadFormImageMutation,
  useGetProductDataRequirementsQuery,
  useGetFormTemplateByProductQuery,
  useGetFormTemplatesByProductsQuery,
} = formBuilderApi;

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

async function readError(res: Response, fallback: string): Promise<Error> {
  const body = (await res.json().catch(() => null)) as { message?: string | string[] } | null;
  const message = Array.isArray(body?.message) ? body.message[0] : body?.message;
  return new Error(message ?? fallback);
}

/**
 * The public registration page's image upload — no session, so it goes
 * straight to the unauthenticated, throttled `external/form-uploads` route
 * (published forms only) instead of through RTK Query's Bearer header.
 */
export async function uploadExternalFormImage(file: File, fieldId: string): Promise<StoredFormImage> {
  const body = new FormData();
  body.append('fieldId', fieldId);
  body.append('file', file);
  const res = await fetch(`${API_BASE}/external/form-uploads`, { method: 'POST', body });
  if (!res.ok) throw await readError(res, `Upload failed (${res.status})`);
  const envelope = (await res.json()) as { data: StoredFormImage };
  return envelope.data;
}

/**
 * Loads a privately stored form image for staff to view. Caller supplies the
 * access token (from `selectAccessToken`) — same pattern as
 * `downloadInvoicePdf`, since a raw binary response sits outside RTK Query.
 */
export async function fetchFormImage(accessToken: string | null, imageId: string): Promise<Blob> {
  const res = await fetch(`${API_BASE}/form-uploads/${encodeURIComponent(imageId)}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (!res.ok) throw await readError(res, `Could not load image (${res.status})`);
  return res.blob();
}

/**
 * An example image's public URL. Stored as a `/uploads/...` path on the API
 * host, which differs from this app's own host when `VITE_API_BASE_URL` is
 * absolute (UAT/production) — resolved against the API base, not the page.
 */
export function formExampleImageSrc(path: string): string {
  return new URL(path, new URL(API_BASE, window.location.href)).toString();
}
