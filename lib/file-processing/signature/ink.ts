/**
 * Turns a photo or scan of a signature on paper into ink on a transparent
 * background, cropped to the signature. Phone photos are rarely evenly lit,
 * so the paper's brightness is measured locally (per block) rather than once
 * for the whole picture; each pixel's ink strength is how much darker it is
 * than the paper around it. Pure: works on RGBA bytes, no browser needed.
 */

export type Rgb = readonly [number, number, number];

export interface InkBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Ink {
  /** RGBA of the cropped signature: the ink colour everywhere, with the ink's strength as alpha. */
  data: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
  /** Where the crop was taken from the source picture. */
  bounds: InkBounds;
}

/** Blocks over which the paper brightness is measured. Wider than a pen stroke, smaller than a shadow. */
const BLOCK = 48;
/** The paper is the brighter part of each block. */
const PAPER_PERCENTILE = 0.85;
/** The darkest ink, ignoring a few stray pixels. */
const INK_PERCENTILE = 0.999;
/** Less contrast than this between ink and paper means there is no signature to find. */
const MIN_CONTRAST = 40;
/** Darkness below this share of the ink's is paper grain or noise. */
const NOISE = 0.25;
/** Pixels at least this opaque count when finding the signature's edges. */
const EDGE_ALPHA = 90;

function percentileOf(histogram: Uint32Array, count: number, share: number): number {
  const target = Math.max(1, Math.ceil(count * share));
  let seen = 0;
  for (let value = 0; value < histogram.length; value++) {
    seen += histogram[value]!;
    if (seen >= target) return value;
  }
  return histogram.length - 1;
}

/** Returns null when no signature stands out from the paper. */
export function extractInk(rgba: Uint8ClampedArray, width: number, height: number, color: Rgb): Ink | null {
  const pixels = width * height;
  if (pixels === 0) return null;

  // Brightness; transparent pixels count as paper.
  const light = new Uint8Array(pixels);
  for (let i = 0; i < pixels; i++) {
    const o = i * 4;
    light[i] = rgba[o + 3]! < 128 ? 255 : Math.round((rgba[o]! * 299 + rgba[o + 1]! * 587 + rgba[o + 2]! * 114) / 1000);
  }

  // Paper brightness per block, then smoothly between block centres.
  const columns = Math.ceil(width / BLOCK);
  const rows = Math.ceil(height / BLOCK);
  const paper = new Float32Array(columns * rows);
  const histogram = new Uint32Array(256);
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < columns; bx++) {
      histogram.fill(0);
      let count = 0;
      for (let y = by * BLOCK; y < Math.min(height, (by + 1) * BLOCK); y++) {
        for (let x = bx * BLOCK; x < Math.min(width, (bx + 1) * BLOCK); x++) {
          histogram[light[y * width + x]!]!++;
          count++;
        }
      }
      paper[by * columns + bx] = percentileOf(histogram, count, PAPER_PERCENTILE);
    }
  }
  const paperAt = (x: number, y: number) => {
    const fx = Math.min(columns - 1, Math.max(0, (x + 0.5) / BLOCK - 0.5));
    const fy = Math.min(rows - 1, Math.max(0, (y + 0.5) / BLOCK - 0.5));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(columns - 1, x0 + 1);
    const y1 = Math.min(rows - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const top = paper[y0 * columns + x0]! * (1 - tx) + paper[y0 * columns + x1]! * tx;
    const bottom = paper[y1 * columns + x0]! * (1 - tx) + paper[y1 * columns + x1]! * tx;
    return top * (1 - ty) + bottom * ty;
  };

  const darkness = new Uint8Array(pixels);
  histogram.fill(0);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const value = Math.max(0, Math.min(255, Math.round(paperAt(x, y) - light[i]!)));
      darkness[i] = value;
      histogram[value]!++;
    }
  }
  const ink = percentileOf(histogram, pixels, INK_PERCENTILE);
  if (ink < MIN_CONTRAST) return null;

  // Alpha from darkness, and the signature's edges.
  const alpha = new Uint8ClampedArray(pixels);
  const floor = ink * NOISE;
  const span = ink * 0.5;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const value = Math.round(Math.min(1, Math.max(0, (darkness[i]! - floor) / span)) * 255);
      alpha[i] = value;
      if (value >= EDGE_ALPHA) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return null;

  // A little room around the strokes, so anti-aliased edges are not cut.
  const pad = Math.max(2, Math.round(Math.max(right - left, bottom - top) * 0.03));
  const bounds = {
    x: Math.max(0, left - pad),
    y: Math.max(0, top - pad),
    width: Math.min(width, right + pad + 1) - Math.max(0, left - pad),
    height: Math.min(height, bottom + pad + 1) - Math.max(0, top - pad),
  };
  const data = new Uint8ClampedArray(bounds.width * bounds.height * 4);
  for (let y = 0; y < bounds.height; y++) {
    for (let x = 0; x < bounds.width; x++) {
      const o = (y * bounds.width + x) * 4;
      data[o] = color[0];
      data[o + 1] = color[1];
      data[o + 2] = color[2];
      data[o + 3] = alpha[(y + bounds.y) * width + x + bounds.x]!;
    }
  }
  return { data, width: bounds.width, height: bounds.height, bounds };
}
