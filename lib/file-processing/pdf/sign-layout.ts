/**
 * Where a signature goes on a PDF page. People place it on the page as they
 * see it — after the page's /Rotate — so a spot is stored in fractions of
 * that shown page, from its top-left corner. These functions turn a spot into
 * what pdf-lib needs: the image's bottom-left corner in PDF user space, its
 * size in points and a counter-clockwise rotation that makes it upright.
 */

export type PageRotation = 0 | 90 | 180 | 270;

/** The visible part of a page in PDF user space (its crop box), and its /Rotate. */
export interface PageFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: PageRotation;
}

/** Top-left corner and width of the signature, as fractions of the shown page. Its height follows from the image's shape. */
export interface SignatureSpot {
  x: number;
  y: number;
  width: number;
}

export interface Size {
  width: number;
  height: number;
}

/** Narrowest a signature may be, as a share of the page width. */
export const MIN_SPOT_WIDTH = 0.04;
const POINTS_PER_MM = 72 / 25.4;
/** A handwritten signature is usually about 5 cm wide. */
const DEFAULT_WIDTH_MM = 50;

export function normalizeRotation(angle: number): PageRotation {
  return ((((Math.round(angle / 90) * 90) % 360) + 360) % 360) as PageRotation;
}

/** The page's size as it is shown (width and height swap for 90° and 270°). */
export function shownSize(frame: PageFrame): Size {
  return frame.rotation % 180 === 0 ? { width: frame.width, height: frame.height } : { width: frame.height, height: frame.width };
}

/** Height of the signature as a share of the shown page's height. `aspect` is the image's width ÷ height. */
export function spotHeight(spot: SignatureSpot, shown: Size, aspect: number): number {
  return (spot.width * shown.width) / aspect / shown.height;
}

/** Keeps the whole signature on the page, shrinking it if it is taller than the page. */
export function clampSpot(spot: SignatureSpot, shown: Size, aspect: number): SignatureSpot {
  let width = Math.min(1, Math.max(MIN_SPOT_WIDTH, spot.width));
  let height = spotHeight({ ...spot, width }, shown, aspect);
  if (height > 1) {
    width /= height;
    height = 1;
  }
  return {
    x: Math.min(Math.max(0, spot.x), 1 - width),
    y: Math.min(Math.max(0, spot.y), 1 - height),
    width,
  };
}

/** About 5 cm wide, near the bottom-right corner, where forms usually ask for a signature. */
export function defaultSpot(shown: Size, aspect: number): SignatureSpot {
  const width = Math.min(0.5, Math.max(0.12, (DEFAULT_WIDTH_MM * POINTS_PER_MM) / shown.width));
  const height = spotHeight({ x: 0, y: 0, width }, shown, aspect);
  return clampSpot({ x: 1 - 0.08 - width, y: 1 - 0.1 - height, width }, shown, aspect);
}

/** A point on the shown page (fractions from its top-left) in PDF user space. */
export function toUserSpace(frame: PageFrame, u: number, v: number): { x: number; y: number } {
  const { x, y, width: w, height: h } = frame;
  switch (frame.rotation) {
    case 0:
      return { x: x + u * w, y: y + (1 - v) * h };
    case 90:
      return { x: x + v * w, y: y + u * h };
    case 180:
      return { x: x + (1 - u) * w, y: y + v * h };
    case 270:
      return { x: x + (1 - v) * w, y: y + (1 - u) * h };
  }
}

/**
 * pdf-lib's drawImage options for a signature at `spot`: the image's own
 * bottom-left corner, its size, and the counter-clockwise turn that cancels
 * the page's clockwise /Rotate so the signature reads upright.
 */
export function imagePlacement(frame: PageFrame, spot: SignatureSpot, aspect: number) {
  const shown = shownSize(frame);
  const fitted = clampSpot(spot, shown, aspect);
  const height = spotHeight(fitted, shown, aspect);
  const corner = toUserSpace(frame, fitted.x, fitted.y + height);
  return { x: corner.x, y: corner.y, width: fitted.width * shown.width, height: height * shown.height, rotate: frame.rotation };
}

/**
 * Whether the file carries a digital signature (a /ByteRange entry). Any
 * change to such a PDF makes that signature show as invalid, so people are
 * told before they sign. Looks at the raw bytes; never decides anything else.
 */
export function hasDigitalSignature(bytes: Uint8Array): boolean {
  const needle = [0x2f, 0x42, 0x79, 0x74, 0x65, 0x52, 0x61, 0x6e, 0x67, 0x65]; // "/ByteRange"
  outer: for (let i = 0; i <= bytes.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}
