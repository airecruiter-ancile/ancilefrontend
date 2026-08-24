# Project Constitution — Ancile Business Manager (BM)

_Owner: Tech Lead / Architect · Version 1.0 · 2026-08-21_

Non-negotiable rules that apply to every feature in the Business Manager frontend. Amendments require a change request reviewed under the same rigor as any spec (per INT SDD §8).

---

## Testing Discipline

- Test-first is mandatory for every hook, slice, and reducer that carries business logic (RBAC evaluation, subscription state transitions, entitlement calculation). No exceptions for "obvious" cases.
- Component tests for every page-level component and every form. React Testing Library. No snapshot-only tests for logic-bearing components.
- Minimum 80% line coverage for `src/features/rbac/`, `src/features/subscriptions/`, `src/features/billing/`, `src/features/usage/`. 60% elsewhere. Coverage is a floor, not a target to write to.
- E2E tests (Playwright, added in phase 2) required for both onboarding paths (internal + self-service) end-to-end, and for the Stripe payment happy + failure paths.

## Security Posture

- No PII (client contact name, email, phone, address, payment instrument, government ID) is ever logged at any level, including debug. Redact before any `console.*` or telemetry call.
- **Client data never appears in any BM URL segment** other than opaque IDs. Company names, emails, phone numbers must never appear in query strings, path params, or referrer headers.
- **Clients never access BM.** Any route or component that would render the BM shell must sit behind an internal-staff auth guard. Attempts to render client-facing views inside BM are a review rejection, not a fix-later comment.
- Microsoft SSO (OIDC over OAuth 2.0) is the only authentication method for BM users. No local password fallback, no "forgot password" flow. MFA is enforced at Entra ID, never in this codebase.
- BM user record must exist server-side before first SSO login is accepted — the frontend never auto-provisions.
- Card details never touch BM. Stripe Elements / Stripe-hosted pages only. Direct card fields in any BM form is a Gate 2 rejection.
- Secrets (Stripe publishable keys, API base URLs) come from environment variables loaded through `import.meta.env`. Never hardcoded, never committed. Only `VITE_PUBLIC_*` variables ship to the browser bundle.
- Every external integration boundary (Stripe webhooks displayed in UI, ATS usage events, Funnel status) is treated as untrusted input: validate with Zod schemas at the boundary, not after propagation.

## Architectural Constraints

- **State management: Redux Toolkit only.** No second state library ("just for this one feature") — no Zustand, no Jotai, no MobX, no bare Context for cross-page state.
- **Server state: RTK Query.** All data fetching and cache invalidation goes through RTK Query. No direct `fetch` calls in components, no `useEffect(() => fetch(...))`. Ever.
- **Forms: React Hook Form + Zod resolvers.** No hand-rolled form state, no other form library.
- **UI primitives: shadcn/ui + Radix.** Compose from `src/components/ui/*`. No `antd`, `@mui/*`, `chakra`, or `react-bootstrap` — introducing a second component library is a constitution violation, not a preference.
- **Icons: lucide-react only.** No `react-icons`, no inline SVG per-icon.
- **Feature-folder layout.** Each BM module lives under `src/features/<module>/` and owns its own components, hooks, api slice, types, and schemas. Cross-feature imports go through the feature's `index.ts` barrel — no deep imports across features.
- **RBAC is checked declaratively, not imperatively.** UI gates render through a `<Can permission="..." />` wrapper backed by the RBAC selector. Manually reading permissions from the store inside a component is a review rejection.
- **Route-level code splitting.** Every top-level feature route uses `React.lazy`. Adding a new top-level route without lazy loading is a plan-review rejection.
- No new npm dependency without a one-line justification in the PR description. AI-suggested dependencies get extra scrutiny (INT SDD §20).

## Non-Functional Baselines

- Initial JS bundle (gzipped, excluding lazy chunks): < 250 KB. Bundle size is checked in CI.
- Route transitions: no visible blank state longer than 200ms. Use route-level skeleton fallbacks, not spinners.
- Every table with > 100 rows implements server-side pagination and column virtualisation. No client-side sort/filter over > 500 rows.
- All interactive elements are keyboard-reachable and pass axe-core with zero critical violations. Accessibility is a Gate 2 checklist item with the same weight as functional correctness.
- Every long-running action (onboarding activation, subscription pause propagation, bulk user invite) shows optimistic UI + a resolvable failure state — never a silent spinner.

## Versioning Rules

- Frontend follows semver, tagged per release cut. Breaking changes to the RBAC permission enum or the RTK Query cache tag scheme require an ADR and a coordinated backend release.
- The set of RBAC modules and permission actions is a versioned contract shared with the backend — enum lives in `src/features/rbac/permissions.ts`, changes go through ADR.

## What This Constitution Deliberately Does Not Cover

- Backend / API implementation details — separate constitution in the BM backend repo.
- Stripe dunning retry schedule — configured in Stripe Dashboard, not in this codebase (per BRD §11.4).
- First Advantage integration — not connected to BM (BRD §3.2, §15.2).
- ATS internal architecture — BM propagates commercial decisions via API; how ATS acts on them is out of scope for this repo.
