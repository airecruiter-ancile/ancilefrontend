import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { generateId } from '@/lib/uuid';

import type { RootState } from '@/app/store';

/**
 * Small transient toast queue. Kept in Redux so any dispatched action —
 * including mutation success / failure handlers wired at slice-adjacent code —
 * can push a message without threading a hook through the tree.
 *
 * Rendered by `<ToastRegion />` in AppShell. Auto-dismissed after `durationMs`.
 */

export type ToastVariant = 'success' | 'info' | 'warning' | 'destructive';

export interface Toast {
  id: string;
  message: string;
  variant: ToastVariant;
  durationMs: number;
}

interface ToastState {
  queue: Toast[];
}

const initialState: ToastState = { queue: [] };

const toastSlice = createSlice({
  name: 'toast',
  initialState,
  reducers: {
    toastPushed: {
      reducer(state, action: PayloadAction<Toast>) {
        state.queue.push(action.payload);
      },
      prepare(payload: {
        message: string;
        variant?: ToastVariant;
        durationMs?: number;
      }) {
        return {
          payload: {
            id: generateId(),
            message: payload.message,
            variant: payload.variant ?? 'info',
            durationMs: payload.durationMs ?? 3200,
          },
        };
      },
    },
    toastDismissed(state, action: PayloadAction<string>) {
      state.queue = state.queue.filter((t) => t.id !== action.payload);
    },
  },
});

export const { toastPushed, toastDismissed } = toastSlice.actions;
export const toastReducer = toastSlice.reducer;

export const selectToasts = (state: RootState): Toast[] => state.toast.queue;
