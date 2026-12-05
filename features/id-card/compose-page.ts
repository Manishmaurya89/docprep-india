import { detectFormat } from "@/lib/file-processing/detect";
import { setImageDpi } from "@/lib/file-processing/dpi";
import { ProcessingError, detail, throwIfAborted } from "@/lib/file-processing/errors";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import { type PlacedRect, ID_CARD_PAGE, pixelsFor } from "@/lib/file-processing/pdf/id-card-layout";

/** Resolution of the JPG page: sharp enough to print a card's small text, small enough to send. */
export const PAGE_DPI = 200;

export interface PlacedSide {
  /** The cropped side, already upright (JPEG). */
  blob: Blob;
  /** Where it goes, in PDF points from the page's top-left corner. */
  rect: PlacedRect;
}

/**
 * Draws the card sides on a white A4 page and returns it as a JPEG that
 * records its DPI, so it prints at A4. Runs on this device; the result is
 * read back to check it really is a JPEG of the expected size.
 */
export async function composeCardPage(sides: readonly PlacedSide[], signal?: AbortSignal): Promise<Uint8Array> {
  const [pageWidth, pageHeight] = ID_CARD_PAGE;
  const scale = PAGE_DPI / 72;
  const canvas = document.createElement("canvas");
  canvas.width = pixelsFor(pageWidth, PAGE_DPI);
  canvas.height = pixelsFor(pageHeight, PAGE_DPI);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
  try {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    for (const side of sides) {
      throwIfAborted(signal);
      const bitmap = await createImageBitmap(side.blob);
      try {
        const { x, y, width, height } = side.rect;
        ctx.drawImage(bitmap, Math.round(x * scale), Math.round(y * scale), Math.round(width * scale), Math.round(height * scale));
      } finally {
        bitmap.close();
      }
    }
    throwIfAborted(signal);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const meta = readImageMetadata(bytes);
    if (detectFormat(bytes) !== "jpeg" || meta?.width !== canvas.width || meta.height !== canvas.height) {
      throw new ProcessingError("encode-unsupported", detail("outputUnverifiable"));
    }
    return setImageDpi(bytes, PAGE_DPI);
  } finally {
    // Frees the canvas memory at once (Safari keeps it otherwise).
    canvas.width = 0;
    canvas.height = 0;
  }
}
