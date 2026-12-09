# CLAUDE.md — Ancile BM Frontend

This repo is developed under **Specification-Driven Development (SDD)**. Before starting any task — every task, not just large ones — read `.ai-context/project_context.md` and `.ai-context/constitution.md`; the constitution is the law. Every non-trivial change follows, in order:

1. **Spec** — check `.ai-context/specs/` for an existing spec covering the area. Write or update one before touching code if none exists or it's out of date. For any UI component/flow, the spec covers: UI states (loading/empty/error/success), the props interface, user actions, and error-handling behavior (what a `400` field error vs a `409` conflict looks like on screen).
2. **Plan** — break the spec into concrete implementation steps (`.ai-context/plans/` for anything substantial): component hierarchy, where state lives (local vs. RTK Query vs. Redux slice), hook interactions.
3. **Tasks** — track those steps as discrete, checkable units of work.
4. **Tests first** — write or update the test(s) that would catch a regression or verify the new behavior *before* writing the implementation that satisfies them. **Known gap:** there is no Vitest/React Testing Library setup in this repo yet — `npm run test` does not exist. Until a test runner is added, treat this step as "write down, in the plan, exactly what a render/interaction test would assert" rather than skipping verification entirely; don't claim a step is done because "it compiles."
5. **Implementation** — write the code that makes the test(s) pass (or, until a runner exists, satisfies the plan's stated assertions — verified by hand: `npm run type-check`, `npm run lint`, and exercising the actual UI).
6. **Documentation update** — reflect any UI/UX or workflow change in `.ai-context/BRD.md` (the "implementation" addendum under the relevant `BRD-NNN` entry, not a new entry, unless it's a genuinely new requirement) and in the spec/plan files touched in steps 1–2.

Do not jump straight to implementation on a nontrivial change. `ancilebackend` follows this identical ordering — see that repo's own `CLAUDE.md`.

## Lightweight workflow for trivial tasks

The SDD process above governs every task that touches business logic, RBAC, billing/Stripe, forms, state management, or any user-facing behavior — that discipline exists because of the compliance and security stakes in `.ai-context/constitution.md` and is not optional for those.

For genuinely trivial, cosmetic, or mechanical changes with no behavior or compliance surface — a typo, a copy/label tweak, a Tailwind class adjustment, a one-line fix to an already-identified bug, a formatting change — skip the constitution/project_context re-read and the full spec/plan/task cycle. Instead:

- **Read only the file(s) named or already known to be the fix location.** Don't open `.ai-context/constitution.md` or `.ai-context/project_context.md` "just in case" for a change with no logic or security surface.
- **Don't run repo-wide searches** (Explore agent, broad `Grep`/`Glob`, codebase re-indexing) unless the fix location isn't already known or the user explicitly asks for one.
- **Keep the response brief** — state what changed and why in a sentence or two; skip headers, options-you-didn't-take, and step-by-step narration for a one-line change.

If it's ambiguous whether a change is "trivial" (e.g., it touches a shared component, a form, or anything under `src/features/rbac|subscriptions|billing`), default to the full SDD process — the cost of skipping it wrongly is much higher than the cost of a spec read.

## Tech stack

- **React 18 + TypeScript**, Vite build/dev server.
- **Tailwind CSS** for all styling — no CSS-in-JS, no separate stylesheets per component. `tailwindcss-animate` for the shadcn/ui-style enter/exit animation utilities.
- **shadcn/ui + Radix primitives** (`src/components/ui/`) — Dialog, Select, Tabs, Tooltip, DropdownMenu, Accordion, Avatar, Progress, Separator, Label. Compose these rather than hand-rolling a primitive that already exists here.
- **lucide-react** for every icon — no other icon library, no inline SVGs for standard icons.
- **Redux Toolkit + RTK Query** (`@reduxjs/toolkit`, `react-redux`) — RTK Query for all real HTTP calls (`baseApi.ts` injects endpoints per feature); plain Redux slices only for cross-cutting client state that isn't server data (auth session, sidebar UI state, the global toast queue). Form state itself does **not** go in Redux — see below.
- **react-hook-form + zod** (`@hookform/resolvers`) for every form — a zod schema per step/form, `useIsFormValid` (`src/features/onboarding/useIsFormValid.ts`) for real-time validity that doesn't wait for a blur/submit event.
- **react-router-dom** for routing (`src/app/router.tsx`), lazy-loaded route components.
- **@stripe/react-stripe-js + @stripe/stripe-js** for the two Stripe-backed payment flows (internal onboarding's `PaymentStep.tsx`, the external registration's `PaymentStep.tsx`).
- `sonner` is present in `package.json` but is **dead** — nothing imports it. The app's one toast/notification system is the custom `ToastRegion` described below; don't reach for `sonner` in new code, and feel free to remove the dependency in an unrelated cleanup pass.

## Quick development commands

```
npm run dev          # local dev server (Vite, http://localhost:5173 by default)
npm run build         # production build check — tsc -b && vite build; catches type errors the dev server won't
npm run lint          # ESLint (flat config, eslint.config.js)
npm run type-check    # tsc -b --noEmit — NOT "npm run typecheck", no camelCase variant exists
```

There is currently no `npm run test` — see the Test-First gap noted in the workflow above.

## UI/UX & component placement rules

### Toast / banner notifications

There is exactly **one** global notification surface: `<ToastRegion />` (`src/components/ToastRegion.tsx`), mounted once at the true app root in `src/App.tsx` (sibling to `<RouterProvider>`, **not** inside `AppShell`) so it's present on every route, including the unauthenticated `/login` and `/register` pages that never render `AppShell`. Trigger it from anywhere with:

```ts
dispatch(toastPushed({ variant: 'success' | 'destructive' | 'warning' | 'info', message, durationMs? }));
```

(`toastPushed` from `@/features/ui/toastSlice`.) Don't build a second/local toast or inline banner for a new feature — use this one.

Positioning is **not** a hardcoded `top-4 right-4`. It's anchored via `style={{ top: 'calc(var(--topbar-height) + 1rem)' }}` with `right-4`, and rendered through a `createPortal` straight onto `document.body`. Both details matter and are deliberate, not incidental:
- The dynamic `top` offset is what keeps it clear of the notification bell icon in `TopBar` — a literal `top-4` sat directly on top of the bell on pages where the header is taller, which was a real reported bug. Don't replace the CSS var with a fixed value.
- The portal exists because `position: fixed` only anchors to the viewport if no ancestor between it and `<body>` sets a `transform`/`filter`/`perspective`/`contain`/`will-change: transform` — one such ancestor silently turned "fixed" into "scrolls with the page" once before. Portaling to `document.body` makes the rest of the component tree irrelevant to this.

Never render an error/success message inline, absolutely, or in any position that can overlap a form field, a wizard stepper, or another sticky element — that was the exact class of bug the current implementation replaced.

### Multi-method payment UI

A payment step (there are two: the internal onboarding wizard's `PaymentStep.tsx` and the external registration's own `PaymentStep.tsx`) that offers more than a single method uses **tabs**, not a dropdown or accordion. The internal wizard's tab set is the reference: Credit/Debit Card, US Bank / ACH, Payment Link, Manual Invoice — each its own tab content (`CardForm`, `AchForm`, `LinkPanel`, `InvoiceForm`). The external registration flow deliberately narrows this to **card only** — it's public-facing, and ACH/Payment Link/Manual Invoice all require staff judgment calls this flow shouldn't expose to a prospective client.

### Package / plan / billing-cycle selection

Not a plain `<select>` and not checkboxes — these are **single-select** choices, and a checkbox UI implies multi-select, which would be actively misleading here. The established patterns:
- **Package/plan picking** (internal wizard's `PlanStep.tsx`, external registration's `SelectProductStep.tsx`): a `role="radiogroup"` of button "cards", each one price/package option, with a filled check icon on the selected card. Use this pattern for any new single-select-from-a-small-set choice where each option needs more visual weight than a plain radio button (price, description, etc.).
- **Billing cycle alone**, once a package is already chosen (external registration's `BillingDetailsStep.tsx`): a `<Select>` dropdown is fine — it's a short, low-stakes list (Weekly/Monthly/Annual) attached to an already-selected package, not a primary decision needing card-level prominence.

## API error handling & validation rules

The shared parser is `src/lib/api/apiError.ts` (`parseApiError`, `isDuplicateConflict`, `isFieldValidationError`) — every form's submit handler catches through this, not a raw `try/catch` on the fetch error shape.

- **`400` with a `fields` array** (`isFieldValidationError`) → map each entry directly onto the matching form input via `setError(field, { type: 'server', message })` (react-hook-form). The field's `aria-invalid` prop must be wired to `!!errors.field` so the red border actually renders — Tailwind's default `aria-*` variant list does **not** include `invalid` by default; this project's `tailwind.config.js` adds it explicitly (`theme.extend.aria.invalid`). Don't remove that config entry.
- **`409` duplicate-conflict** (`isDuplicateConflict`) → `dispatch(toastPushed({ variant: 'destructive', message }))` for the top-right notification, **and** `setError(field, { type: 'server' })` with **no message** on the specific field to get the red border via `aria-invalid` without repeating the same text a second time directly under the input.
- Either error path must leave the form's typed values exactly as the user entered them — react-hook-form only clears values on an explicit `reset()` call, so simply never calling `reset()` in an error branch is sufficient; don't add one "to be safe."

## SSO provider: Microsoft Azure AD (Entra ID)

The frontend does **not** talk to Azure AD directly and has no MSAL/OIDC library dependency. All of it happens on the backend (`ancilebackend`); the frontend just drives a redirect:

1. `src/features/auth/LoginPage.tsx` — "Sign in with Microsoft" button calls `getAuthorizationUrl()` (`src/features/auth/api.ts`), which hits the backend's `GET /auth/login` **with a DPoP proof** (the backend binds the coming session to this browser's key), then does a full `window.location.href` redirect to the URL the backend returns.
2. The backend runs the entire Azure AD OIDC exchange and redirects back to this app with the HttpOnly refresh cookie set — **never a token in the URL**.
3. `src/features/auth/RequireAuth.tsx` runs the silent refresh (`POST /auth/refresh`, cookie + DPoP proof) for an in-memory access token, then `GET /auth/me` (`getSession()`) to rehydrate the Redux session (`authSlice.ts`).

**Token rules (dpop-session-security, see `ancilebackend/.ai-context/specs/dpop-session-security.spec.md`):** the access token lives only in `src/lib/auth/tokenManager.ts`'s closure — never Redux, localStorage, sessionStorage or a URL. Every authenticated call goes through `authFetch` (RTK Query's `fetchFn`, plus the PDF/export downloads), which adds `Authorization: DPoP <token>` and a proof signed by the non-extractable ES256 key in IndexedDB (`src/lib/auth/dpop.ts`), refreshes before expiry, and shares one refresh across concurrent 401s (Web Locks across tabs). Never add a raw `fetch` with a token of its own.

### If you need to change SSO-related behavior here

- Provider-specific logic (issuer, claims, token validation) lives entirely in `ancilebackend` — see that repo's `CLAUDE.md` and `.ai-context/specs/internal-auth-sso.spec.md`.
- The only env var this app reads for auth is `VITE_AUTH_LOGIN_URL` (`.env.example`) — the backend's login-start endpoint. It's generic and doesn't need to change per SSO provider.
- Error codes shown on `/login` (`ERROR_MESSAGES` in `LoginPage.tsx`) come from the backend's `?error=<code>` redirect param — check `auth-callback.service.ts` in the backend for the full list (`invalid_state`, `azure_error`, `user_not_provisioned`, `user_inactive`, `invalid_token`, `internal_error`).

### Testing

There's no way to test a real Azure AD login from this repo alone — the OIDC handshake is entirely backend-driven. To verify frontend auth behavior locally, run the backend against either its integration test's fake Azure AD server or a real (dev) Azure AD tenant, then exercise `/login` in the browser.
