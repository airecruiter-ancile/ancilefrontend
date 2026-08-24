import { type ReactNode } from 'react';
import { Provider } from 'react-redux';

import { TooltipProvider } from '@/components/ui/tooltip';
import { store } from '@/app/store';

interface AppProvidersProps {
  children: ReactNode;
}

/**
 * Cross-cutting providers, in the order they need to sit.
 *   Redux (state) → Tooltip (radix root) → children (Router)
 */
export function AppProviders({ children }: AppProvidersProps) {
  return (
    <Provider store={store}>
      <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
    </Provider>
  );
}
