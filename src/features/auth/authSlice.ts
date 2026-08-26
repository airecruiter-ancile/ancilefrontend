import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { RootState } from '@/app/store';

/**
 * BM users (INT SDD constitution: SSO via Microsoft Azure AD / Entra ID only).
 *
 * The real session comes from the backend's `/auth/me` endpoint after the
 * Azure AD OIDC redirect completes (see RequireAuth.tsx / api.ts). `stubSession`
 * below remains only as a fixture for local UI development without a backend.
 */

export const PERMISSION_MODULES = [
  'customer_management',
  'registration_requests',
  'tenant_management',
  'subscriptions',
  'products_plans',
  'billing_payments',
  'client_user_management',
  'internal_staff_roles',
  'dynamic_form_builder',
  'usage_entitlements',
  'audit_log',
  'notifications',
  'settings',
  'reports',
] as const;

export type PermissionModule = (typeof PERMISSION_MODULES)[number];
export type PermissionAction = 'view' | 'add' | 'edit' | 'delete';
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
