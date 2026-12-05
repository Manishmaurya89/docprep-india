import { detectFormat } from "@/lib/file-processing/detect";
import { setImageDpi } from "@/lib/file-processing/dpi";
import { ProcessingError, detail, throwIfAborted } from "@/lib/file-processing/errors";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import { createScaledBitmap } from "@/lib/file-processing/image/render";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import { LIMITS } from "@/lib/file-processing/limits";
import { type LabelBox, type WatermarkLayout, type WatermarkOptions, layoutWatermark } from "@/lib/file-processing/watermark/layout";

export type WatermarkColor = "grey" | "red" | "blue";

export const WATERMARK_INKS: Record<WatermarkColor, string> = { grey: "#4b4b52", red: "#c41a1a", blue: "#1a47c4" };

/** Fonts already on the device, bold, with Devanagari for Hindi text. Nothing is downloaded. */
const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Devanagari", "Nirmala UI", "Kohinoor Devanagari", "Mangal", sans-serif';
/** Size of each line in ems: the text, then a smaller date. */
const LINE_SIZES = [1, 0.75];
const LINE_GAP = 0.25;
const PADDING = 0.3;
/** A thin white edge keeps the text readable where the page is dark. */
const HALO = 0.14;
/** Sharpness of the label put into PDFs (its font size in pixels); it is scaled on each page. */
const PDF_LABEL_PX = 128;
const MAX_LABEL_SIDE = 4096;

export interface LabelStyle {
  color: WatermarkColor;
  /** 0–1: how strongly the label covers what is under it. */
  strength: number;
}

const fontFor = (px: number) => `700 ${px}px ${FONT_FAMILY}`;
const sizeOf = (index: number) => LINE_SIZES[Math.min(index, LINE_SIZES.length - 1)]!;

function scratchContext(width = 1, height = 1): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
  return { canvas, ctx };
}

function release(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

/** The label's size in ems, as this device's fonts draw it. */
export function measureLabel(lines: readonly string[]): LabelBox {
  const { canvas, ctx } = scratchContext();
  const px = 100;
  let width = 0;
  lines.forEach((line, index) => {
    ctx.font = fontFor(px * sizeOf(index));
    width = Math.max(width, ctx.measureText(line).width / px);
  });
  release(canvas);
  const height = lines.reduce((sum, _, index) => sum + sizeOf(index), 0) + LINE_GAP * Math.max(0, lines.length - 1);
  return { width: width + 2 * PADDING, height: height + 2 * PADDING };
}

/** The label drawn at `fontPx`, with its strength already applied, on a transparent canvas. */
export function drawLabel(lines: readonly string[], box: LabelBox, style: LabelStyle, fontPx: number): HTMLCanvasElement {
  const px = Math.max(4, Math.min(fontPx, MAX_LABEL_SIDE / Math.max(box.width, box.height)));
  // Drawn fully opaque first, then laid down at the chosen strength, so the white edge and the ink do not add up where they overlap.
  const ink = scratchContext(box.width * px, box.height * px);
  ink.ctx.textAlign = "center";
  ink.ctx.textBaseline = "middle";
  ink.ctx.lineJoin = "round";
  let y = PADDING * px;
  lines.forEach((line, index) => {
    const size = sizeOf(index) * px;
    ink.ctx.font = fontFor(size);
    const middle = y + size / 2;
    ink.ctx.lineWidth = HALO * size * 2;
    ink.ctx.strokeStyle = "#ffffff";
    ink.ctx.strokeText(line, ink.canvas.width / 2, middle);
    ink.ctx.fillStyle = WATERMARK_INKS[style.color];
    ink.ctx.fillText(line, ink.canvas.width / 2, middle);
    y += size + LINE_GAP * px;
  });
  const out = scratchContext(ink.canvas.width, ink.canvas.height);
  out.ctx.globalAlpha = Math.min(1, Math.max(0, style.strength));
  out.ctx.drawImage(ink.canvas, 0, 0);
  release(ink.canvas);
  return out.canvas;
}

/** Draws every copy of the label. `scale` is canvas pixels per page unit. */
export function stampCanvas(ctx: CanvasRenderingContext2D, layout: WatermarkLayout, label: CanvasImageSource, scale: number): void {
  const width = layout.width * scale;
  const height = layout.height * scale;
  const turn = (-layout.angle * Math.PI) / 180;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  for (const centre of layout.centres) {
    ctx.setTransform(1, 0, 0, 1, centre.x * scale, centre.y * scale);
    ctx.rotate(turn);
    ctx.drawImage(label, -width / 2, -height / 2, width, height);
  }
  ctx.restore();
}

/** Lays out and draws the watermark over a canvas showing a page of `page` units at `scale` pixels per unit. */
export function stampPage(ctx: CanvasRenderingContext2D, page: { width: number; height: number }, scale: number, lines: readonly string[], box: LabelBox, style: LabelStyle, options: WatermarkOptions): void {
  const layout = layoutWatermark(page, box, options);
  const label = drawLabel(lines, box, style, layout.fontSize * scale);
  try {
    stampCanvas(ctx, layout, label, scale);
  } finally {
    release(label);
  }
}

/** The label as a PNG for watermarkPdf. */
export async function labelPng(lines: readonly string[], box: LabelBox, style: LabelStyle): Promise<Uint8Array> {
  const canvas = drawLabel(lines, box, style, PDF_LABEL_PX);
  try {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (detectFormat(bytes) !== "png") throw new ProcessingError("encode-unsupported", detail("outputUnverifiable"));
    return bytes;
  } finally {
    release(canvas);
  }
}

export interface WatermarkedImage {
  blob: Blob;
  format: "jpeg" | "png";
  width: number;
  height: number;
}

/**
 * The photo with the watermark drawn into its pixels, so it cannot be lifted
 * off. Transparent images stay PNG; everything else becomes a JPEG. Very large
 * photos are made smaller to fit what a phone browser can draw. Location and
 * camera details are not copied.
 */
export async function watermarkImage(
  image: InspectedImage,
  lines: readonly string[],
  style: LabelStyle,
  options: WatermarkOptions,
  signal?: AbortSignal,
): Promise<WatermarkedImage> {
  const fit = Math.min(1, Math.sqrt(LIMITS.maxCanvasPixels / (image.width * image.height)));
  const width = Math.max(1, Math.floor(image.width * fit));
  const height = Math.max(1, Math.floor(image.height * fit));
  const format = image.hasAlpha ? "png" : "jpeg";
  const bitmap = await createScaledBitmap(image.file, { width, height });
  throwIfAborted(signal);
  const { canvas, ctx } = scratchContext(width, height);
  try {
    if (format === "jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    stampPage(ctx, { width, height }, 1, lines, measureLabel(lines), style, options);
    throwIfAborted(signal);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, `image/${format}`, format === "jpeg" ? 0.92 : undefined));
    if (!blob) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
    let bytes = new Uint8Array(await blob.arrayBuffer());
    const meta = readImageMetadata(bytes);
    if (detectFormat(bytes) !== format || meta?.width !== width || meta.height !== height) {
      throw new ProcessingError("encode-unsupported", detail("outputUnverifiable"));
    }
    // Keeps the print size of scans that recorded one.
    if (image.dpi?.x) bytes = setImageDpi(bytes, image.dpi.x * fit) as Uint8Array<ArrayBuffer>;
    return { blob: new Blob([bytes], { type: `image/${format}` }), format, width, height };
  } finally {
    bitmap.close();
    release(canvas);
  }
}
