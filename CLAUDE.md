# CLAUDE.md — Ancile BM Frontend

This repo is developed under Specification-Driven Development — see `.ai-context/project_context.md` and `.ai-context/constitution.md` before making changes. The rest of this file covers the SSO login flow, since the frontend's role in it is easy to misjudge.

## SSO provider: Microsoft Azure AD (Entra ID)

The frontend does **not** talk to Azure AD directly and has no MSAL/OIDC library dependency. All of it happens on the backend (`ancilebackend`); the frontend just drives a redirect:

1. `src/features/auth/LoginPage.tsx` — "Sign in with Microsoft" button calls `getAuthorizationUrl()` (`src/features/auth/api.ts`), which hits the backend's `GET /auth/login`, then does a full `window.location.href` redirect to the URL the backend returns.
2. The backend runs the entire Azure AD OIDC exchange and redirects back to this app with an httpOnly session cookie already set.
3. `src/features/auth/RequireAuth.tsx` calls `GET /auth/me` (`getSession()` in `api.ts`) to rehydrate the Redux session (`authSlice.ts`) from that cookie.

### If you need to change SSO-related behavior here

- Provider-specific logic (issuer, claims, token validation) lives entirely in `ancilebackend` — see that repo's `CLAUDE.md` and `.ai-context/specs/internal-auth-sso.spec.md`.
- The only env var this app reads for auth is `VITE_AUTH_LOGIN_URL` (`.env.example`) — the backend's login-start endpoint. It's generic and doesn't need to change per SSO provider.
- Error codes shown on `/login` (`ERROR_MESSAGES` in `LoginPage.tsx`) come from the backend's `?error=<code>` redirect param — check `auth-callback.service.ts` in the backend for the full list (`invalid_state`, `azure_error`, `user_not_provisioned`, `user_inactive`, `invalid_token`, `internal_error`).

### Testing

There's no way to test a real Azure AD login from this repo alone — the OIDC handshake is entirely backend-driven. To verify frontend auth behavior locally, run the backend against either its integration test's fake Azure AD server or a real (dev) Azure AD tenant, then exercise `/login` in the browser.
