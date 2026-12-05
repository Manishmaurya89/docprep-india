import { throwIfAborted } from "../errors";
import type { PdfJsDocument } from "./pdfjs";

/**
 * Copies the text out of a PDF with PDF.js, in this browser. Only text that is
 * really in the file comes out: a scanned page is a picture, so it gives none
 * (this tool does not read pictures of text).
 */

/** The parts of a PDF.js text item used here. */
export interface TextPiece {
  str: string;
  /** [a, b, c, d, x, y]: y is the baseline, measured up from the bottom of the page. */
  transform: number[];
  height: number;
  /** PDF.js sets this when a line ends after the piece. */
  hasEOL?: boolean;
}

/**
 * Joins PDF.js text pieces into lines. A line ends where PDF.js says so, or
 * where the next piece starts on a different baseline (more than half a line
 * away). Spaces at line ends are trimmed and runs of blank lines kept to one.
 */
export function piecesToText(pieces: readonly TextPiece[]): string {
  let out = "";
  let lastY: number | null = null;
  let lastHeight = 0;
  for (const piece of pieces) {
    const y = piece.transform[5] ?? 0;
    const height = Math.abs(piece.height) || lastHeight || 10;
    if (lastY !== null && !out.endsWith("\n") && Math.abs(y - lastY) > Math.max(height, lastHeight) / 2) out += "\n";
    out += piece.str;
    if (piece.hasEOL) out += "\n";
    if (piece.str || piece.hasEOL) {
      lastY = y;
      lastHeight = height;
    }
  }
  return tidy(out);
}

function tidy(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(/[ \t ]+$/u, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface PageText {
  pageNumber: number;
  text: string;
}

export interface PdfTextResult {
  pages: PageText[];
  /** Characters other than spaces, over all pages. */
  characters: number;
  words: number;
}

export async function pdfToText(
  doc: PdfJsDocument,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<PdfTextResult> {
  const pages: PageText[] = [];
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
    throwIfAborted(signal);
    onProgress?.(pageNumber - 1, doc.numPages);
    const page = await doc.getPage(pageNumber);
    try {
      const content = await page.getTextContent();
      const pieces = content.items.filter((item): item is TextPiece & (typeof content.items)[number] => "str" in item);
      pages.push({ pageNumber, text: piecesToText(pieces) });
    } finally {
      page.cleanup();
    }
  }
  onProgress?.(doc.numPages, doc.numPages);
  const all = pages.map((page) => page.text).join("\n");
  return { pages, characters: all.replace(/\s+/gu, "").length, words: all.split(/\s+/u).filter(Boolean).length };
}

/** All the pages as one text, with a "Page N" heading above each when `headings` is on. */
export function joinPages(pages: readonly PageText[], headings: boolean, heading: (pageNumber: number) => string): string {
  if (!headings) return pages.map((page) => page.text).filter(Boolean).join("\n\n");
  return pages.map((page) => `${heading(page.pageNumber)}\n\n${page.text}`.trim()).join("\n\n\n");
}

/** True when the PDF has (almost) no text: most likely scanned pages. */
export function looksScanned(result: PdfTextResult): boolean {
  return result.characters < Math.max(1, result.pages.length) * 10;
}
