import { detectFormat } from "@/lib/file-processing/detect";
import { ProcessingError, detail } from "@/lib/file-processing/errors";
import { ASCENT, FILL_COLORS, type FillItem, LINE_HEIGHT } from "@/lib/file-processing/pdf/fill-layout";
import type { FillPicture } from "@/lib/file-processing/pdf/operations";

/** Fonts already on the device, with Devanagari for Hindi. Nothing is downloaded. */
export const FILL_FONTS = 'Helvetica, Arial, "Noto Sans", "Noto Sans Devanagari", "Nirmala UI", "Kohinoor Devanagari", "Mangal", system-ui, sans-serif';
/** Pixels per point: sharp when printed. */
const PX_PER_PT = 4;

/** Text the PDF's standard fonts cannot write, drawn with this device's fonts as a PNG of its size in points. */
export async function textPicture(item: Pick<FillItem, "text" | "size" | "color">): Promise<FillPicture> {
  const lines = item.text.split(/\r?\n/);
  const px = item.size * PX_PER_PT;
  const font = `${px}px ${FILL_FONTS}`;
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) throw new ProcessingError("out-of-memory", detail("noDrawingSurface"));
  measure.font = font;
  const width = Math.max(1, Math.ceil(Math.max(...lines.map((line) => measure.measureText(line).width)) + px * 0.1));
  const height = Math.max(1, Math.ceil(px * (ASCENT + (lines.length - 1) * LINE_HEIGHT + 0.35)));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new ProcessingError("out-of-memory", detail("noDrawingSurface"));
    ctx.font = font;
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = `rgb(${FILL_COLORS[item.color].map((c) => Math.round(c * 255)).join(" ")})`;
    lines.forEach((line, index) => ctx.fillText(line, 0, px * (ASCENT + index * LINE_HEIGHT)));
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
    const png = new Uint8Array(await blob.arrayBuffer());
    if (detectFormat(png) !== "png") throw new ProcessingError("encode-unsupported", detail("outputUnverifiable"));
    return { png, width: width / PX_PER_PT, height: height / PX_PER_PT };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
