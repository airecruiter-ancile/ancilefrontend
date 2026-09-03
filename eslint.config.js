import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      // constitution.md § Security Posture: no PII is ever logged, at any
      // level — redact before any console.* call. ErrorBoundary's dev-only
      // console.error is the one deliberate exception, marked with its own
      // eslint-disable-next-line.
      'no-console': 'error',
    },
  },
  {
    // shadcn/ui's own generator convention (mandated for this project — see
    // constitution.md) always colocates a component with its cva `xxxVariants`
    // helper (button.tsx exports Button + buttonVariants, etc.) — exempting
    // the whole directory beats an eslint-disable comment on every primitive.
    files: ['src/components/**/*.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    // Root-level build tooling config (tailwind.config.js, postcss.config.js) —
    // Node-executed, not part of the app's own TS program (tsconfig.app.json
    // only includes src/), so it gets plain JS rules and Node globals instead
    // of the browser/React block above.
    files: ['**/*.{js,cjs,mjs}'],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: globals.node,
    },
  },
);
