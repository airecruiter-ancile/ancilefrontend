# INT Standards — React / TypeScript

_Always-on rules the agent reads on every session in this repo, per INT SDD §15. These apply on top of `.ai-context/constitution.md`; nothing here weakens the constitution._

---

## Language & tooling

- TypeScript `strict: true`. No `any` in application code — use `unknown` and narrow, or model the type properly. `any` in a `.d.ts` shim for an untyped third-party dep is the only allowed use, and it needs a `// TODO: type <lib>` comment.
- Prefer `type` for object shapes and unions; prefer `interface` for public component-prop contracts that consumers might augment.
- No `enum` — use `as const` maps and derived string literal types.
- Node built-ins only via the `node:` prefix (`import path from 'node:path'`).
- ES modules only. No CommonJS. Named exports preferred; default exports only for React page components.

## React

- Function components with hooks. No class components. Ever.
- Every component file exports exactly one component (plus its Props type if exported).
- Props types are named `<ComponentName>Props` and colocated in the same file, above the component.
- No inline anonymous handlers passed to memoised children — extract with `useCallback` when the child is `React.memo`.
- Suspense boundaries at every route-level `React.lazy` — never bare.
- Never call hooks inside conditionals, loops, or nested functions.
- Error boundaries wrap every top-level feature route.

## State (constitution reinforcement)

- Redux Toolkit only for cross-page client state. No Zustand, no Jotai, no Context for anything beyond theme/i18n.
- RTK Query for all server state. If you're about to write `useEffect(() => fetch(...))`, stop — you want `injectEndpoints`.
- Slice files: `<feature>Slice.ts`. Selectors: `<feature>Selectors.ts` or colocated in the slice file with `create<Feature>Selector` names.
- Never write directly to store state from a component. Always dispatch.
- Selectors that derive computed values use `createSelector` for memoisation.

## Routing

- React Router v6+. Route tree declared in `src/app/router.tsx`.
- Every top-level route uses `React.lazy` + `<Suspense fallback={<RouteFallback />}>`.
- Route params are typed via generics on `useParams<{ clientId: string }>()`.
- No route without an RBAC decision made explicit in `router.tsx` — even if the decision is "public within the authenticated shell."

## Forms

- React Hook Form + Zod resolvers. `useForm({ resolver: zodResolver(schema) })`.
- Zod schema lives in `<feature>/schemas.ts`. Never re-declare validation in the component.
- Form state never enters Redux.
- Every form has a keyboard-submit path (Enter) and a keyboard-cancel path (Escape when in a Dialog).

## Styling

- Tailwind utility-first. No CSS files per component; no CSS modules; no styled-components; no emotion.
- Design tokens (colours, radii, spacing) live in `tailwind.config.js` + CSS variables in `src/index.css`. Do not hardcode hex colours in components.
- shadcn/ui primitives go in `src/components/ui/`. Composite / domain components go in `src/components/` (shared across features) or `src/features/<f>/components/` (feature-local).
- `cn()` from `src/lib/utils.ts` for conditional class merging. Never string-concat classes.

## Data display

- Money: always `formatCurrency` from `src/lib/format.ts`. Never inline `Intl.NumberFormat`.
- Dates: `date-fns` via `formatDate` in `src/lib/format.ts`. Never `toLocaleDateString` directly.
- Tables: use the shared `<DataTable />` for anything list-like. Ad-hoc `<table>` markup is a Gate 2 flag.
- Empty states: `<EmptyState />` component with an actionable next step, not a bare "No data."

## Error handling

- Component-render errors: caught by feature-level error boundaries.
- Query errors: rendered inline in the surface the query feeds, with a retry action. Never a global toast for a route's own data fetch.
- Mutation errors: destructive-toast + form-level inline error. Never eat the error silently.
- Validation errors: shown at the field, not in a summary block.

## Testing

- Test framework: Vitest (to be added). React Testing Library for components. `msw` only in tests (not in the app runtime — app uses `fakeBaseQuery`).
- Test file colocated with source: `<Component>.test.tsx`.
- No snapshot tests for logic. Snapshot tests are fine for pure-render presentational components with zero conditional branches.
- Test IDs use `data-testid`; never target by class name or by copy string.

## Accessibility

- Every interactive element is a real button/link, not a `<div onClick>`.
- Every form control has an associated `<Label>`.
- Every modal traps focus (Radix Dialog does this — do not build your own).
- Every icon-only button has an `aria-label`.
- No colour-only status indication — always pair colour with an icon or text.

## Guardrails against common agent failure modes

- **Do not suggest a third-party package for something the standard library or an existing dep already handles.** OTP generation, date math (use `date-fns`, already installed), UUIDs (use `crypto.randomUUID`), currency formatting (`Intl.NumberFormat` via `formatCurrency`) — these have canonical answers here.
- **Do not import from `@radix-ui/*` directly in feature code.** Wrap through `src/components/ui/`.
- **Do not create a new npm dependency without a one-line justification in the PR description.**
- **Do not log PII or Stripe payment identifiers at any level, including debug.**
- **Do not add `console.log` to shipped code.** Use the (to-be-added) `logger` shim.
