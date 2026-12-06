import { ProcessingError, throwIfAborted } from "@/lib/file-processing/errors";
import { createScaledBitmap } from "@/lib/file-processing/image/render";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import { OCR_MAX_PIXELS, type OcrLanguage, createOcrReader, ocrScale } from "@/lib/file-processing/ocr/tesseract";
import { type PdfJsDocument, renderPage } from "@/lib/file-processing/pdf/pdfjs";
import { pageRenderSize } from "@/lib/file-processing/pdf/to-images";
import { countText } from "./ocr-text";

/** PDF pages are drawn at this resolution for reading: what Tesseract reads best. */
export const OCR_DPI = 300;

export interface OcrPage {
  pageNumber: number;
  text: string;
  confidence: number;
}

export interface OcrResult {
  pages: OcrPage[];
  words: number;
  characters: number;
  /** Mean confidence (0–100) over the pages with text, weighted by their length. */
  confidence: number;
}

export type OcrSource = { kind: "image"; image: InspectedImage } | { kind: "pdf"; doc: PdfJsDocument; pages: readonly number[] };

export type OcrStep = { stage: "loading"; share: number } | { stage: "reading"; done: number; total: number };

function blankCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ProcessingError("out-of-memory");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}

/** The photo, turned upright and at a size Tesseract reads well, on white. */
async function imageCanvas(image: InspectedImage): Promise<HTMLCanvasElement> {
  const scale = ocrScale(image.width, image.height);
  const bitmap = await createScaledBitmap(image.file, { width: image.width * scale, height: image.height * scale });
  try {
    const { canvas, ctx } = blankCanvas(bitmap.width, bitmap.height);
    ctx.drawImage(bitmap, 0, 0);
    return canvas;
  } finally {
    bitmap.close();
  }
}

async function pdfPageCanvas(doc: PdfJsDocument, pageNumber: number): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1, rotation: page.rotate });
  page.cleanup();
  const size = pageRenderSize(base.width, base.height, OCR_DPI, { maxPixels: OCR_MAX_PIXELS, maxSide: 6000 });
  return renderPage(doc, pageNumber, { scale: size.scale });
}

/** Reads the text in a photo or in some pages of a PDF, on this device. */
export async function readText(source: OcrSource, language: OcrLanguage, options: { signal?: AbortSignal; onStep?: (step: OcrStep) => void } = {}): Promise<OcrResult> {
  const { signal, onStep } = options;
  const pageNumbers = source.kind === "image" ? [1] : source.pages;
  if (!pageNumbers.length) throw new ProcessingError("page-range");
  onStep?.({ stage: "loading", share: 0 });
  const reader = await createOcrReader(language, { signal, onLoading: (share) => onStep?.({ stage: "loading", share }) });
  const pages: OcrPage[] = [];
  try {
    for (const [index, pageNumber] of pageNumbers.entries()) {
      throwIfAborted(signal);
      onStep?.({ stage: "reading", done: index, total: pageNumbers.length });
      const canvas = source.kind === "image" ? await imageCanvas(source.image) : await pdfPageCanvas(source.doc, pageNumber);
      try {
        const found = await reader.read(canvas, signal);
        pages.push({ pageNumber, ...found });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
  } finally {
    reader.close();
  }
  onStep?.({ stage: "reading", done: pageNumbers.length, total: pageNumbers.length });
  return summarise(pages);
}

export function summarise(pages: OcrPage[]): OcrResult {
  let words = 0;
  let characters = 0;
  let weighted = 0;
  for (const page of pages) {
    const counts = countText(page.text);
    words += counts.words;
    characters += counts.characters;
    weighted += page.confidence * counts.characters;
  }
  return { pages, words, characters, confidence: characters ? weighted / characters : 0 };
}
