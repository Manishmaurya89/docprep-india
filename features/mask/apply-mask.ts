import { detectFormat } from "@/lib/file-processing/detect";
import { setImageDpi } from "@/lib/file-processing/dpi";
import { ProcessingError, detail, throwIfAborted } from "@/lib/file-processing/errors";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import { createScaledBitmap } from "@/lib/file-processing/image/render";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import { LIMITS } from "@/lib/file-processing/limits";
import { type MaskBox, boxPixels } from "@/lib/file-processing/mask-boxes";

export type MaskColor = "black" | "white";
export const MASK_FILL: Record<MaskColor, string> = { black: "#000000", white: "#ffffff" };

export interface MaskedImage {
  blob: Blob;
  format: "jpeg" | "png";
  width: number;
  height: number;
}

/** Paints the boxes over what is drawn on a `width` × `height` canvas. */
export function drawMasks(ctx: CanvasRenderingContext2D, boxes: readonly MaskBox[], color: MaskColor, width: number, height: number): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = MASK_FILL[color];
  for (const box of boxes) {
    const rect = boxPixels(box, width, height);
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  }
  ctx.restore();
}

/**
 * The photo with the boxes painted into its pixels, so what is under them is
 * gone. A new file is made: camera details and the small preview copy some
 * photos carry (which would still show everything) are not copied.
 */
export async function maskImage(image: InspectedImage, boxes: readonly MaskBox[], color: MaskColor, signal?: AbortSignal): Promise<MaskedImage> {
  const fit = Math.min(1, Math.sqrt(LIMITS.maxCanvasPixels / (image.width * image.height)));
  const width = Math.max(1, Math.floor(image.width * fit));
  const height = Math.max(1, Math.floor(image.height * fit));
  const format = image.format === "png" || image.hasAlpha ? "png" : "jpeg";
  const bitmap = await createScaledBitmap(image.file, { width, height });
  throwIfAborted(signal);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
    if (format === "jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    drawMasks(ctx, boxes, color, width, height);
    throwIfAborted(signal);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, `image/${format}`, format === "jpeg" ? 0.92 : undefined));
    if (!blob) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
    let bytes = new Uint8Array(await blob.arrayBuffer());
    const meta = readImageMetadata(bytes);
    if (detectFormat(bytes) !== format || meta?.width !== width || meta.height !== height) {
      throw new ProcessingError("encode-unsupported", detail("outputUnverifiable"));
    }
    if (image.dpi?.x) bytes = setImageDpi(bytes, image.dpi.x * fit) as Uint8Array<ArrayBuffer>;
    return { blob: new Blob([bytes], { type: `image/${format}` }), format, width, height };
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}
