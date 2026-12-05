"use client";

import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui/cn";
import { PEN_WIDTH, type Stroke, drawStrokes } from "./signature-image";

/** Width ÷ height of the pad. Points are kept as fractions of its width, so a resized pad redraws the same signature. */
const PAD_ASPECT = 2.5;

/**
 * Draw with a finger, stylus or mouse. Strokes are kept in memory only and
 * become the signature picture when they change (signature-image.ts).
 */
export function SignaturePad({
  strokes,
  onStrokes,
  color,
  label,
  hint,
  disabled,
}: {
  strokes: readonly Stroke[];
  onStrokes: (strokes: Stroke[]) => void;
  color: string;
  label: string;
  hint: string;
  disabled?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<Stroke | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  // Redraw everything when the strokes, the colour or the size change.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width === 0) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round((width / PAD_ASPECT) * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawStrokes(ctx, strokes, canvas.width, color);
  }, [strokes, color, width]);

  const pointAt = (event: { clientX: number; clientY: number }, canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.width };
  };

  /** Draws the newest piece of the line straight away; the smooth version follows when the stroke ends. */
  const extend = (canvas: HTMLCanvasElement, from: { x: number; y: number }, to: { x: number; y: number }) => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.lineCap = "round";
    ctx.lineWidth = PEN_WIDTH * canvas.width;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(from.x * canvas.width, from.y * canvas.width);
    ctx.lineTo(to.x * canvas.width, to.y * canvas.width);
    ctx.stroke();
  };

  const start = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointAt(event, event.currentTarget);
    drawing.current = [point];
    extend(event.currentTarget, point, point);
  };

  const move = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const stroke = drawing.current;
    if (!stroke) return;
    const canvas = event.currentTarget;
    const events = event.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const each of events.length ? events : [event.nativeEvent]) {
      const point = pointAt(each, canvas);
      extend(canvas, stroke[stroke.length - 1]!, point);
      stroke.push(point);
    }
  };

  const finish = () => {
    const stroke = drawing.current;
    drawing.current = null;
    if (stroke) onStrokes([...strokes, stroke]);
  };

  return (
    <div className="relative">
      <canvas
        ref={canvasRef}
        data-testid="signature-pad"
        role="img"
        aria-label={label}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        className={cn(
          "block w-full cursor-crosshair touch-none rounded-lg border-2 border-dashed border-border-strong bg-white",
          disabled && "cursor-not-allowed opacity-60",
        )}
        style={{ aspectRatio: PAD_ASPECT }}
      />
      {/* A line to sign on, like on paper. It is not part of the signature. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-[8%] bottom-[24%] border-b border-fg-subtle/40" />
      {strokes.length === 0 ? (
        <p aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-[8%] text-center text-xs text-fg-subtle">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
