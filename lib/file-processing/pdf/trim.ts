import { ProcessingError, throwIfAborted } from "../errors";
import type { UserBox } from "./operations";
import { boundsToUserBox, contentBounds } from "./page-fit";
import { closePdf, openPdfForRendering } from "./pdfjs";

/** Pages are looked at this small: enough to find the edge of the writing, quick even for long PDFs. */
const LOOK_SCALE = 0.75;
/** White kept around the content, in points (about 3 mm). */
const PAD = 8.5;

/**
 * For each page, the part with anything on it (white edges cut off), or null
 * for a blank page. Browser only: pages are drawn with PDF.js.
 */
export async function findPageContent(bytes: Uint8Array, options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {}): Promise<(UserBox | null)[]> {
  const doc = await openPdfForRendering(bytes);
  try {
    const boxes: (UserBox | null)[] = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      throwIfAborted(options.signal);
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: LOOK_SCALE, rotation: 0 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      await page.render({ canvas, viewport, background: "#ffffff" }).promise;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new ProcessingError("out-of-memory");
      const bounds = contentBounds(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
      const view = page.view as [number, number, number, number];
      boxes.push(bounds ? boundsToUserBox(bounds, view, canvas.width / (view[2] - view[0]), PAD) : null);
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
      options.onProgress?.(pageNumber, doc.numPages);
    }
    return boxes;
  } finally {
    await closePdf(doc);
  }
}
