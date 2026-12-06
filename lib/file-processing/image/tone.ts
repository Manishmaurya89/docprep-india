/**
 * Greyscale, black and white, and whitened paper for photos of documents.
 * Phone photos are rarely evenly lit, so the paper's brightness is measured
 * in blocks across the picture rather than once: ink is what is darker than
 * the paper around it. Pure: works on RGBA bytes in place, no browser needed.
 */

export type Darkness = "lighter" | "normal" | "darker";

/** Ink is darker than this share of the paper around it. Darker keeps fainter writing. */
const INK_SHARE: Record<Darkness, number> = { lighter: 0.62, normal: 0.75, darker: 0.86 };
/** The paper is the brighter part of each block. */
const PAPER_PERCENTILE = 0.9;
/** Paper is never taken as darker than this share of the page's brightest paper (dark photos stay dark). */
const PAPER_FLOOR = 0.5;

/** Brightness of each pixel, as if the picture were on white paper. */
export function brightness(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let i = 0; i < out.length; i++) {
    const o = i * 4;
    const alpha = rgba[o + 3]! / 255;
    const luma = 0.299 * rgba[o]! + 0.587 * rgba[o + 1]! + 0.114 * rgba[o + 2]!;
    out[i] = Math.round(255 - alpha * (255 - luma));
  }
  return out;
}

function percentile(histogram: Uint32Array, count: number, share: number): number {
  const target = Math.max(1, Math.ceil(count * share));
  let seen = 0;
  for (let value = 0; value < histogram.length; value++) {
    seen += histogram[value]!;
    if (seen >= target) return value;
  }
  return histogram.length - 1;
}

/** The paper's brightness under each pixel, measured in blocks and blended smoothly between them. */
export function paperBrightness(light: Uint8Array, width: number, height: number): Float32Array {
  const block = Math.max(16, Math.round(Math.max(width, height) / 40));
  const columns = Math.ceil(width / block);
  const rows = Math.ceil(height / block);
  const grid = new Float32Array(columns * rows);
  const histogram = new Uint32Array(256);
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < columns; bx++) {
      histogram.fill(0);
      let count = 0;
      for (let y = by * block; y < Math.min(height, (by + 1) * block); y++) {
        for (let x = bx * block; x < Math.min(width, (bx + 1) * block); x++) {
          histogram[light[y * width + x]!]!++;
          count++;
        }
      }
      grid[by * columns + bx] = percentile(histogram, count, PAPER_PERCENTILE);
    }
  }
  let brightest = 0;
  for (const value of grid) brightest = Math.max(brightest, value);
  const floor = Math.max(1, brightest * PAPER_FLOOR);
  for (let i = 0; i < grid.length; i++) grid[i] = Math.max(floor, grid[i]!);

  const out = new Float32Array(width * height);
  const at = (bx: number, by: number) => grid[Math.min(rows - 1, Math.max(0, by)) * columns + Math.min(columns - 1, Math.max(0, bx))]!;
  for (let y = 0; y < height; y++) {
    const gy = (y + 0.5) / block - 0.5;
    const y0 = Math.floor(gy);
    const fy = gy - y0;
    for (let x = 0; x < width; x++) {
      const gx = (x + 0.5) / block - 0.5;
      const x0 = Math.floor(gx);
      const fx = gx - x0;
      const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
      const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
      out[y * width + x] = top * (1 - fy) + bottom * fy;
    }
  }
  return out;
}

/** Shades of grey; transparency is kept. */
export function toGrey(rgba: Uint8ClampedArray, width: number, height: number): void {
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    const luma = Math.round(0.299 * rgba[o]! + 0.587 * rgba[o + 1]! + 0.114 * rgba[o + 2]!);
    rgba[o] = luma;
    rgba[o + 1] = luma;
    rgba[o + 2] = luma;
  }
}

/** Only black and white: ink black, paper (and shadows on it) white. The result is opaque. */
export function toBlackAndWhite(rgba: Uint8ClampedArray, width: number, height: number, darkness: Darkness = "normal"): void {
  const light = brightness(rgba, width, height);
  const paper = paperBrightness(light, width, height);
  const share = INK_SHARE[darkness];
  for (let i = 0; i < light.length; i++) {
    const value = light[i]! < paper[i]! * share ? 0 : 255;
    const o = i * 4;
    rgba[o] = value;
    rgba[o + 1] = value;
    rgba[o + 2] = value;
    rgba[o + 3] = 255;
  }
}

/**
 * Paper made white and shadows lifted, keeping the writing's colour (or
 * grey). For photos of pages: the result looks like a scan. Opaque.
 */
export function whitenPaper(rgba: Uint8ClampedArray, width: number, height: number, grey = false): void {
  const light = brightness(rgba, width, height);
  const paper = paperBrightness(light, width, height);
  const balance = grey ? [1, 1, 1] : paperBalance(rgba, light, paper);
  // A little extra contrast so faint print does not look washed out.
  const curve = (value: number) => Math.round(255 * Math.min(1, value) ** 1.4);
  for (let i = 0; i < light.length; i++) {
    const o = i * 4;
    const gain = 1 / Math.max(1, paper[i]!);
    const alpha = rgba[o + 3]! / 255;
    if (grey) {
      const value = curve(light[i]! * gain);
      rgba[o] = value;
      rgba[o + 1] = value;
      rgba[o + 2] = value;
    } else {
      for (let c = 0; c < 3; c++) rgba[o + c] = curve((255 - alpha * (255 - rgba[o + c]!)) * gain * balance[c]!);
    }
    rgba[o + 3] = 255;
  }
}

/**
 * Factors that make the paper's colour neutral (cream paper, warm or blue
 * light), from the pixels that are paper rather than writing. Limited, so a
 * page that really is coloured keeps most of its colour.
 */
function paperBalance(rgba: Uint8ClampedArray, light: Uint8Array, paper: Float32Array): [number, number, number] {
  const sums = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < light.length; i++) {
    if (light[i]! < 0.9 * paper[i]!) continue;
    const o = i * 4;
    const alpha = rgba[o + 3]! / 255;
    for (let c = 0; c < 3; c++) sums[c]! += 255 - alpha * (255 - rgba[o + c]!);
    count++;
  }
  if (!count) return [1, 1, 1];
  const [r, g, b] = sums.map((sum) => Math.max(1, sum / count)) as [number, number, number];
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const factor = (channel: number) => Math.min(1.25, Math.max(0.8, luma / channel));
  return [factor(r), factor(g), factor(b)];
}

/**
 * One bit per pixel, rows padded to whole bytes, 1 for white: the layout of a
 * PDF image with /DeviceGray and /BitsPerComponent 1. Pixels count as black
 * below half brightness.
 */
export function packBilevel(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const stride = Math.ceil(width / 8);
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const alpha = rgba[o + 3]! / 255;
      const luma = 255 - alpha * (255 - (0.299 * rgba[o]! + 0.587 * rgba[o + 1]! + 0.114 * rgba[o + 2]!));
      if (luma >= 128) out[y * stride + (x >> 3)]! |= 0x80 >> (x & 7);
    }
  }
  return out;
}
