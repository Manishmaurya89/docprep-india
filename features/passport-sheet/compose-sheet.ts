import { detectFormat } from "@/lib/file-processing/detect";
import { setImageDpi } from "@/lib/file-processing/dpi";
import { ProcessingError, detail, throwIfAborted } from "@/lib/file-processing/errors";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import type { SheetLayout } from "@/lib/file-processing/photo-sheet";
import { pixelsForMm } from "@/lib/file-processing/print-size";

/** Photo labs print at 300 DPI; the sheet says so, so it prints at its real size. */
export const SHEET_DPI = 300;

/**
 * Draws the photo at every place on a white sheet and returns it as a JPEG
 * that records its DPI. The result is read back to check it really is a
 * JPEG of the expected size.
 */
export async function composeSheet(photo: Blob, layout: SheetLayout, cutLines: boolean, signal?: AbortSignal): Promise<Uint8Array> {
  const px = (mm: number) => (mm / 25.4) * SHEET_DPI;
  const canvas = document.createElement("canvas");
  canvas.width = pixelsForMm(layout.sheet.width, SHEET_DPI);
  canvas.height = pixelsForMm(layout.sheet.height, SHEET_DPI);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
  const bitmap = await createImageBitmap(photo);
  try {
    throwIfAborted(signal);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.strokeStyle = "#b8b8b8";
    ctx.lineWidth = 1;
    for (const place of layout.photos) {
      const x = Math.round(px(place.x));
      const y = Math.round(px(place.y));
      const width = Math.round(px(place.x + place.width)) - x;
      const height = Math.round(px(place.y + place.height)) - y;
      ctx.drawImage(bitmap, x, y, width, height);
      if (cutLines) ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    }
    throwIfAborted(signal);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const meta = readImageMetadata(bytes);
    if (detectFormat(bytes) !== "jpeg" || meta?.width !== canvas.width || meta.height !== canvas.height) {
      throw new ProcessingError("encode-unsupported", detail("outputUnverifiable"));
    }
    return setImageDpi(bytes, SHEET_DPI);
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}
