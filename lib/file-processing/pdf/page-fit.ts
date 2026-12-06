import type { UserBox } from "./operations";

/** A rectangle in image pixels: left and top inclusive, right and bottom exclusive. */
export interface PixelBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Where something other than white paper is, in an RGBA image, or null for a
 * blank page. A row or column counts when more than one in 500 of its pixels
 * (and at least two) are darker than `threshold`, so specks of scanner dust
 * do not stop the edges from being cut.
 */
export function contentBounds(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, threshold = 235): PixelBounds | null {
  const rows = new Uint32Array(height);
  const columns = new Uint32Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const alpha = rgba[i + 3]! / 255;
      // Transparent counts as white paper.
      const light = 255 - alpha * (255 - (0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!));
      if (light < threshold) {
        rows[y]!++;
        columns[x]!++;
      }
    }
  }
  const rowNeed = Math.max(2, Math.ceil(width / 500));
  const columnNeed = Math.max(2, Math.ceil(height / 500));
  let top = 0;
  while (top < height && rows[top]! < rowNeed) top++;
  if (top === height) return null;
  let bottom = height;
  while (bottom > top && rows[bottom - 1]! < rowNeed) bottom--;
  let left = 0;
  while (left < width && columns[left]! < columnNeed) left++;
  let right = width;
  while (right > left && columns[right - 1]! < columnNeed) right--;
  if (left >= right) return null;
  return { left, top, right, bottom };
}

/**
 * The part of a page in user space that `bounds` covers, for a page rendered
 * unrotated at `scale` pixels per point from its view box [x0, y0, x1, y1],
 * with `pad` points added around it (kept inside the view box).
 */
export function boundsToUserBox(bounds: PixelBounds, view: readonly [number, number, number, number], scale: number, pad: number): UserBox {
  const [x0, y0, x1, y1] = view;
  return {
    left: Math.max(x0, x0 + bounds.left / scale - pad),
    right: Math.min(x1, x0 + bounds.right / scale + pad),
    top: Math.min(y1, y1 - bounds.top / scale + pad),
    bottom: Math.max(y0, y1 - bounds.bottom / scale - pad),
  };
}
