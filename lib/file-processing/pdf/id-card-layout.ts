import type { Size } from "../image/geometry";
import { PAGE_SIZES } from "./page-layout";

/**
 * Places the sides of an ID card (front, then back) on one A4 page, one
 * above the other and centred, the way a photocopy of both sides looks.
 * Everything here is in PDF points (1/72 inch), measured from the page's
 * top-left corner.
 */

/** ISO/IEC 7810 ID-1: the size of Aadhaar (PVC), PAN, bank and most ID cards. */
export const CARD_MM = { width: 85.6, height: 53.98 } as const;
export const CARD_ASPECT = CARD_MM.width / CARD_MM.height;

/** "actual": printed at real card size. "large": as big as fits, easier to read on screen. */
export type CardScale = "actual" | "large";

export const POINTS_PER_MM = 72 / 25.4;
const MARGIN_MM = 15;
const GAP_MM = 12;

export interface PlacedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const ID_CARD_PAGE: [number, number] = PAGE_SIZES.a4;

/** Where each side goes. `sides` are the cropped images' sizes (any unit; only their shape matters). */
export function layoutCardSides(sides: readonly Size[], scale: CardScale, page: [number, number] = ID_CARD_PAGE): PlacedRect[] {
  if (sides.length === 0) return [];
  const [pageWidth, pageHeight] = page;
  const margin = MARGIN_MM * POINTS_PER_MM;
  const gap = GAP_MM * POINTS_PER_MM;
  const box = { width: pageWidth - 2 * margin, height: (pageHeight - 2 * margin - gap * (sides.length - 1)) / sides.length };

  const sizes = sides.map(({ width, height }) => {
    const aspect = width / height;
    let size: Size;
    if (scale === "actual") {
      // The longer side matches a card's longer side, so a card-shaped crop comes out at 85.6 × 54 mm.
      const long = CARD_MM.width * POINTS_PER_MM;
      size = aspect >= 1 ? { width: long, height: long / aspect } : { width: long * aspect, height: long };
    } else {
      size = { width: box.width, height: box.width / aspect };
    }
    const fit = Math.min(1, box.width / size.width, box.height / size.height);
    return { width: size.width * fit, height: size.height * fit };
  });

  const total = sizes.reduce((sum, size) => sum + size.height, 0) + gap * (sizes.length - 1);
  let y = (pageHeight - total) / 2;
  return sizes.map((size) => {
    const rect = { x: (pageWidth - size.width) / 2, y, width: size.width, height: size.height };
    y += size.height + gap;
    return rect;
  });
}

/** Pixels needed to print `points` sharply at `dpi`. */
export function pixelsFor(points: number, dpi: number): number {
  return Math.round((points / 72) * dpi);
}
