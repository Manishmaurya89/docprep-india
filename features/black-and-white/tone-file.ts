import { detectFormat } from "@/lib/file-processing/detect";
import { setImageDpi } from "@/lib/file-processing/dpi";
import { ProcessingError, detail, throwIfAborted } from "@/lib/file-processing/errors";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import { createScaledBitmap } from "@/lib/file-processing/image/render";
import { type Darkness, toBlackAndWhite, toGrey } from "@/lib/file-processing/image/tone";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import { LIMITS } from "@/lib/file-processing/limits";

export type ToneMode = "grey" | "bw";

export interface TonedImage {
  blob: Blob;
  format: "jpeg" | "png";
  width: number;
  height: number;
}

/** Changes what is drawn on the canvas to grey or to black and white. */
export function applyTone(ctx: CanvasRenderingContext2D, mode: ToneMode, darkness: Darkness): void {
  const { width, height } = ctx.canvas;
  const pixels = ctx.getImageData(0, 0, width, height);
  if (mode === "grey") toGrey(pixels.data, width, height);
  else toBlackAndWhite(pixels.data, width, height, darkness);
  ctx.putImageData(pixels, 0, 0);
}

/** The format the photo is saved in: PNG stays PNG (and grey keeps transparency), everything else becomes JPG. */
export function tonedFormat(image: Pick<InspectedImage, "format" | "hasAlpha">, mode: ToneMode): "jpeg" | "png" {
  return image.format === "png" || (image.hasAlpha && mode === "grey") ? "png" : "jpeg";
}

/**
 * The photo in grey or in black and white, the same size (very large photos
 * are made smaller to fit what a phone browser can draw). Location and camera
 * details are not copied; a recorded DPI is kept.
 */
export async function toneImage(image: InspectedImage, mode: ToneMode, darkness: Darkness, signal?: AbortSignal): Promise<TonedImage> {
  const fit = Math.min(1, Math.sqrt(LIMITS.maxCanvasPixels / (image.width * image.height)));
  const width = Math.max(1, Math.floor(image.width * fit));
  const height = Math.max(1, Math.floor(image.height * fit));
  const format = tonedFormat(image, mode);
  const bitmap = await createScaledBitmap(image.file, { width, height });
  throwIfAborted(signal);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
    if (format === "jpeg" || mode === "bw") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    applyTone(ctx, mode, darkness);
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
