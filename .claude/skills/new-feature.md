---
description: Scaffold a new frontend feature — creates the spec file, wires the feature directory structure, and adds a Draft entry to status.md. Use at the start of any new spec.
allowed-tools: Glob, Grep, Read, Write, Edit, Bash(npx tsc --noEmit*)
---

Scaffold a new frontend feature for the Ancile BM project.

## Inputs needed (ask if not provided)

- **Feature name** — human-readable (e.g. "Client Detail Tabs")
- **Spec ID** — kebab-case slug (e.g. `client-detail-tabs`)
- **BRD reference** — which BRD-NNN entry this implements
- **Route** — the React Router path (e.g. `/clients/:id`)

## Steps

1. **Check for conflicts** — search `.ai-context/status.md` to confirm no existing spec covers this scope.

2. **Create the feature directory structure:**
   ```
   src/features/<spec-id>/
     <FeaturePage>.tsx       ← skeleton page with PageHeader + DataTable or layout
     api.ts                  ← baseApi.injectEndpoints() with stub query
     components/             ← (empty, for domain-specific components)
   ```

3. **Skeleton page template** (always start with this pattern):
   ```tsx
   import { TableEmpty, TableError } from '@/components/TableStates';
   import { DataTable } from '@/components/DataTable';
   import { PageHeader } from '@/components/PageHeader';

   export function <Name>Page() {
     const { data = [], isLoading, isError, refetch } = useGet<Name>Query();

     return (
       <div>
         <PageHeader
           title="<Title>"
           description="<Description>"
           breadcrumbs={[{ label: 'Dashboard', href: '/' }, { label: '<Title>' }]}
         />
         <DataTable
           data={data}
           columns={[]}
           isLoading={isLoading}
           isError={isError}
           errorState={<TableError entity="<entity>" onRetry={refetch} />}
           emptyState={<TableEmpty entity="<entity>" onRetry={refetch} />}
         />
       </div>
     );
   }
   ```

4. **Create the spec file** at `.ai-context/specs/<spec-id>.spec.md` following the spec-writer agent format.

5. **Add to status.md** Active Specs table:
   ```
   | <spec-id> | <Title> | Draft (v0.1) | Frontend TL | 2026-MM-DD | Spec in progress |
   ```

6. **Run TypeScript check** — confirm the skeleton compiles clean.

7. Output: "Feature scaffolded. Spec at `.ai-context/specs/<spec-id>.spec.md`. Start implementing when spec is approved."
