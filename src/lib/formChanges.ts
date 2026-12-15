/**
 * Whether an edit form's current values differ from the ones it opened with
 * — what gates every edit form's save button (save-unchanged-disabled.spec.md).
 *
 * "Same" ignores what a save would not send anyway: surrounding whitespace
 * (every save trims), empty text vs. no value (`''`/`null`/`undefined`/an
 * empty number input's `NaN`), a number vs. the same number as text, and
 * the order of list entries — every list
 * these forms hold is a set of picks (client ids, role ids, product rows),
 * so ticking A then B is the same as B then A.
 */
export function hasChanges(initial: unknown, current: unknown): boolean {
  return !isSame(initial, current);
}

function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '') ||
    (typeof value === 'number' && Number.isNaN(value))
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isSame(a: unknown, b: unknown): boolean {
  if (isEmpty(a) || isEmpty(b)) return isEmpty(a) && isEmpty(b);
  if (typeof a === 'string' && typeof b === 'string') return a.trim() === b.trim();
  // A number input registered without valueAsNumber hands back text.
  if (typeof a === 'number' && typeof b === 'string') return a === Number(b.trim());
  if (typeof a === 'string' && typeof b === 'number') return Number(a.trim()) === b;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && isSameUnordered(a, b);
  }
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((key) => isSame(a[key], b[key]));
  }
  // Numbers, booleans, and non-plain objects such as an uploaded File.
  return Object.is(a, b);
}

function isSameUnordered(a: unknown[], b: unknown[]): boolean {
  if (a.length !== b.length) return false;
  const unmatched = [...b];
  return a.every((item) => {
    const index = unmatched.findIndex((other) => isSame(item, other));
    if (index === -1) return false;
    unmatched.splice(index, 1);
    return true;
  });
}
