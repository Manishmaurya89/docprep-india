import { ProcessingError, detail } from "@/lib/file-processing/errors";
import { setImageDpi } from "@/lib/file-processing/dpi";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import type { ImageFormat } from "@/lib/file-processing/detect";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import { removeImageDetails } from "@/lib/file-processing/metadata/image-details";

export type DpiFormat = Extract<ImageFormat, "jpeg" | "png">;

export interface DpiCopy {
  blob: Blob;
  format: DpiFormat;
  width: number;
  height: number;
  dpi: number;
  /** The pixels are the original's, byte for byte (only the header changed). */
  samePixels: boolean;
}

/** JPG and PNG keep their pixels; WebP (which has no DPI apps read) and opened HEIC, TIFF… copies are saved as `format`. */
export function keepsPixels(image: InspectedImage): boolean {
  return image.format === "jpeg" || image.format === "png";
}

/**
 * A copy of the picture that says `dpi`, without its hidden details. JPG and
 * PNG files are not re-encoded: their details are removed and the DPI written
 * into the header. Anything else is drawn again as a high-quality JPG or PNG.
 */
export async function makeDpiCopy(image: InspectedImage, dpi: number, format: DpiFormat, signal?: AbortSignal): Promise<DpiCopy> {
  let bytes: Uint8Array | null = null;
  let samePixels = false;
  if (keepsPixels(image)) {
    const original = new Uint8Array(await image.file.arrayBuffer());
    bytes = removeImageDetails(original, image.format, image.orientation);
    samePixels = bytes !== null;
  }
  let outputFormat: DpiFormat = keepsPixels(image) ? (image.format as DpiFormat) : format;
  if (!bytes) {
    const { processImage } = await import("@/lib/file-processing/image/processor");
    const made = await processImage(
      image.file,
      {
        kind: "transform",
        transform: { rotation: 0, output: { width: image.width, height: image.height }, background: image.hasAlpha && outputFormat === "jpeg" ? "#ffffff" : null },
        format: outputFormat,
        quality: 0.95,
      },
      { signal },
    );
    bytes = new Uint8Array(await made.blob.arrayBuffer());
    outputFormat = made.format as DpiFormat;
  }
  const out = setImageDpi(bytes, dpi);
  const check = readImageMetadata(out);
  if (!check || check.dpi?.x !== dpi || check.dpi.y !== dpi) throw new ProcessingError("unknown", detail("outputCheckFailed"));
  return {
    blob: new Blob([out as BlobPart], { type: outputFormat === "jpeg" ? "image/jpeg" : "image/png" }),
    format: outputFormat,
    width: image.width,
    height: image.height,
    dpi,
    samePixels,
  };
}
