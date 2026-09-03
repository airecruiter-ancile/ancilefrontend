import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { RootState } from '@/app/store';
import { PERMISSION_MODULE_KEYS, type PermissionModuleKey, type RoleActionKey } from '@/types/domain';

/**
 * BM users (INT SDD constitution: SSO via Microsoft Azure AD / Entra ID only).
 *
 * The real session comes from the backend's `/auth/me` endpoint after the
 * Azure AD OIDC redirect completes (see RequireAuth.tsx / api.ts). `stubSession`
 * below remains only as a fixture for local UI development without a backend.
 */

// Single source of truth, shared with the Role editor's matrix
// (rbac-admin.spec.md B2) — this used to be a second, independently-typed
// 14-entry list here that quietly disagreed with domain.ts's 15 and the
// backend's 12/13 real resources. `PermissionModule`/`PermissionAction` stay
// as local aliases so every existing `Permission`-typed call site is unaffected.
export const PERMISSION_MODULES = PERMISSION_MODULE_KEYS;
export type PermissionModule = PermissionModuleKey;
export type PermissionAction = RoleActionKey;
export type Permission = `${PermissionModule}:${PermissionAction}`;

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
  accessToken: string | null;
}

// Full-access stub — every module × every action.
const stubPermissions: Permission[] = PERMISSION_MODULES.flatMap((m) =>
  (['view', 'add', 'edit', 'delete'] as const).map((a) => `${m}:${a}` as Permission),
);

export const stubSession: BmSession = {
  userId: 'BM-USR-0001',
  displayName: 'Soumyadeep Adhikary',
  email: 'soumyadeep@ancile.com',
  initials: 'SA',
  roles: ['Super Admin'],
  permissions: stubPermissions,
};

const initialState: AuthState = {
  session: null,
  accessToken: null,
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
      state.accessToken = null;
    },
    accessTokenSet(state, action: PayloadAction<string>) {
      state.accessToken = action.payload;
    },
  },
});

export const { sessionEstablished, sessionCleared, accessTokenSet } = authSlice.actions;
export const authReducer = authSlice.reducer;

// -------- Selectors ------------------------------------------------

export const selectSession = (state: RootState): BmSession | null =>
  state.auth.session;

export const selectAccessToken = (state: RootState): string | null =>
  state.auth.accessToken;

export const selectIsAuthenticated = (state: RootState): boolean =>
  state.auth.session !== null;

export const selectHasPermission =
  (permission: Permission) =>
  (state: RootState): boolean =>
    state.auth.session?.permissions.includes(permission) ?? false;

// A Set (not the selector-factory above) so Sidebar.tsx can filter a
// data-driven nav array with one hook call instead of one per item
// (rbac-admin.spec.md B4 — calling a hook inside .filter()/.map() would
// violate the Rules of Hooks).
export const selectPermissionSet = (state: RootState): Set<Permission> =>
  new Set(state.auth.session?.permissions ?? []);
