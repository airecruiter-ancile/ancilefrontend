# Architecture — Ancile Business Manager (Frontend)

_Living document. Updated whenever a plan introduces a new integration, data store, or significant decision (INT SDD §22). If this doc is stale, do not trust it — fix it in the same PR that made it stale._

---

## High-level shape

React 18 SPA. Vite bundler. TypeScript throughout. Redux Toolkit + RTK Query for state and data fetching. Tailwind CSS + shadcn/ui for presentation. **lucide-react** for all icons. React Router for navigation. React Hook Form + Zod for forms.

### Technology constraints (must be followed on every task)

| Concern | Mandated choice | Forbidden alternatives |
|---|---|---|
| Icons | **lucide-react only** | react-icons, heroicons, phosphor, @tabler, inline SVG per-icon, font-awesome |
| UI primitives | **shadcn/ui + Radix** | antd, @mui/*, chakra, react-bootstrap |
| State (cross-page) | **Redux Toolkit** | Zustand, Jotai, MobX, bare Context |
| Data fetching | **RTK Query** | direct fetch, axios in components, useEffect+fetch |
| Forms | **React Hook Form + Zod** | hand-rolled state, Formik, other form libs |
| Typography | **Typography system** — see `src/index.css` `@layer components` and `memory/typography_system.md` for the canonical CSS utility classes (`.page-title`, `.kpi-value`, `.detail-label`, etc.) derived from `Ancile_BM_Prototype_V2.html` |

> **The HTML prototype** (`C:/Users/Raunok_Mukherjee/Downloads/Ancile_BM_Prototype_V2.html`) is the **design source of truth** for every page layout, typography size, and component structure. Read it before implementing any page or section.

```
┌─────────────────────────────────────────────────────────────────┐
│                         Browser                                 │
│                                                                 │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │ React app                                                 │  │
│  │                                                           │  │
│  │  ┌─────────────┐   ┌──────────────┐   ┌──────────────┐   │  │
│  │  │  Routing    │   │   Redux      │   │  RTK Query   │   │  │
│  │  │  (React     │   │   store      │◄──┤  slices per  │   │  │
│  │  │  Router)    │   │              │   │  feature     │   │  │
│  │  └─────┬───────┘   └──────┬───────┘   └──────┬───────┘   │  │
│  │        │                  │                  │           │  │
│  │        ▼                  ▼                  ▼           │  │
│  │  ┌─────────────────────────────────────────────────┐     │  │
│  │  │  Feature modules under src/features/*           │     │  │
│  │  │  (auth, clients, subscriptions, billing, ...)   │     │  │
│  │  └─────────────────────────────────────────────────┘     │  │
│  │                                                           │  │
│  └─────────────────────────────────┬─────────────────────────┘  │
│                                    │                            │
│                    (fakeBaseQuery in Phase 1)                   │
└────────────────────────────────────┼────────────────────────────┘
                                     │
                     ┌───────────────┴──────────────┐
                     │   BM Backend REST API        │  ← Phase 2 swap-in
                     │   (fetchBaseQuery target)    │
                     └──────────────────────────────┘
```

## Repository layout

```
ancilefrontend/
├── .ai-context/              ← SDD workspace (see project_context.md)
├── .agent/                   ← Agent rules + workflows
├── public/                   ← Static assets served as-is
├── src/
│   ├── main.tsx              ← Entry — mounts <App />
│   ├── App.tsx               ← Providers wrapper (Router + Redux)
│   ├── index.css             ← Tailwind + CSS variables
│   ├── app/
│   │   ├── store.ts          ← Redux store composition
│   │   ├── hooks.ts          ← Typed useAppDispatch / useAppSelector
│   │   ├── router.tsx        ← Route tree (React.lazy per feature)
│   │   ├── providers.tsx     ← <Provider store>, <Router>, ...
│   │   └── layout/
│   │       ├── AppShell.tsx  ← Sidebar + topbar frame
│   │       ├── Sidebar.tsx
│   │       └── TopBar.tsx
│   ├── features/             ← One folder per BM module
│   │   ├── auth/             ← Session slice, permission selectors
│   │   ├── ui/               ← UI-only state (sidebar collapse)
│   │   ├── dashboard/
│   │   ├── clients/
│   │   ├── subscriptions/
│   │   ├── products/
│   │   └── usage/
│   ├── components/
│   │   ├── ui/               ← shadcn primitives (button, card, ...)
│   │   ├── PageHeader.tsx
│   │   ├── StatCard.tsx
│   │   ├── StatusBadge.tsx
│   │   ├── DataTable.tsx
│   │   └── EmptyState.tsx
│   ├── lib/
│   │   ├── utils.ts          ← cn(), general helpers
│   │   ├── format.ts         ← Money, date, percent formatters
│   │   └── api/
│   │       ├── baseApi.ts    ← RTK Query root API + fakeBaseQuery
│   │       └── mockDb.ts     ← In-memory seed data
│   └── types/
│       └── domain.ts         ← Shared domain types (Client, Subscription, ...)
├── index.html
├── vite.config.ts
├── tailwind.config.js
├── postcss.config.js
├── components.json           ← shadcn/ui config
├── tsconfig.json (+ .app + .node)
└── package.json
```

## State architecture

- **Server state** — RTK Query. One `baseApi` in `src/lib/api/baseApi.ts`, extended per feature via `injectEndpoints`. Cache tags: `Client`, `Subscription`, `Product`, `Plan`, `Package`, `Usage`, `ClientUser`, `BmUser`, `Role`, `AuditLog`, `Notification`.
- **Client state** — Redux slices for cross-page state (`auth`, `ui`). Feature-local ephemeral state stays in components.
- **Form state** — React Hook Form. Never in Redux.
- **URL state** — Query params for filters/pagination via React Router `useSearchParams`. Never mirrored into Redux.

### Cache tag conventions

Every RTK Query endpoint declares `providesTags` (queries) or `invalidatesTags` (mutations) using the tags above. List queries use `{ type, id: 'LIST' }`; detail queries use `{ type, id }`. Mutations invalidate the minimum set — no global cache blast.

## Routing

Top-level routes are lazy-loaded and rendered inside `<AppShell />`:

| Path                             | Feature                                   | RBAC module           |
|----------------------------------|-------------------------------------------|-----------------------|
| `/`                              | Dashboard                                 | (all authenticated)   |
| `/clients`                       | Clients list                              | `customer_management` |
| `/clients/:clientId`             | Client 360° detail                        | `customer_management` |
| `/subscriptions`                 | Subscriptions list                        | `subscriptions`       |
| `/products`                      | Products catalogue                        | `products_plans`      |
| `/usage`                         | Usage + entitlements                      | `usage_entitlements`  |

Routes to be added in later specs (out of scope for Option 2 build): `/billing`, `/users`, `/staff`, `/roles`, `/notifications`, `/audit`, `/integrations`. (This list has drifted from `router.tsx`, which is the source of truth for what's actually live — most of these already exist. `/onboarding` — the creation wizard — and `/onboarding-requests` — the list landing page added 2026-09-08, gated `customer:view` — are both live; see `onboarding-internal.spec.md`.)

RBAC guarding is handled at the route element via `<RequirePermission />` wrapping the lazy component. Unauthorized users see a permission-denied panel — never a blank page or a redirect loop.

## Auth (frontend contract)

In Phase 1 the auth slice is stubbed with a fixed Super Admin session so screens render. When real SSO lands (Phase 2):

- The login route redirects to Microsoft (OIDC authorisation code + PKCE)
- The callback route validates the token, looks up the BM user record, hydrates the `auth` slice with `{ userId, displayName, email, roles[], permissions[] }`
- Token is stored in memory only — no localStorage, no cookies from the frontend
- Silent token refresh via `msal-browser` acquireTokenSilent

## API contract shape (Phase 2)

`fetchBaseQuery({ baseUrl: import.meta.env.VITE_API_BASE_URL, prepareHeaders: attaches Authorization: Bearer <token> })`. Endpoints match the REST resources implied by BRD §15. This will be documented in an ADR at Phase 2 kickoff.

## Decisions in force

- **ADR-0001** — Redux Toolkit + RTK Query (see constitution.md; documented here rather than a separate ADR because it's constitution-level)
- **ADR-0002** — shadcn/ui + Tailwind for presentation (constitution-level)
- **ADR-0003** — `fakeBaseQuery` for Phase 1 mocking, not MSW (rationale: simpler wiring; RTK Query cache semantics identical when swapped to `fetchBaseQuery`; no service-worker dev overhead)

Standalone ADRs land in `.ai-context/decisions/ADR-NNNN-*.md` from the first architecturally significant plan onward.

## Integrations (external systems)

| Integration        | Direction    | Data                                     | How BM frontend uses it                |
|--------------------|--------------|------------------------------------------|----------------------------------------|
| BM Backend REST    | Frontend ↔   | All domain resources                     | RTK Query endpoints                    |
| Microsoft Entra ID | Frontend →   | OIDC token, user identity                | SSO redirect + token acquisition       |
| Stripe             | Displayed    | Payment lifecycle status (via BM backend)| Read-only rendering of subscription state |
| ATS                | Displayed    | Usage events (via BM backend aggregation)| Read-only rendering                    |
| Funnel             | Not consumed | —                                        | Not called from BM frontend            |
| First Advantage    | **NEVER**    | —                                        | Not connected; will not appear here    |
