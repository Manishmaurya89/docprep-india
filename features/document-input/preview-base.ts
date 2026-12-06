import { createScaledBitmap } from "@/lib/file-processing/image/render";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import type { PdfJsDocument } from "@/lib/file-processing/pdf/pdfjs";

export interface Size {
  width: number;
  height: number;
}

/** A small copy of the photo or of page 1 to draw previews from, and the size of the real page in its own units. */
export interface PreviewBase {
  source: ImageBitmap | HTMLCanvasElement;
  width: number;
  height: number;
  page: Size;
}

export type PreviewSource = { kind: "image"; image: InspectedImage } | { kind: "pdf"; doc: PdfJsDocument };

/** Draws the photo, or page 1 of the PDF, with its longest side at most `side` pixels. */
export async function makePreviewBase(source: PreviewSource, side: number): Promise<PreviewBase> {
  if (source.kind === "image") {
    const { image } = source;
    const fit = Math.min(1, side / Math.max(image.width, image.height));
    const bitmap = await createScaledBitmap(image.file, { width: image.width * fit, height: image.height * fit });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, page: { width: image.width, height: image.height } };
  }
  const page = await source.doc.getPage(1);
  const shown = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: side / Math.max(shown.width, shown.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  await page.render({ canvas, viewport, background: "#ffffff" }).promise;
  return { source: canvas, width: canvas.width, height: canvas.height, page: { width: shown.width, height: shown.height } };
}

export function releasePreviewBase(base: PreviewBase): void {
  if (base.source instanceof ImageBitmap) base.source.close();
  else {
    base.source.width = 0;
    base.source.height = 0;
  }
}
