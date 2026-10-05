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

// jsdom has no hasPointerCapture/setPointerCapture/releasePointerCapture/
// scrollIntoView at all — Radix's interactive primitives (DropdownMenu,
// Select, Popover, …) call these internally on pointerdown/focus, and an
// unimplemented call throws inside Radix's own event handler, which
// userEvent swallows silently and then hangs waiting on a state change that
// never happens, surfacing as a flat 5s test timeout with no stack trace
// pointing anywhere near the real cause. Needed by any test that opens a
// Radix dropdown/select/popover — centralized here rather than per-file
// since every future one will hit the same wall.
if (!Element.prototype.hasPointerCapture) {
  Element.prototype.hasPointerCapture = () => false;
}
if (!Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {};
}
if (!Element.prototype.releasePointerCapture) {
  Element.prototype.releasePointerCapture = () => {};
}
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

// jsdom also has no `PointerEvent` constructor at all (a long-standing,
// still-open jsdom gap — it implements no part of the Pointer Events spec).
// Radix's entire open/close/dismiss interaction model is wired to real
// PointerEvents (checking `event.pointerType`, among other fields) — without
// this, `fireEvent.pointerDown`/`userEvent.click` on a Radix trigger either
// silently no-ops (RTL falls back to a plain Event with no pointerType,
// which Radix's internal check rejects) or hangs waiting on pointer-capture
// semantics that can never resolve. This is the standard community shim:
// a thin PointerEvent that's really just a MouseEvent carrying the extra
// Pointer Events fields Radix reads.
if (typeof window !== 'undefined' && typeof window.PointerEvent === 'undefined') {
  class PointerEventPolyfill extends MouseEvent implements PointerEvent {
    pointerId: number;
    width: number;
    height: number;
    pressure: number;
    tangentialPressure: number;
    tiltX: number;
    tiltY: number;
    twist: number;
    pointerType: string;
    isPrimary: boolean;
    altitudeAngle: number;
    azimuthAngle: number;

    constructor(type: string, params: PointerEventInit = {}) {
      // `MouseEvent`'s own init fields (bubbles/cancelable/clientX/…) are
      // read-only getters once constructed — only `super(...)` may set
      // them, so the Pointer-Events-specific fields below are assigned
      // directly (not via a blanket `Object.assign(this, params)`, which
      // would try to overwrite those getters and throw).
      super(type, params);
      this.pointerId = params.pointerId ?? 1;
      this.width = params.width ?? 1;
      this.height = params.height ?? 1;
      this.pressure = params.pressure ?? 0;
      this.tangentialPressure = params.tangentialPressure ?? 0;
      this.tiltX = params.tiltX ?? 0;
      this.tiltY = params.tiltY ?? 0;
      this.twist = params.twist ?? 0;
      this.pointerType = params.pointerType ?? 'mouse';
      this.isPrimary = params.isPrimary ?? true;
      this.altitudeAngle = params.altitudeAngle ?? 0;
      this.azimuthAngle = params.azimuthAngle ?? 0;
    }

    getCoalescedEvents(): PointerEvent[] {
      return [];
    }

    getPredictedEvents(): PointerEvent[] {
      return [];
    }
  }
  window.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}
