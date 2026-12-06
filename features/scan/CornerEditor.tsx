"use client";

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/Progress";
import { drawPageInto } from "@/features/document-input/draw-page";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import type { Point, Quad } from "@/lib/file-processing/scan/quad";

const VIEW_SIDE = 1200;
const STEP = 0.004;
const clamp = (value: number) => Math.min(1, Math.max(0, value));

/**
 * The photo with the page's four corners, to drag onto the corners of the
 * paper. A focused corner moves with the arrow keys (Shift for bigger steps).
 */
export function CornerEditor({
  image,
  quad,
  disabled,
  onChange,
  label,
  cornerLabels,
  failedText,
}: {
  image: InspectedImage;
  quad: Quad;
  disabled?: boolean;
  onChange: (quad: Quad) => void;
  label: string;
  cornerLabels: readonly [string, string, string, string];
  failedText: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<number | null>(null);
  const [drawn, setDrawn] = useState<{ image: InspectedImage; ok: boolean } | null>(null);
  const current = drawn?.image === image ? drawn : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    drawPageInto(canvas, { kind: "image", image }, 0, VIEW_SIDE)
      .then(() => !cancelled && setDrawn({ image, ok: true }))
      .catch(() => !cancelled && setDrawn({ image, ok: false }));
    return () => {
      cancelled = true;
    };
  }, [image]);

  const move = (index: number, point: Point) => {
    const next = quad.map((corner, i) => (i === index ? { x: clamp(point.x), y: clamp(point.y) } : corner)) as Quad;
    onChange(next);
  };

  const pointAt = (event: PointerEvent): Point => {
    const rect = overlayRef.current!.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  };

  const onKey = (event: KeyboardEvent, index: number) => {
    const step = event.shiftKey ? STEP * 10 : STEP;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = delta[event.key];
    if (!d || disabled) return;
    event.preventDefault();
    move(index, { x: quad[index]!.x + d[0], y: quad[index]!.y + d[1] });
  };

  const ratio = image.width / image.height;
  const points = quad.map((p) => `${p.x * 100},${p.y * 100}`).join(" ");

  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface-muted p-2 sm:p-3">
      <div className="relative w-full max-w-full" style={current?.ok ? { aspectRatio: `${ratio}`, width: `min(100%, calc(36rem * ${ratio}))` } : undefined}>
        <canvas ref={canvasRef} aria-hidden="true" className={current?.ok ? "block h-full w-full bg-white shadow-card" : "hidden"} />
        {current?.ok ? (
          <div
            ref={overlayRef}
            role="group"
            aria-label={label}
            data-testid="corner-editor"
            className="absolute inset-0 select-none"
            onPointerMove={(event) => {
              if (dragging.current !== null) move(dragging.current, pointAt(event));
            }}
            onPointerUp={() => (dragging.current = null)}
            onPointerCancel={() => (dragging.current = null)}
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
              <path d={`M0 0H100V100H0Z M${points.replaceAll(" ", " L")}Z`} fill="rgb(0 0 0 / 0.35)" fillRule="evenodd" />
              <polygon points={points} fill="none" stroke="var(--color-accent)" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 2 }} />
            </svg>
            {quad.map((corner, index) => (
              <button
                key={cornerLabels[index]}
                type="button"
                aria-label={cornerLabels[index]}
                data-testid="scan-corner"
                disabled={disabled}
                className="absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-white bg-accent/80 shadow-card outline-none focus-visible:ring-4 focus-visible:ring-accent/40"
                style={{ left: `${corner.x * 100}%`, top: `${corner.y * 100}%` }}
                onPointerDown={(event) => {
                  if (disabled) return;
                  event.preventDefault();
                  try {
                    overlayRef.current?.setPointerCapture(event.pointerId);
                  } catch {
                    // The pointer may already be gone (a fast tap); dragging still works without capture.
                  }
                  dragging.current = index;
                  (event.currentTarget as HTMLElement).focus({ preventScroll: true });
                }}
                onKeyDown={(event) => onKey(event, index)}
              />
            ))}
          </div>
        ) : null}
      </div>
      {!current ? (
        <div className="flex h-64 items-center justify-center text-fg-muted">
          <Spinner />
        </div>
      ) : null}
      {current && !current.ok ? <p className="p-6 text-sm text-danger">{failedText}</p> : null}
    </div>
  );
}
