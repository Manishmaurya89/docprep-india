import { PDFDocument, type PDFPage, concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState } from "pdf-lib";
import { ProcessingError, throwIfAborted } from "../errors";
import { packBilevel } from "../image/tone";
import { type PdfJsDocument, closePdf, openPdfForRendering } from "./pdfjs";

/**
 * Strongest PDF compression: renders every page to a JPEG and rebuilds the
 * document. Text stops being selectable/searchable, and links and forms are
 * lost. The UI must explain this before running it. Browser only.
 */
export interface RasterizeOptions {
  dpi: number;
  quality: number;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
  /**
   * Draws on each page after it is rendered, before it is saved. `shown` is
   * the page's size in points as it is shown; `scale` is canvas pixels per
   * point; `pageIndex` counts from 0.
   */
  drawOver?: (ctx: CanvasRenderingContext2D, shown: { width: number; height: number }, scale: number, pageIndex: number) => void;
  /**
   * How each page is stored: a JPEG (default), or one bit per pixel, black or
   * white, compressed without loss (for pages drawOver made black and white:
   * sharp and far smaller than a JPEG of the same page).
   */
  encode?: "jpeg" | "bilevel";
}

/** Puts a black-and-white canvas on the page as a 1-bit image filling it. */
function drawBilevel(output: PDFDocument, target: PDFPage, ctx: CanvasRenderingContext2D, width: number, height: number) {
  const { canvas } = ctx;
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const stream = output.context.flateStream(packBilevel(pixels, canvas.width, canvas.height), {
    Type: "XObject",
    Subtype: "Image",
    Width: canvas.width,
    Height: canvas.height,
    ColorSpace: "DeviceGray",
    BitsPerComponent: 1,
  });
  const name = target.node.newXObject("Im", output.context.register(stream));
  target.pushOperators(pushGraphicsState(), concatTransformationMatrix(width, 0, 0, height, 0, 0), drawObject(name), popGraphicsState());
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) return reject(new ProcessingError("out-of-memory"));
        resolve(new Uint8Array(await blob.arrayBuffer()));
      },
      "image/jpeg",
      quality,
    );
  });
}

export async function rasterizePdf(bytes: Uint8Array, options: RasterizeOptions): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const source = await openPdfForRendering(bytes);
  try {
    return await rasterizeDocument(source, options);
  } finally {
    await closePdf(source);
  }
}

/**
 * The same, from a PDF already opened with PDF.js (for example with its
 * password). The document is left open. The new PDF has no password.
 */
export async function rasterizeDocument(source: PdfJsDocument, options: RasterizeOptions): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const output = await PDFDocument.create({ updateMetadata: false });
  const total = source.numPages;
  for (let pageNumber = 1; pageNumber <= total; pageNumber++) {
    throwIfAborted(options.signal);
    const page = await source.getPage(pageNumber);
    const pointsViewport = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: options.dpi / 72 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    await page.render({ canvas, viewport, background: "#ffffff" }).promise;
    const bilevel = options.encode === "bilevel";
    if (options.drawOver || bilevel) {
      const ctx = canvas.getContext("2d", { willReadFrequently: bilevel });
      if (!ctx) throw new ProcessingError("out-of-memory");
      options.drawOver?.(ctx, { width: pointsViewport.width, height: pointsViewport.height }, canvas.width / pointsViewport.width, pageNumber - 1);
      if (bilevel) {
        const target = output.addPage([pointsViewport.width, pointsViewport.height]);
        drawBilevel(output, target, ctx, pointsViewport.width, pointsViewport.height);
      }
    }
    if (!bilevel) {
      const jpeg = await canvasToJpeg(canvas, options.quality);
      const image = await output.embedJpg(jpeg);
      const target = output.addPage([pointsViewport.width, pointsViewport.height]);
      target.drawImage(image, { x: 0, y: 0, width: pointsViewport.width, height: pointsViewport.height });
    }
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();
    options.onProgress?.(pageNumber, total);
  }
  const result = await output.save({ useObjectStreams: true });
  return { bytes: result, pageCount: total };
}
