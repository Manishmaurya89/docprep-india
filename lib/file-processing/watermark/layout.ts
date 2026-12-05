/**
 * Where a watermark goes on a page. The label (one or two lines of text) is
 * measured in ems — multiples of its font size — and tilted so it rises to
 * the right. Works in the page's own units (image pixels, or PDF points of the
 * page as it is shown) with y pointing down, so one layout serves the canvas
 * preview, image output and PDF output alike.
 */

export type WatermarkPattern = "tile" | "single";
export type WatermarkSize = "small" | "medium" | "large";

export interface WatermarkOptions {
  pattern: WatermarkPattern;
  size: WatermarkSize;
}

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** The label's size in ems. */
export type LabelBox = Size;

export interface WatermarkLayout {
  /** Font size in page units. The label is `labelBox × fontSize` large. */
  fontSize: number;
  width: number;
  height: number;
  /** Counter-clockwise tilt in degrees, as seen on the page. */
  angle: number;
  /** Centre of every copy of the label, in page units from the top-left corner. */
  centres: Point[];
}

/** Tilt of the label: steep enough to cross lines of text, flat enough to read easily. */
export const WATERMARK_ANGLE = 30;

/** Font size as a share of the page's mean side (√(width × height)), so it looks the same on any shape of page. */
const FONT_SHARE: Record<WatermarkSize, number> = { small: 0.026, medium: 0.038, large: 0.055 };
/** One copy in the middle is meant to be seen from across the room. */
const SINGLE_GROWTH = 2;
/** Share of the page the tilted label may fill: all of it when tiled, most of it when it is the only copy. */
const FIT: Record<WatermarkPattern, number> = { tile: 0.95, single: 0.85 };
/** Space between copies, in ems: along a row, and between rows. */
const GAP_ALONG = 2.5;
const GAP_ACROSS = 2.2;
/** Never draw more copies than this on one page (very long, thin pages); the label grows instead. */
export const MAX_COPIES = 400;

/** Size of a w × h box after turning it by `angle` degrees. */
export function tiltedBounds(size: Size, angle: number): Size {
  const radians = (angle * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  return { width: size.width * cos + size.height * sin, height: size.width * sin + size.height * cos };
}

function tileCentres(page: Size, width: number, height: number, fontSize: number, angle: number): Point[] {
  const radians = (angle * Math.PI) / 180;
  // Along the text (rising to the right, so y goes down the page as it goes up), and across it.
  const along = { x: Math.cos(radians), y: -Math.sin(radians) };
  const across = { x: Math.sin(radians), y: Math.cos(radians) };
  const stepAlong = width + GAP_ALONG * fontSize;
  const stepAcross = height + GAP_ACROSS * fontSize;
  // A copy whose centre is this far outside the page can still show part of its text.
  const reach = Math.hypot(width, height) / 2;
  const half = Math.hypot(page.width, page.height) / 2 + reach;
  const rows = Math.ceil(half / stepAcross);
  const columns = Math.ceil(half / stepAlong) + 1;
  const centre = { x: page.width / 2, y: page.height / 2 };
  const centres: Point[] = [];
  for (let row = -rows; row <= rows; row++) {
    // Every other row moves half a step, like bricks, so no straight gap runs down the page.
    const shift = Math.abs(row) % 2 === 1 ? stepAlong / 2 : 0;
    for (let column = -columns; column <= columns; column++) {
      const a = column * stepAlong + shift;
      const b = row * stepAcross;
      const x = centre.x + a * along.x + b * across.x;
      const y = centre.y + a * along.y + b * across.y;
      if (x >= -reach && x <= page.width + reach && y >= -reach && y <= page.height + reach) centres.push({ x, y });
    }
  }
  return centres;
}

/** Copies of the label for `page`, tilted by WATERMARK_ANGLE. `label` is the label's size in ems. */
export function layoutWatermark(page: Size, label: LabelBox, options: WatermarkOptions): WatermarkLayout {
  const angle = WATERMARK_ANGLE;
  const mean = Math.sqrt(page.width * page.height);
  let fontSize = FONT_SHARE[options.size] * mean * (options.pattern === "single" ? SINGLE_GROWTH : 1);
  // Shrink a long label until the whole of it fits on the page.
  const bounds = tiltedBounds(label, angle);
  const fit = FIT[options.pattern];
  fontSize = Math.min(fontSize, (fit * page.width) / bounds.width, (fit * page.height) / bounds.height);

  if (options.pattern === "single") {
    return { fontSize, width: label.width * fontSize, height: label.height * fontSize, angle, centres: [{ x: page.width / 2, y: page.height / 2 }] };
  }
  let centres = tileCentres(page, label.width * fontSize, label.height * fontSize, fontSize, angle);
  while (centres.length > MAX_COPIES) {
    fontSize *= 1.25;
    centres = tileCentres(page, label.width * fontSize, label.height * fontSize, fontSize, angle);
  }
  return { fontSize, width: label.width * fontSize, height: label.height * fontSize, angle, centres };
}

/** Today as dd-mm-yyyy, the way dates are written on Indian forms. */
export function watermarkDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`;
}

/** The label's lines: the text (spaces tidied), then the date if wanted. Empty text gives no lines. */
export function watermarkLines(text: string, date: string | null): string[] {
  const line = text.replace(/\s+/g, " ").trim();
  if (!line) return [];
  return date ? [line, date] : [line];
}
