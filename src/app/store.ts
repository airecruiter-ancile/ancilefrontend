import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';

import { baseApi } from '@/lib/api/baseApi';
import { authReducer } from '@/features/auth/authSlice';
import { toastReducer } from '@/features/ui/toastSlice';
import { uiReducer } from '@/features/ui/uiSlice';

// Force endpoint modules to register with baseApi before the store initialises.
// (RTK Query only "sees" endpoints whose modules have been imported.)
import '@/features/dashboard/api';
import '@/features/clients/api';
import '@/features/subscriptions/api';
import '@/features/products/api';
import '@/features/usage/api';
import '@/features/onboarding/api';
import '@/features/billing/api';
import '@/features/clientUsers/api';
import '@/features/notifications/api';
import '@/features/audit/api';
import '@/features/settings/api';
import '@/features/staff/api';
import '@/features/roles/api';
import '@/features/registrations/api';
import '@/features/formBuilder/api';

export const store = configureStore({
  reducer: {
    [baseApi.reducerPath]: baseApi.reducer,
    auth: authReducer,
    ui: uiReducer,
    toast: toastReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(baseApi.middleware),
  devTools: import.meta.env.DEV,
});

// Enables refetchOnFocus / refetchOnReconnect for RTK Query.
setupListeners(store.dispatch);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
