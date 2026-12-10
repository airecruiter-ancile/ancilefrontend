import { useCallback } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { postLogout } from '@/features/auth/api';
import { sessionCleared } from '@/features/auth/authSlice';
import { clearStoredWizardDraft } from '@/features/onboarding/wizardDraftStorage';

/**
 * The user's own "Sign out": revokes the session server-side and wipes the
 * in-memory token; an SSO session then continues to Microsoft's sign-out
 * page, which returns to /login (dpop-session-security.spec.md, "Logout").
 */
export function useSignOut(): () => void {
  const dispatch = useAppDispatch();
  return useCallback(() => {
    clearStoredWizardDraft();
    void postLogout()
      .catch(() => null)
      .then((logoutUrl) => {
        dispatch(sessionCleared());
        if (logoutUrl) window.location.href = logoutUrl;
      });
  }, [dispatch]);
}
