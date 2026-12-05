"use client";

import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { cn } from "@/components/ui/cn";
import { Spinner } from "@/components/ui/Progress";
import { useObjectUrl } from "@/components/workspace/hooks/useObjectUrl";
import { type SignatureSpot, type Size, clampSpot, spotHeight } from "@/lib/file-processing/pdf/sign-layout";
import type { PdfJsDocument } from "@/lib/file-processing/pdf/pdfjs";
import { useI18n } from "@/lib/i18n/client";
import type { SignatureImage } from "./signature-image";

const MAX_WIDTH = 720;

/**
 * One page, rendered on this device with PDF.js as the reader will see it
 * (rotation included), with the signature on top: drag it to move it, drag
 * its corner to resize it, or use the keyboard.
 */
export function PagePlacer({
  doc,
  pageIndex,
  spot,
  signature,
  onSpotChange,
  onMeasured,
  disabled,
}: {
  doc: PdfJsDocument;
  pageIndex: number;
  spot: SignatureSpot | null;
  signature: SignatureImage | null;
  onSpotChange: (spot: SignatureSpot) => void;
  /** The page's shown size in points, once it is known. */
  onMeasured: (pageIndex: number, shown: Size) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const text = t.signPdf;
  const helpId = useId();
  const outerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [rendered, setRendered] = useState<{ pageIndex: number; shown: Size } | { pageIndex: number; failed: true } | null>(null);
  const drag = useRef<{ kind: "move" | "resize"; startX: number; startY: number; start: SignatureSpot; rect: DOMRect } | null>(null);
  const imageUrl = useObjectUrl(signature?.blob ?? null);
  const measured = useEffectEvent(onMeasured);

  useEffect(() => {
    const outer = outerRef.current;
    if (!outer || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.min(MAX_WIDTH, Math.floor(entry?.contentRect.width ?? 0))));
    observer.observe(outer);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (width === 0) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    (async () => {
      try {
        const page = await doc.getPage(pageIndex + 1);
        const canvas = canvasRef.current;
        if (cancelled || !canvas) return;
        const base = page.getViewport({ scale: 1, rotation: page.rotate });
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        const viewport = page.getViewport({ scale: (width / base.width) * ratio, rotation: page.rotate });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        task = page.render({ canvas, viewport, background: "#ffffff" });
        await task.promise;
        if (cancelled) return;
        const shown = { width: base.width, height: base.height };
        setRendered({ pageIndex, shown });
        measured(pageIndex, shown);
      } catch (error) {
        if (!cancelled && !(error instanceof Error && error.name === "RenderingCancelledException")) setRendered({ pageIndex, failed: true });
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, pageIndex, width]);

  const current = rendered?.pageIndex === pageIndex ? rendered : null;
  const shown = current && "shown" in current ? current.shown : null;
  const aspect = signature ? signature.width / signature.height : null;
  const box = shown && spot && aspect ? clampSpot(spot, shown, aspect) : null;

  const begin = (kind: "move" | "resize", event: ReactPointerEvent<HTMLElement>) => {
    if (disabled || !box || !frameRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { kind, startX: event.clientX, startY: event.clientY, start: box, rect: frameRef.current.getBoundingClientRect() };
  };
  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const state = drag.current;
    if (!state || !shown || !aspect) return;
    const dx = (event.clientX - state.startX) / state.rect.width;
    const dy = (event.clientY - state.startY) / state.rect.height;
    const { start } = state;
    const next = state.kind === "move" ? { ...start, x: start.x + dx, y: start.y + dy } : { ...start, width: start.width + dx };
    onSpotChange(clampSpot(next, shown, aspect));
  };
  const end = () => {
    drag.current = null;
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!box || !shown || !aspect) return;
    const step = event.altKey ? 0.0025 : 0.01;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const delta = moves[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = event.shiftKey
      ? { ...box, width: box.width + (event.key === "ArrowRight" || event.key === "ArrowDown" ? step : -step) }
      : { ...box, x: box.x + delta[0], y: box.y + delta[1] };
    onSpotChange(clampSpot(next, shown, aspect));
  };

  const pct = (value: number) => `${value * 100}%`;

  return (
    <div ref={outerRef} className="space-y-2">
      <div className="flex justify-center rounded-lg border border-border bg-surface-muted p-2 sm:p-3">
        <div ref={frameRef} className="relative inline-block max-w-full select-none shadow-card">
          <canvas ref={canvasRef} role="img" aria-label={t.pdf.pagePreview(pageIndex + 1)} className={cn("block h-auto max-w-full bg-white", !shown && "hidden")} style={{ width: width || undefined }} />
          {!current ? (
            <div className="flex h-72 w-56 max-w-full items-center justify-center text-fg-muted">
              <Spinner />
            </div>
          ) : null}
          {current && "failed" in current ? <p className="p-6 text-sm text-danger">{t.pdf.previewUnavailable}</p> : null}
          {box && aspect && shown && imageUrl ? (
            <div
              role="group"
              tabIndex={disabled ? -1 : 0}
              aria-label={text.boxLabel(pageIndex + 1)}
              aria-describedby={helpId}
              data-testid="signature-box"
              onPointerDown={(event) => begin("move", event)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
              onKeyDown={onKey}
              // Only the signature itself stops the page from scrolling under a finger.
              className="absolute cursor-move touch-none rounded-sm outline-2 outline-offset-2 outline-accent outline-dashed focus-visible:outline-focus focus-visible:outline-solid"
              style={{ left: pct(box.x), top: pct(box.y), width: pct(box.width), height: pct(spotHeight(box, shown, aspect)) }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob: URL */}
              <img src={imageUrl} alt="" draggable={false} className="pointer-events-none block h-full w-full" />
              <span
                aria-hidden="true"
                data-handle="resize"
                onPointerDown={(event) => begin("resize", event)}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
                className="absolute -right-2.5 -bottom-2.5 h-5 w-5 cursor-nwse-resize touch-none rounded-full border-2 border-white bg-accent shadow-card sm:h-4 sm:w-4"
              />
            </div>
          ) : null}
        </div>
      </div>
      <p id={helpId} className="text-xs text-fg-subtle">
        {text.boxHelp}
      </p>
    </div>
  );
}
