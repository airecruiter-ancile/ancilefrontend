import { RouterProvider } from 'react-router-dom';

import { AppProviders } from '@/app/providers';
import { router } from '@/app/router';
import { ToastRegion } from '@/components/ToastRegion';

export default function App() {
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
