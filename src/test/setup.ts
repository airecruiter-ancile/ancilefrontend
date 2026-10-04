import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// @testing-library/react's own auto-cleanup only self-registers when it
// detects Jest's global `afterEach` (via `vitest`'s `globals: true`) — this
// repo's test files import `afterEach`/`describe`/`it` explicitly instead
// (see vitest.config.ts's `globals: false`), so cleanup must be wired
// explicitly too. Without this, every render() across every test file
// leaves its DOM tree mounted, so a later test's query can match nodes left
// over from an earlier one.
afterEach(() => {
  cleanup();
});
