import { describe, expect, it } from 'vitest';

import { externalPackageSchema } from './schemas';

// Package Composition Rules (2026-09-29, feature parity with the internal
// onboarding wizard): 0-1 Main package + N Add-on packages, each keeping its
// own independent billing cycle. Pure zod-schema tests, no DOM needed.

describe('externalPackageSchema — 0-1 Main + N Add-ons', () => {
  it('accepts a single Main-only selection', () => {
    const result = externalPackageSchema.safeParse({
      selections: [{ key: 'pkg-1:monthly', isMain: true }],
    });
    expect(result.success).toBe(true);
  });

  it('accepts one Main plus multiple Add-ons', () => {
    const result = externalPackageSchema.safeParse({
      selections: [
        { key: 'pkg-1:monthly', isMain: true },
        { key: 'pkg-2:monthly', isMain: false },
        { key: 'pkg-3:weekly', isMain: false },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('accepts Add-ons only, with zero Main packages selected', () => {
    const result = externalPackageSchema.safeParse({
      selections: [
        { key: 'pkg-2:monthly', isMain: false },
        { key: 'pkg-3:weekly', isMain: false },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rejects more than one package flagged isMain', () => {
    const result = externalPackageSchema.safeParse({
      selections: [
        { key: 'pkg-1:monthly', isMain: true },
        { key: 'pkg-2:monthly', isMain: true },
      ],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe('Only one package may be the Main package.');
    }
  });

  it('accepts selections that do not share one billing cycle — each package keeps its own independent cycle', () => {
    const result = externalPackageSchema.safeParse({
      selections: [
        { key: 'pkg-1:monthly', isMain: true },
        { key: 'pkg-2:annual', isMain: false },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rejects zero selections', () => {
    const result = externalPackageSchema.safeParse({ selections: [] });
    expect(result.success).toBe(false);
  });
});
