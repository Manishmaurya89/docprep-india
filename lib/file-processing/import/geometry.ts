/**
 * Pure helpers for turning HEIC, AVIF, GIF, BMP, TIFF and SVG files into a
 * JPEG or PNG on this device (see ./index.ts). No DOM here, so they can be
 * unit-tested.
 */

export interface Size {
  width: number;
  height: number;
}

/** Largest size with the same shape that has at most `maxPixels` pixels and no side over `maxSide`. Never enlarges. */
export function fitWithin(width: number, height: number, maxPixels: number, maxSide: number): Size {
  let scale = Math.min(1, Math.sqrt(maxPixels / (width * height)), maxSide / width, maxSide / height);
  let out = { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
  // Rounding can land one row over the limit; step down until it fits.
  while (out.width * out.height > maxPixels) {
    scale *= 0.999;
    out = { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
  }
  return out;
}

/** SVG drawings have no pixels of their own: they are drawn so the longer side is at least this many pixels. */
export const SVG_MIN_LONG_SIDE = 2048;
/** What browsers use for an SVG that gives no size at all. */
const SVG_DEFAULT: Size = { width: 300, height: 150 };

const UNIT_PX: Record<string, number> = { "": 1, px: 1, pt: 4 / 3, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6, em: 16, rem: 16, ex: 8 };

/** An SVG width or height in CSS pixels, or null for percentages, "auto" and nonsense. */
export function svgLength(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = /^\s*([+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-z]*)\s*$/i.exec(value);
  if (!match) return null;
  const factor = UNIT_PX[match[2]!.toLowerCase()];
  const number = Number(match[1]) * (factor ?? NaN);
  return Number.isFinite(number) && number > 0 ? number : null;
}

export function svgViewBox(value: string | null | undefined): Size | null {
  if (!value) return null;
  const parts = value.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [, , width, height] = parts as [number, number, number, number];
  return width > 0 && height > 0 ? { width, height } : null;
}

/** The size an SVG asks to be shown at, the way browsers work it out from width, height and viewBox. */
export function svgNaturalSize(attributes: { width?: string | null; height?: string | null; viewBox?: string | null }): Size {
  const width = svgLength(attributes.width);
  const height = svgLength(attributes.height);
  const box = svgViewBox(attributes.viewBox);
  if (width && height) return { width, height };
  if (box) {
    if (width) return { width, height: (width * box.height) / box.width };
    if (height) return { width: (height * box.width) / box.height, height };
    return box;
  }
  return { width: width ?? SVG_DEFAULT.width, height: height ?? SVG_DEFAULT.height };
}

/** The pixel size an SVG is drawn at: its own size, enlarged so the longer side reaches SVG_MIN_LONG_SIDE, within the limits. */
export function svgDrawSize(natural: Size, maxPixels: number, maxSide: number): Size {
  const long = Math.max(natural.width, natural.height);
  const scale = long < SVG_MIN_LONG_SIDE ? SVG_MIN_LONG_SIDE / long : 1;
  const wanted = { width: Math.max(1, Math.round(natural.width * scale)), height: Math.max(1, Math.round(natural.height * scale)) };
  return fitWithin(wanted.width, wanted.height, maxPixels, maxSide);
}

/** Picture size from a GIF or BMP header, so oversized files are refused before the browser decodes them. */
export function headerSize(format: "gif" | "bmp", bytes: Uint8Array): Size | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (format === "gif") {
    if (bytes.length < 10) return null;
    return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
  }
  if (bytes.length < 26) return null;
  const headerLength = view.getUint32(14, true);
  if (headerLength === 12) return { width: view.getUint16(18, true), height: view.getUint16(20, true) };
  return { width: Math.abs(view.getInt32(18, true)), height: Math.abs(view.getInt32(22, true)) };
}

/** The tags UTIF reads from a TIFF directory (each is an array of values). */
export interface TiffDirectory {
  t254?: number[];
  t256?: number[];
  t257?: number[];
  [tag: string]: unknown;
}

/** The pages of a TIFF: directories with a picture, leaving out the small previews some scanners add. */
export function tiffPages<T extends TiffDirectory>(directories: T[]): T[] {
  return directories.filter((d) => Array.isArray(d.t256) && Array.isArray(d.t257) && d.t256[0]! > 0 && d.t257[0]! > 0 && !((d.t254?.[0] ?? 0) & 1));
}

/** True when any pixel is not fully opaque. */
export function hasTransparency(rgba: Uint8Array | Uint8ClampedArray): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) return true;
  return false;
}

/**
 * Shrinks RGBA pixels by averaging each block of source pixels (a box filter).
 * Used for TIFF and HEIC pictures that are larger than a canvas may be on a phone.
 */
export function downscaleRgba(source: Uint8Array | Uint8ClampedArray, width: number, height: number, outWidth: number, outHeight: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(outWidth * outHeight * 4);
  const xs = width / outWidth;
  const ys = height / outHeight;
  for (let y = 0; y < outHeight; y++) {
    const y0 = Math.floor(y * ys);
    const y1 = Math.max(y0 + 1, Math.min(height, Math.floor((y + 1) * ys)));
    for (let x = 0; x < outWidth; x++) {
      const x0 = Math.floor(x * xs);
      const x1 = Math.max(x0 + 1, Math.min(width, Math.floor((x + 1) * xs)));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = y0; sy < y1; sy++) {
        let i = (sy * width + x0) * 4;
        for (let sx = x0; sx < x1; sx++, i += 4) {
          // Weight colour by opacity so transparent pixels do not darken edges.
          const alpha = source[i + 3]!;
          r += source[i]! * alpha;
          g += source[i + 1]! * alpha;
          b += source[i + 2]! * alpha;
          a += alpha;
        }
      }
      const o = (y * outWidth + x) * 4;
      const count = (y1 - y0) * (x1 - x0);
      if (a > 0) {
        out[o] = r / a;
        out[o + 1] = g / a;
        out[o + 2] = b / a;
      }
      out[o + 3] = a / count;
    }
  }
  return out;
}
