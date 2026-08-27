# Form Builder — Backend Integration Plan

## Goal
Replace in-memory mock data in `src/features/formBuilder/api.ts` with real NestJS + Prisma backend endpoints. The UI is fully built; only the data layer changes.

---

## Backend changes (`ancilebackend`)

### 1. Prisma schema (`prisma/schema.prisma`)

Add two enums and two models. Add relation to `Product`.

**Enums:**
```prisma
enum FormTemplateStatus {
  DRAFT     @map("draft")
  PUBLISHED @map("published")
  ARCHIVED  @map("archived")
  @@map("form_template_status")
}

enum FormFieldType {
  TEXT        @map("text")
  NUMBER      @map("number")
  EMAIL       @map("email")
  PHONE       @map("phone")
  DATE        @map("date")
  DROPDOWN    @map("dropdown")
  MULTISELECT @map("multiselect")
  CHECKBOX    @map("checkbox")
  TEXTAREA    @map("textarea")
  FILE        @map("file")
  @@map("form_field_type")
}
```

**Models:**
```prisma
model FormTemplate {
  id              String             @id @default(uuid())
  formTemplateId  Int                @unique @default(autoincrement()) @map("form_template_id")
  name            String
  productId       Int                @map("product_id")
  product         Product            @relation(fields: [productId], references: [productId])
  version         String             @default("v1.0")
  status          FormTemplateStatus @default(DRAFT)
  submissionCount Int                @default(0) @map("submission_count")
  createdAt       DateTime           @default(now()) @map("created_at")
  updatedAt       DateTime           @updatedAt @map("updated_at")
  deletedAt       DateTime?          @map("deleted_at")
  fields          FormField[]
  @@map("form_template")
}

model FormField {
  id          String        @id @default(uuid())
  formFieldId Int           @unique @default(autoincrement()) @map("form_field_id")
  templateId  Int           @map("template_id")
  template    FormTemplate  @relation(fields: [templateId], references: [formTemplateId])
  type        FormFieldType
  label       String
  placeholder String?
  helpText    String?       @map("help_text")
  required    Boolean       @default(false)
  options     String[]
  fieldOrder  Int           @default(0) @map("field_order")
  createdAt   DateTime      @default(now()) @map("created_at")
  updatedAt   DateTime      @updatedAt @map("updated_at")
  @@map("form_field")
}
```

Add to `Product` model:
```prisma
  formTemplates   FormTemplate[]
```

Run: `npx prisma migrate dev --name add_form_templates`

---

### 2. NestJS module: `src/modules/form-templates/`

#### DTOs

**`dto/create-form-template.dto.ts`**
- `name: string` (min 3)
- `productId: string` (UUID of product)

**`dto/add-field.dto.ts`**
- `type: FormFieldType` (enum)

**`dto/update-field.dto.ts`**
- All optional: `label`, `placeholder`, `helpText`, `required`, `options`

**`dto/set-status.dto.ts`**
- `status: FormTemplateStatus`

#### Repository (`form-template.repository.ts`)
Prisma queries, always including `fields` (ordered by `fieldOrder`) and `product { id, name, productCode }`.

- `findAll()` — all non-deleted templates with fields + product
- `findById(id)` — single template with fields + product
- `create(data)` — create template
- `update(id, data)` — update fields (name, version, status)
- `addField(templateId, fieldData)` — create FormField, set `fieldOrder` = current max + 1
- `updateField(fieldId, patch)` — partial update on FormField
- `deleteField(fieldId)` — delete FormField

#### Service (`form-template.service.ts`)
Business logic:

- `getAll()` → repository.findAll()
- `getById(id)` → repository.findById(id), throws NotFoundException
- `create(dto)` → look up product by UUID, repository.create(...)
- `setStatus(id, status)` → if status = PUBLISHED, bump minor version before saving
- `addField(id, dto)` → repository.addField(...)
- `updateField(id, fieldId, dto)` → repository.updateField(...)
- `deleteField(id, fieldId)` → repository.deleteField(...), return updated template

Version bumping: `"v1.2"` → `"v1.3"` on every publish.

#### Controller (`form-template.controller.ts`)
All endpoints under `/v1/form-templates`, guarded by `JwtAuthGuard`.

| Method | Path | Handler |
|--------|------|---------|
| GET    | `/form-templates` | `getAll()` |
| POST   | `/form-templates` | `create(dto)` |
| GET    | `/form-templates/:id` | `getById(id)` |
| PATCH  | `/form-templates/:id/status` | `setStatus(id, dto)` |
| POST   | `/form-templates/:id/fields` | `addField(id, dto)` |
| PATCH  | `/form-templates/:id/fields/:fieldId` | `updateField(id, fieldId, dto)` |
| DELETE | `/form-templates/:id/fields/:fieldId` | `deleteField(id, fieldId)` |

All return the full updated `FormTemplate` with fields. Use `@ResponseMessage()` on each.

#### Module (`form-template.module.ts`)
- Imports: `PrismaModule`
- Provides: `FormTemplateRepository`, `FormTemplateService`
- Controllers: `FormTemplateController`

---

### 3. AppModule
Import `FormTemplateModule` in `src/app.module.ts`.

---

## Frontend changes (`ancilefrontend`)

### 1. `src/types/domain.ts`
Add `backendId: string` to `Product` interface — the backend UUID, needed to create form templates.

### 2. `src/features/products/api.ts`
In `toFrontendProduct`, add:
```typescript
backendId: raw.id,  // the backend UUID
```

### 3. `src/features/formBuilder/api.ts`
Replace all `queryFn` (mock) implementations with real `query:` / `mutation:` calls.

**Backend → Frontend mapping** (in `transformResponse`):
- `status`: already lowercase from Prisma enum mapping
- `productId`: derive from included `product.productCode` using a local map  
  (`AI_RECRUITMENT` → `'ai-recruitment'`, etc.)
- `productName`: from `product.name`
- `fields`: map each `FormField`, sorting by `fieldOrder`; strip backend-only fields

Remove imports of `mockDb` and `withLatency`. Remove `bumpVersion` helper (backend does it).

Endpoint mapping:
| Frontend hook | HTTP call |
|---|---|
| `useGetFormTemplatesQuery` | `GET /form-templates` |
| `useGetFormTemplateQuery(id)` | `GET /form-templates/:id` |
| `useCreateFormTemplateMutation` | `POST /form-templates` body: `{ name, productId: product.backendId }` |
| `useAddFieldMutation` | `POST /form-templates/:id/fields` body: `{ type }` |
| `useUpdateFieldMutation` | `PATCH /form-templates/:id/fields/:fieldId` body: patch |
| `useDeleteFieldMutation` | `DELETE /form-templates/:id/fields/:fieldId` |
| `useSetFormStatusMutation` | `PATCH /form-templates/:id/status` body: `{ status }` |

### 4. `src/features/formBuilder/NewFormDialog.tsx`
Change `CreateFormArgs.productId` from `ProductId` to `string` (backend UUID). Use `product.backendId` when building the create call.

---

## Response shape
Backend returns (after `baseQueryWithEnvelopeUnwrap` strips the outer envelope):
```json
{
  "id": "uuid",
  "name": "AI Recruitment Onboarding",
  "product": { "id": "uuid", "name": "AI-Based Recruitment", "productCode": "AI_RECRUITMENT" },
  "version": "v1.2",
  "status": "published",
  "submissionCount": 142,
  "updatedAt": "2026-08-27T...",
  "fields": [
    { "id": "uuid", "type": "text", "label": "Operating Regions", "placeholder": "...", "helpText": null, "required": true, "options": [], "fieldOrder": 0 }
  ]
}
```
