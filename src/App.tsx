import { RouterProvider } from 'react-router-dom';

import { AppProviders } from '@/app/providers';
import { router } from '@/app/router';
import { ToastRegion } from '@/components/ToastRegion';
import { useSearchHighlight } from '@/lib/searchHighlight';

export default function App() {
  // Every search box marks its matches in the results, app-wide.
  useSearchHighlight();
  return (
    <AppProviders>
      <RouterProvider router={router} />
      {/* Mounted here, not inside AppShell — /login and /register render
       * outside AppShell entirely, and still need to show toasts (e.g. "the
       * backend is unreachable" from RequireAuth). */}
      <ToastRegion />
    </AppProviders>
  );
}
