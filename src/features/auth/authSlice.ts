import { createSelector, createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { RootState } from '@/app/store';
import {
  PERMISSION_MODULE_KEYS,
  type PermissionModuleKey,
  type RoleActionKey,
  type SubscriptionActionKey,
} from '@/types/domain';

/**
 * BM users (INT SDD constitution: SSO via Microsoft Azure AD / Entra ID only).
 *
 * The real session comes from the backend's `/auth/me` endpoint after the
 * Azure AD OIDC redirect completes (see RequireAuth.tsx / api.ts). There is
 * no local stand-in session — if the backend can't be reached, RequireAuth
 * sends the visitor to /login rather than fabricating one.
 *
 * The access token is deliberately NOT here: it lives in
 * `lib/auth/tokenManager.ts`'s closure only (dpop-session-security.spec.md),
 * out of reach of Redux DevTools and state serialisation.
 */

// Single source of truth, shared with the Role editor's matrix
// (rbac-admin.spec.md B2) — this used to be a second, independently-typed
// 14-entry list here that quietly disagreed with domain.ts's 15 and the
// backend's 12/13 real resources. `PermissionModule`/`PermissionAction` stay
// as local aliases so every existing `Permission`-typed call site is unaffected.
export const PERMISSION_MODULES = PERMISSION_MODULE_KEYS;
export type PermissionModule = PermissionModuleKey;
export type PermissionAction = RoleActionKey;
// `subscriptions:edit` was replaced (2026-10-05) by 6 granular actions
// specific to that one module (SubscriptionActionKey, domain.ts) — unioned
// in here alongside the standard module:action cross-product so
// `subscriptions:pause` etc. are valid `Permission` values, not just valid
// at runtime (RoleEditor/SubscriptionActionsMenu already used these strings
// before this type was updated to match, which TypeScript couldn't catch
// since `Can permission="..."` call sites got silently widened/rejected
// rather than flagged — this closes that gap for good).
export type Permission =
  | `${PermissionModule}:${PermissionAction}`
  | `subscriptions:${SubscriptionActionKey}`;

export interface BmSession {
  userId: string;
  displayName: string;
  email: string;
  initials: string;
  roles: string[];
  permissions: Permission[];
  lastLoginAt?: string;
}

interface AuthState {
  session: BmSession | null;
}

const initialState: AuthState = {
  session: null,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    sessionEstablished(state, action: PayloadAction<BmSession>) {
      state.session = action.payload;
    },
    sessionCleared(state) {
      state.session = null;
    },
  },
});

export const { sessionEstablished, sessionCleared } = authSlice.actions;
export const authReducer = authSlice.reducer;

// -------- Selectors ------------------------------------------------

export const selectSession = (state: RootState): BmSession | null =>
  state.auth.session;

export const selectIsAuthenticated = (state: RootState): boolean =>
  state.auth.session !== null;

export const selectHasPermission =
  (permission: Permission) =>
  (state: RootState): boolean =>
    state.auth.session?.permissions.includes(permission) ?? false;

// A Set (not the selector-factory above) so Sidebar.tsx can filter a
// data-driven nav array with one hook call instead of one per item
// (rbac-admin.spec.md B4 — calling a hook inside .filter()/.map() would
// violate the Rules of Hooks). Memoized: a new Set on every read made the
// Sidebar re-render on every store update (Redux's dev warning).
export const selectPermissionSet = createSelector(
  [(state: RootState) => state.auth.session?.permissions],
  (permissions): Set<Permission> => new Set(permissions ?? []),
);
