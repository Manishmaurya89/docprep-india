"use client";

import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/Progress";
import { type PreviewBase, type PreviewSource, makePreviewBase, releasePreviewBase } from "@/features/document-input/preview-base";
import type { LabelBox, WatermarkOptions } from "@/lib/file-processing/watermark/layout";
import { type LabelStyle, stampPage } from "./stamp";

/** Longest side of the preview, in canvas pixels. */
const PREVIEW_SIDE = 1000;

type Source = PreviewSource;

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
    makePreviewBase(source, PREVIEW_SIDE)
      .then((next) => {
        if (cancelled) return releasePreviewBase(next);
        kept = next;
        setMade({ source, base: next });
      })
      .catch(() => {
        if (!cancelled) setMade({ source, base: null });
      });
    return () => {
      cancelled = true;
      if (kept) releasePreviewBase(kept);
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
