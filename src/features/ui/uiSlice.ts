import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { RootState } from '@/app/store';

/**
 * Cross-page UI state that outlives a single route.
 * Rule: anything that only matters inside one component belongs in
 * component state, not here.
 */
interface UiState {
  sidebarCollapsed: boolean;
  mobileSidebarOpen: boolean;
}

const initialState: UiState = {
  sidebarCollapsed: false,
  mobileSidebarOpen: false,
};

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    sidebarToggled(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    },
    mobileSidebarToggled(state) {
      state.mobileSidebarOpen = !state.mobileSidebarOpen;
    },
    mobileSidebarClosed(state) {
      state.mobileSidebarOpen = false;
    },
    sidebarCollapseSet(state, action: PayloadAction<boolean>) {
      state.sidebarCollapsed = action.payload;
    },
  },
});

export const {
  sidebarToggled,
  mobileSidebarToggled,
  mobileSidebarClosed,
  sidebarCollapseSet,
} = uiSlice.actions;

export const uiReducer = uiSlice.reducer;

export const selectSidebarCollapsed = (state: RootState): boolean =>
  state.ui.sidebarCollapsed;
export const selectMobileSidebarOpen = (state: RootState): boolean =>
  state.ui.mobileSidebarOpen;
