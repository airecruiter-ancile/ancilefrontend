import { describe, expect, it } from 'vitest';

import { getWinningPackageSelection } from './types';

import type { PackageSelectionEntry } from './types';

// 2026-09-29 — Other Info step rule: the Main package wins if one is
// selected, else (Main is optional) the first Add-on the registrant picked.
// Pure-function tests, no DOM needed.

function entry(overrides: Partial<PackageSelectionEntry> & { packageId: string }): PackageSelectionEntry {
  return {
    packageName: overrides.packageId,
    billingCycle: 'monthly',
    price: 100,
    backendProductIds: [`${overrides.packageId}-product`],
    isMain: false,
    ...overrides,
  };
}

describe('getWinningPackageSelection', () => {
  it('returns undefined when there is no package draft', () => {
    expect(getWinningPackageSelection(undefined)).toBeUndefined();
  });

  it('returns undefined when there are no selections', () => {
    expect(getWinningPackageSelection({ selections: [] })).toBeUndefined();
  });

  it('picks the Main entry even when it is not first in selection order', () => {
    const addon1 = entry({ packageId: 'addon-1' });
    const main = entry({ packageId: 'main-1', isMain: true });
    const addon2 = entry({ packageId: 'addon-2' });
    const result = getWinningPackageSelection({ selections: [addon1, main, addon2] });
    expect(result).toBe(main);
  });

  it('picks the first-selected Add-on when no Main is selected', () => {
    const addon1 = entry({ packageId: 'addon-1' });
    const addon2 = entry({ packageId: 'addon-2' });
    const result = getWinningPackageSelection({ selections: [addon1, addon2] });
    expect(result).toBe(addon1);
  });

  it('picks the single selected Add-on when only one is selected', () => {
    const addon = entry({ packageId: 'addon-1' });
    const result = getWinningPackageSelection({ selections: [addon] });
    expect(result).toBe(addon);
  });
});

describe('getWinningPackageSelection — with productsWithForm (fall-through)', () => {
  it('falls through to the next-priority Add-on when the first-selected one has no form', () => {
    const addon1 = entry({ packageId: 'addon-1', backendProductIds: ['p-addon-1'] });
    const addon2 = entry({ packageId: 'addon-2', backendProductIds: ['p-addon-2'] });
    const productsWithForm = new Set(['p-addon-2']);
    const result = getWinningPackageSelection({ selections: [addon1, addon2] }, productsWithForm);
    expect(result).toBe(addon2);
  });

  it('still picks Main when Main has a form, ignoring Add-on order entirely', () => {
    const addon = entry({ packageId: 'addon-1', backendProductIds: ['p-addon-1'] });
    const main = entry({ packageId: 'main-1', isMain: true, backendProductIds: ['p-main-1'] });
    const productsWithForm = new Set(['p-main-1', 'p-addon-1']);
    const result = getWinningPackageSelection({ selections: [addon, main] }, productsWithForm);
    expect(result).toBe(main);
  });

  it('falls through past a formless Main to the first Add-on that has a form', () => {
    const main = entry({ packageId: 'main-1', isMain: true, backendProductIds: ['p-main-1'] });
    const addon1 = entry({ packageId: 'addon-1', backendProductIds: ['p-addon-1'] });
    const addon2 = entry({ packageId: 'addon-2', backendProductIds: ['p-addon-2'] });
    const productsWithForm = new Set(['p-addon-2']);
    const result = getWinningPackageSelection({ selections: [main, addon1, addon2] }, productsWithForm);
    expect(result).toBe(addon2);
  });

  it('falls back to the top-priority entry when nobody has a form', () => {
    const addon1 = entry({ packageId: 'addon-1', backendProductIds: ['p-addon-1'] });
    const addon2 = entry({ packageId: 'addon-2', backendProductIds: ['p-addon-2'] });
    const result = getWinningPackageSelection({ selections: [addon1, addon2] }, new Set());
    expect(result).toBe(addon1);
  });
});
