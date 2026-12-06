import { createScaledBitmap } from "@/lib/file-processing/image/render";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import type { PdfJsDocument } from "@/lib/file-processing/pdf/pdfjs";

export type PageSource = { kind: "image"; image: InspectedImage } | { kind: "pdf"; doc: PdfJsDocument };

/**
 * Draws the photo, or page `page` (0-based) of the PDF as it is shown, into
 * the canvas with its longest side `side` pixels. Returns the page's shown
 * size in its own units (pixels for a photo, points for a PDF page).
 */
export async function drawPageInto(canvas: HTMLCanvasElement, source: PageSource, page: number, side: number): Promise<{ width: number; height: number }> {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  if (source.kind === "image") {
    const { image } = source;
    const fit = Math.min(1, side / Math.max(image.width, image.height));
    const bitmap = await createScaledBitmap(image.file, { width: image.width * fit, height: image.height * fit });
    try {
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0);
    } finally {
      bitmap.close();
    }
    return { width: image.width, height: image.height };
  }
  const pdfPage = await source.doc.getPage(page + 1);
  const shown = pdfPage.getViewport({ scale: 1 });
  const viewport = pdfPage.getViewport({ scale: side / Math.max(shown.width, shown.height) });
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  await pdfPage.render({ canvas, viewport, background: "#ffffff" }).promise;
  return { width: shown.width, height: shown.height };
}
