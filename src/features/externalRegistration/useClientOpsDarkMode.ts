import { useEffect, useState } from 'react';

// Scoped to this page only — see clientOpsTheme.css's header comment for
// why `.dark` is applied to ExternalRegistrationPage.tsx's own wrapper div
// rather than <html>/<body>, and why that can never leak to/from any other
// route. Same localStorage try/catch pattern as externalDraftStorage.ts
// (private-browsing/quota edge cases are best-effort, never fatal).
const CLIENT_OPS_THEME_STORAGE_KEY = 'ancile:client-ops-theme:v1';

function readStoredPreference(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(CLIENT_OPS_THEME_STORAGE_KEY) === 'dark';
  } catch {
    return false;
  }
}

export function useClientOpsDarkMode(): { isDark: boolean; toggleDark: () => void } {
  const [isDark, setIsDark] = useState(readStoredPreference);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(CLIENT_OPS_THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Private-browsing/quota-exceeded edge case — remembering the
      // preference is best-effort, never worth crashing the page over.
    }
  }, [isDark]);

  return { isDark, toggleDark: () => setIsDark((prev) => !prev) };
}
