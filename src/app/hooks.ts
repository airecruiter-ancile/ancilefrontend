import { useDispatch, useSelector } from 'react-redux';

import type { AppDispatch, RootState } from '@/app/store';

/**
 * Typed hooks — use these throughout the app instead of the raw react-redux ones
 * (React-Redux docs recommendation for TS projects).
 */
export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
