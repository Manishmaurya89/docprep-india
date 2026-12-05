"use client";

import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/Progress";
import { createScaledBitmap } from "@/lib/file-processing/image/render";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import type { PdfJsDocument } from "@/lib/file-processing/pdf/pdfjs";
import type { LabelBox, Size, WatermarkOptions } from "@/lib/file-processing/watermark/layout";
import { type LabelStyle, stampPage } from "./stamp";

/** Longest side of the preview, in canvas pixels. */
const PREVIEW_SIDE = 1000;

/** What the watermark is drawn over: a small copy of the photo or of page 1, and the size of the real page in its own units. */
interface PreviewBase {
  source: ImageBitmap | HTMLCanvasElement;
  width: number;
  height: number;
  page: Size;
}

type Source = { kind: "image"; image: InspectedImage } | { kind: "pdf"; doc: PdfJsDocument };

async function makeBase(source: Source): Promise<PreviewBase> {
  if (source.kind === "image") {
    const { image } = source;
    const fit = Math.min(1, PREVIEW_SIDE / Math.max(image.width, image.height));
    const bitmap = await createScaledBitmap(image.file, { width: image.width * fit, height: image.height * fit });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, page: { width: image.width, height: image.height } };
  }
  const page = await source.doc.getPage(1);
  const shown = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: PREVIEW_SIDE / Math.max(shown.width, shown.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  await page.render({ canvas, viewport, background: "#ffffff" }).promise;
  return { source: canvas, width: canvas.width, height: canvas.height, page: { width: shown.width, height: shown.height } };
}

/** The photo, or page 1 of the PDF, with the watermark as it will be made. Redrawn on every change. */
export function WatermarkPreview({
  source,
  lines,
  box,
  style,
  options,
  label,
  caption,
  failedText,
}: {
  source: Source;
  lines: readonly string[];
  box: LabelBox;
  style: LabelStyle;
  options: WatermarkOptions;
  label: string;
  caption?: string;
  failedText: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [made, setMade] = useState<{ source: Source; base: PreviewBase | null } | null>(null);
  const current = made?.source === source ? made : null;
  const base = current?.base ?? null;

  useEffect(() => {
    let cancelled = false;
    let kept: PreviewBase | null = null;
    makeBase(source)
      .then((next) => {
        if (cancelled) return next.source instanceof ImageBitmap ? next.source.close() : undefined;
        kept = next;
        setMade({ source, base: next });
      })
      .catch(() => {
        if (!cancelled) setMade({ source, base: null });
      });
    return () => {
      cancelled = true;
      if (kept?.source instanceof ImageBitmap) kept.source.close();
      else if (kept) {
        kept.source.width = 0;
        kept.source.height = 0;
      }
    };
  }, [source]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !base) return;
    canvas.width = base.width;
    canvas.height = base.height;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, base.width, base.height);
    ctx.drawImage(base.source, 0, 0, base.width, base.height);
    if (lines.length) stampPage(ctx, base.page, base.width / base.page.width, lines, box, style, options);
  }, [base, lines, box, style, options]);

  return (
    <figure className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface-muted p-2 sm:p-3">
      <canvas ref={canvasRef} role="img" aria-label={label} data-testid="watermark-preview" className={base ? "block h-auto max-h-[34rem] w-auto max-w-full bg-white shadow-card" : "hidden"} />
      {!current ? (
        <div className="flex h-64 items-center justify-center text-fg-muted">
          <Spinner />
        </div>
      ) : null}
      {current && !base ? <p className="p-6 text-sm text-danger">{failedText}</p> : null}
      {caption && base ? <figcaption className="text-xs text-fg-subtle">{caption}</figcaption> : null}
    </figure>
  );
}

export type { Source as PreviewSource };
