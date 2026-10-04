import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Separate from vite.config.ts's own `defineConfig` (that one has no `test`
// block at all) rather than merging a `test` key into it — vitest's own
// `defineConfig` from 'vitest/config' is what gives the `test` property its
// types; mixing it into vite's plain `defineConfig` would need a manual cast
// either way. form-builder.T01's smoke test (src/test/setup.smoke.test.tsx)
// already documents the intent "jsdom environment, RTL render/query,
// jest-dom matchers" wired end-to-end — this file is what actually does
// that; without it every component-rendering test (anything calling RTL's
// `render()`) fails with "document is not defined" since Vitest defaults to
// the `node` environment, and `src/test/setup.ts`'s jest-dom matcher import
// never runs at all.
export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/ancile_bm_dev/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: false,
  },
});
