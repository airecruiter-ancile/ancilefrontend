import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface SignaturePadProps {
  /** A PNG data URL, or undefined/empty when no signature has been captured
   * yet. Controlled — the same pattern as every other DynamicField value. */
  value?: string;
  onChange: (dataUrl: string | undefined) => void;
  className?: string;
}

/**
 * A freehand-drawable signature capture, rendered on an HTML canvas. Saves
 * as a PNG data URL string — stored in OnboardingFormResponse's existing
 * JSON `responses` blob exactly like any other field's answer, no backend
 * schema change needed beyond the new `signature` FormFieldType value.
 */
export function SignaturePad({ value, onChange, className }: SignaturePadProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const hasStrokedRef = useRef(false);
  /** The value this component itself last emitted — lets the redraw-from-
   * `value` effect below tell "the parent handed our own update back to us"
   * (skip, canvas already shows it) apart from "the value changed
   * externally" (a loaded draft, or a form reset — redraw for real). */
  const lastEmittedRef = useRef<string | undefined>(undefined);
  const [isEmpty, setIsEmpty] = useState(!value);

  // Match the canvas's internal drawing-buffer resolution to its actual
  // on-screen size × devicePixelRatio — without this, strokes are blurry on
  // high-DPI screens and pointer coordinates drift from where the cursor
  // actually is. Re-runs on resize (e.g. narrower colSpan on a smaller
  // viewport) so it never draws at a stale, mismatched size.
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const resize = () => {
      const { width, height } = container.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      // Resizing the backing buffer clears the canvas — repaint whatever was
      // there (from `value`) right after, at the new resolution.
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(ratio, ratio);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#1e293b';
      }
      if (value) drawImageFromDataUrl(canvas, value);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-run the
    // resize/repaint wiring when the container mounts; the `value` effect
    // below handles repainting on a real external value change.
  }, []);

  // Redraw only when `value` changed from OUTSIDE this component (a loaded
  // draft, or a reset back to empty) — not in response to this component's
  // own onChange round-tripping back through the parent's form state.
  useEffect(() => {
    if (value === lastEmittedRef.current) return;
    lastEmittedRef.current = value;
    setIsEmpty(!value);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const ratio = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, canvas.width / ratio, canvas.height / ratio);
    if (value) drawImageFromDataUrl(canvas, value);
  }, [value]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const { x, y } = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    hasStrokedRef.current = true;
    setIsEmpty(false);
  };

  const endStroke = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    if (!hasStrokedRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    lastEmittedRef.current = dataUrl;
    onChange(dataUrl);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const ratio = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, canvas.width / ratio, canvas.height / ratio);
    hasStrokedRef.current = false;
    setIsEmpty(true);
    lastEmittedRef.current = undefined;
    onChange(undefined);
  };

  return (
    <div className={cn('space-y-2', className)}>
      <div
        ref={containerRef}
        className="relative h-40 w-full overflow-hidden rounded-md border border-input bg-background"
      >
        <canvas
          ref={canvasRef}
          className="h-full w-full touch-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endStroke}
          onPointerLeave={endStroke}
          onPointerCancel={endStroke}
        />
        {isEmpty && (
          <span className="pointer-events-none absolute left-3 top-3 text-xs text-muted-foreground">
            Draw your signature above
          </span>
        )}
      </div>
      <Button type="button" variant="secondary" size="sm" onClick={handleClear} disabled={isEmpty}>
        Clear Signature
      </Button>
    </div>
  );
}

function drawImageFromDataUrl(canvas: HTMLCanvasElement, dataUrl: string): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = new Image();
  img.onload = () => {
    const ratio = window.devicePixelRatio || 1;
    ctx.drawImage(img, 0, 0, canvas.width / ratio, canvas.height / ratio);
  };
  img.src = dataUrl;
}
