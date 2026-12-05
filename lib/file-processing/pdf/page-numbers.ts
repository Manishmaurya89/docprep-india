/**
 * Page numbers: which pages get one, what each says and where it sits. Works
 * on the page as it is shown (after /Rotate), with y pointing down, like
 * sign-layout.ts; operations.ts maps the result into PDF user space.
 */

export type NumberVertical = "top" | "bottom";
export type NumberHorizontal = "left" | "center" | "right";
export type NumberStyle = "n" | "n-of-total" | "page-n" | "page-n-of-total";
export type NumberSize = "small" | "medium" | "large";

export interface PageNumberOptions {
  vertical: NumberVertical;
  horizontal: NumberHorizontal;
  style: NumberStyle;
  size: NumberSize;
  /** The number on the first numbered page. */
  startAt: number;
  /** Leave the first page (a cover) without a number. */
  skipFirst: boolean;
}

export const DEFAULT_PAGE_NUMBERS: PageNumberOptions = {
  vertical: "bottom",
  horizontal: "center",
  style: "page-n-of-total",
  size: "medium",
  startAt: 1,
  skipFirst: false,
};

/** Font size in points on an A4-sized page; other pages scale with their shorter side. */
const SIZE_POINTS: Record<NumberSize, number> = { small: 9, medium: 11, large: 14 };
const A4_SHORT_SIDE = 595.28;
/** Distance of the text from the page edge, in points on an A4-sized page. */
const EDGE_POINTS = 28;
const SIDE_POINTS = 36;
/** Height of capital letters as a share of the font size (Helvetica). */
export const CAP_HEIGHT = 0.718;
export const MAX_START = 99_999;

/** One number per numbered page: 0-based page index and the text it shows. */
export interface NumberedPage {
  pageIndex: number;
  text: string;
}

export function numberLabel(style: NumberStyle, number: number, last: number): string {
  switch (style) {
    case "n":
      return `${number}`;
    case "n-of-total":
      return `${number} / ${last}`;
    case "page-n":
      return `Page ${number}`;
    case "page-n-of-total":
      return `Page ${number} of ${last}`;
  }
}

/** The pages to number and their labels. "of N" is the last number used, so it agrees with the pages. */
export function numberPages(pageCount: number, options: Pick<PageNumberOptions, "style" | "startAt" | "skipFirst">): NumberedPage[] {
  const start = Math.min(MAX_START, Math.max(0, Math.round(options.startAt)));
  const first = options.skipFirst ? 1 : 0;
  const count = Math.max(0, pageCount - first);
  const last = start + count - 1;
  return Array.from({ length: count }, (_, i) => ({ pageIndex: first + i, text: numberLabel(options.style, start + i, last) }));
}

export interface Size {
  width: number;
  height: number;
}

/** Font size in points for a page of this shown size. */
export function numberFontSize(shown: Size, size: NumberSize): number {
  return SIZE_POINTS[size] * pageScale(shown);
}

function pageScale(shown: Size): number {
  return Math.min(4, Math.max(0.5, Math.min(shown.width, shown.height) / A4_SHORT_SIDE));
}

/**
 * Where the text starts on its baseline, on the shown page from the top-left
 * corner, for text `textWidth` wide at `fontSize`.
 */
export function numberOrigin(shown: Size, textWidth: number, fontSize: number, options: Pick<PageNumberOptions, "vertical" | "horizontal">): { x: number; y: number } {
  const scale = pageScale(shown);
  const side = SIDE_POINTS * scale;
  const edge = EDGE_POINTS * scale;
  const x = options.horizontal === "left" ? side : options.horizontal === "right" ? shown.width - side - textWidth : (shown.width - textWidth) / 2;
  const y = options.vertical === "top" ? edge + CAP_HEIGHT * fontSize : shown.height - edge;
  return { x: Math.max(0, x), y };
}
