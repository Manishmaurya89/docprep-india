import { detectFormat } from "@/lib/file-processing/detect";
import { ProcessingError, detail } from "@/lib/file-processing/errors";
import { createScaledBitmap } from "@/lib/file-processing/image/render";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import { type Rgb, extractInk } from "@/lib/file-processing/signature/ink";

/**
 * Makes the signature picture — a PNG with a transparent background, cropped
 * to the ink — from a drawing, a typed name or a photo. Everything happens in
 * this page's memory; nothing is stored or sent.
 */

export interface SignatureImage {
  png: Uint8Array;
  blob: Blob;
  width: number;
  height: number;
}

export const INKS = { black: [24, 24, 27], blue: [23, 50, 158] } as const satisfies Record<string, Rgb>;
export type InkColor = keyof typeof INKS;
export const inkCss = (ink: InkColor) => `rgb(${INKS[ink].join(" ")})`;

/** A drawn line: points as fractions of the pad's width (y too, so the shape is kept). */
export type Stroke = { x: number; y: number }[];

/** Pen width as a share of the pad's width. */
export const PEN_WIDTH = 0.0075;
/** Width of the pad in output pixels: enough for a sharp print at signature size. */
const DRAWN_SCALE = 1600;
const TYPED_SIZE = 120;
const PHOTO_MAX_SIDE = 1600;

/** Handwriting fonts that come with Windows, macOS, iOS and Android; nothing is downloaded. */
export const SCRIPT_FONTS = `"Segoe Script", "Snell Roundhand", "Bradley Hand", "Lucida Handwriting", "Brush Script MT", "Dancing Script", cursive`;

async function encode(canvas: HTMLCanvasElement): Promise<SignatureImage> {
  try {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
    const png = new Uint8Array(await blob.arrayBuffer());
    if (detectFormat(png) !== "png") throw new ProcessingError("encode-unsupported", detail("outputUnverifiable"));
    return { png, blob, width: canvas.width, height: canvas.height };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function surface(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ProcessingError("out-of-memory", detail("noDrawingSurface"));
  return [canvas, ctx];
}

/** Smooth lines through the points (curves between midpoints), as on the pad. `scale` turns pad units into pixels. */
export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: readonly Stroke[], scale: number, color: string): void {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = PEN_WIDTH * scale;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  for (const stroke of strokes) {
    const [first] = stroke;
    if (!first) continue;
    if (stroke.length === 1) {
      ctx.beginPath();
      ctx.arc(first.x * scale, first.y * scale, (PEN_WIDTH * scale) / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(first.x * scale, first.y * scale);
    for (let i = 1; i < stroke.length - 1; i++) {
      const point = stroke[i]!;
      const next = stroke[i + 1]!;
      ctx.quadraticCurveTo(point.x * scale, point.y * scale, ((point.x + next.x) / 2) * scale, ((point.y + next.y) / 2) * scale);
    }
    const last = stroke[stroke.length - 1]!;
    ctx.lineTo(last.x * scale, last.y * scale);
    ctx.stroke();
  }
}

export async function signatureFromStrokes(strokes: readonly Stroke[], ink: InkColor): Promise<SignatureImage | null> {
  const points = strokes.flat();
  if (!points.length) return null;
  const margin = PEN_WIDTH * 1.5;
  const left = Math.min(...points.map((p) => p.x)) - margin;
  const top = Math.min(...points.map((p) => p.y)) - margin;
  const right = Math.max(...points.map((p) => p.x)) + margin;
  const bottom = Math.max(...points.map((p) => p.y)) + margin;
  const [canvas, ctx] = surface((right - left) * DRAWN_SCALE, (bottom - top) * DRAWN_SCALE);
  ctx.translate(-left * DRAWN_SCALE, -top * DRAWN_SCALE);
  drawStrokes(ctx, strokes, DRAWN_SCALE, inkCss(ink));
  return encode(canvas);
}

export async function signatureFromText(text: string, ink: InkColor): Promise<SignatureImage | null> {
  const name = text.trim();
  if (!name) return null;
  const font = `${TYPED_SIZE}px ${SCRIPT_FONTS}`;
  const [measure, measureCtx] = surface(1, 1);
  measureCtx.font = font;
  const metrics = measureCtx.measureText(name);
  measure.width = 0;
  const margin = TYPED_SIZE * 0.15;
  const left = Math.max(0, metrics.actualBoundingBoxLeft);
  const ascent = Math.max(metrics.actualBoundingBoxAscent, TYPED_SIZE * 0.5);
  const width = left + Math.max(metrics.actualBoundingBoxRight, metrics.width) + margin * 2;
  const height = ascent + Math.max(0, metrics.actualBoundingBoxDescent) + margin * 2;
  const [canvas, ctx] = surface(width, height);
  ctx.font = font;
  ctx.fillStyle = inkCss(ink);
  ctx.fillText(name, margin + left, margin + ascent);
  return encode(canvas);
}

/** Removes the paper from a photo or scan of a signature and recolours the ink. */
export async function signatureFromPhoto(image: InspectedImage, ink: InkColor): Promise<SignatureImage> {
  const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(image.width, image.height));
  const bitmap = await createScaledBitmap(image.file, { width: image.width * scale, height: image.height * scale });
  let pixels: ImageData;
  const [source, sourceCtx] = surface(bitmap.width, bitmap.height);
  try {
    sourceCtx.drawImage(bitmap, 0, 0);
    pixels = sourceCtx.getImageData(0, 0, source.width, source.height);
  } finally {
    bitmap.close();
    source.width = 0;
    source.height = 0;
  }
  const found = extractInk(pixels.data, pixels.width, pixels.height, INKS[ink]);
  if (!found) throw new ProcessingError("invalid-option", detail("noInkFound"));
  const [canvas, ctx] = surface(found.width, found.height);
  ctx.putImageData(new ImageData(found.data, found.width, found.height), 0, 0);
  return encode(canvas);
}
