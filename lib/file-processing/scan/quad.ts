/**
 * Finding a sheet of paper in a photo and straightening it, as a scanner app
 * does. Corners are shares (0–1) of the photo, in the order top-left,
 * top-right, bottom-right, bottom-left. Pure: works on RGBA or brightness
 * bytes, no browser needed.
 */

export interface Point {
  x: number;
  y: number;
}

export type Quad = [Point, Point, Point, Point];

/** Corners a little inside the photo's edges: where to start when no paper is found. */
export const DEFAULT_QUAD: Quad = [
  { x: 0.04, y: 0.04 },
  { x: 0.96, y: 0.04 },
  { x: 0.96, y: 0.96 },
  { x: 0.04, y: 0.96 },
];

/** The paper must cover at least this share of the photo to be believed. */
const MIN_PAPER_SHARE = 0.12;

/** Paper must be at least this much brighter than what is around it. */
const MIN_CONTRAST = 40;

/**
 * The brightness that best splits the picture into dark and light (Otsu's
 * method), and how far apart the two sides' average brightness is.
 */
export function splitLight(light: Uint8Array): { threshold: number; contrast: number } {
  const histogram = new Float64Array(256);
  for (const value of light) histogram[value]!++;
  const total = light.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * histogram[i]!;
  let sumDark = 0;
  let countDark = 0;
  let best = 0;
  let threshold = 127;
  let contrast = 0;
  for (let t = 0; t < 256; t++) {
    countDark += histogram[t]!;
    if (countDark === 0) continue;
    const countLight = total - countDark;
    if (countLight === 0) break;
    sumDark += t * histogram[t]!;
    const meanDark = sumDark / countDark;
    const meanLight = (sum - sumDark) / countLight;
    const between = countDark * countLight * (meanDark - meanLight) ** 2;
    if (between > best) {
      best = between;
      threshold = t;
      contrast = meanLight - meanDark;
    }
  }
  return { threshold, contrast };
}

export const otsuThreshold = (light: Uint8Array) => splitLight(light).threshold;

/** Twice the signed area of a polygon. */
function area2(points: readonly Point[]): number {
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    total += a.x * b.y - b.x * a.y;
  }
  return total;
}

/** Whether the four corners make a convex shape, going round clockwise as seen (y down). */
export function isConvexQuad(quad: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i]!;
    const b = quad[(i + 1) % 4]!;
    const c = quad[(i + 2) % 4]!;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (cross === 0) return false;
    if (sign === 0) sign = Math.sign(cross);
    else if (Math.sign(cross) !== sign) return false;
  }
  return sign > 0;
}

/**
 * The corners of the largest bright area (the paper), from a small picture's
 * brightness. Null when nothing paper-like stands out.
 */
export function findPaper(light: Uint8Array, width: number, height: number): Quad | null {
  const { threshold, contrast } = splitLight(light);
  if (contrast < MIN_CONTRAST) return null;
  const pixels = width * height;
  const labels = new Int32Array(pixels);
  const stack = new Int32Array(pixels);
  let bestLabel = 0;
  let bestSize = 0;
  let label = 0;
  for (let start = 0; start < pixels; start++) {
    if (labels[start] !== 0 || light[start]! <= threshold) continue;
    label++;
    let size = 0;
    let top = 0;
    stack[top++] = start;
    labels[start] = label;
    while (top > 0) {
      const at = stack[--top]!;
      size++;
      const x = at % width;
      const neighbours = [x > 0 ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width];
      for (const next of neighbours) {
        if (next < 0 || next >= pixels || labels[next] !== 0 || light[next]! <= threshold) continue;
        labels[next] = label;
        stack[top++] = next;
      }
    }
    if (size > bestSize) {
      bestSize = size;
      bestLabel = label;
    }
  }
  if (bestSize < pixels * MIN_PAPER_SHARE) return null;

  // The paper's corners are its most extreme points along the two diagonals.
  let tl = { s: Infinity, x: 0, y: 0 };
  let br = { s: -Infinity, x: 0, y: 0 };
  let tr = { s: -Infinity, x: 0, y: 0 };
  let bl = { s: Infinity, x: 0, y: 0 };
  for (let i = 0; i < pixels; i++) {
    if (labels[i] !== bestLabel) continue;
    const x = i % width;
    const y = (i - x) / width;
    if (x + y < tl.s) tl = { s: x + y, x, y };
    if (x + y > br.s) br = { s: x + y, x, y };
    if (x - y > tr.s) tr = { s: x - y, x, y };
    if (x - y < bl.s) bl = { s: x - y, x, y };
  }
  const share = (p: { x: number; y: number }, dx: number, dy: number): Point => ({ x: Math.min(1, Math.max(0, (p.x + dx) / width)), y: Math.min(1, Math.max(0, (p.y + dy) / height)) });
  // Pixel edges, not centres, so the whole sheet is kept.
  const quad: Quad = [share(tl, 0, 0), share(tr, 1, 0), share(br, 1, 1), share(bl, 0, 1)];
  if (!isConvexQuad(quad) || area2(quad) / 2 < MIN_PAPER_SHARE) return null;
  return quad;
}

/** How big the straightened page should be, in pixels, for corners on a `width` × `height` photo, at most `maxSide`. */
export function straightenedSize(quad: Quad, width: number, height: number, maxSide: number): { width: number; height: number } {
  const [tl, tr, br, bl] = quad.map((p) => ({ x: p.x * width, y: p.y * height }));
  const length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const w = Math.max(length(tl!, tr!), length(bl!, br!));
  const h = Math.max(length(tl!, bl!), length(tr!, br!));
  const scale = Math.min(1, maxSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/**
 * The 3 × 3 matrix (row by row) that takes a point (x, y) of a `width` ×
 * `height` rectangle to the matching point of the quad `to` (in the same
 * units): the rectangle's corners land on the quad's corners in order.
 */
export function rectToQuad(width: number, height: number, to: readonly Point[]): number[] {
  const from = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  // Eight equations in the eight unknowns h0..h7 (h8 = 1).
  const rows: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i]!;
    const { x: u, y: v } = to[i]!;
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    rows.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  // Gaussian elimination with partial pivoting.
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(rows[r]![col]!) > Math.abs(rows[pivot]![col]!)) pivot = r;
    [rows[col], rows[pivot]] = [rows[pivot]!, rows[col]!];
    const lead = rows[col]![col]!;
    if (Math.abs(lead) < 1e-12) throw new RangeError("corners do not make a page");
    for (let c = col; c < 9; c++) rows[col]![c]! /= lead;
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const factor = rows[r]![col]!;
      if (factor === 0) continue;
      for (let c = col; c < 9; c++) rows[r]![c]! -= factor * rows[col]![c]!;
    }
  }
  return [...rows.map((row) => row[8]!), 1];
}

export function applyMatrix(m: readonly number[], x: number, y: number): Point {
  const w = m[6]! * x + m[7]! * y + m[8]!;
  return { x: (m[0]! * x + m[1]! * y + m[2]!) / w, y: (m[3]! * x + m[4]! * y + m[5]!) / w };
}

/**
 * The part of an RGBA photo inside the quad, straightened into a
 * `outWidth` × `outHeight` rectangle (bilinear sampling). Opaque.
 */
export function straighten(rgba: Uint8ClampedArray, width: number, height: number, quad: Quad, outWidth: number, outHeight: number): Uint8ClampedArray<ArrayBuffer> {
  const corners = quad.map((p) => ({ x: p.x * width, y: p.y * height }));
  const m = rectToQuad(outWidth, outHeight, corners);
  const out = new Uint8ClampedArray(outWidth * outHeight * 4);
  for (let y = 0; y < outHeight; y++) {
    for (let x = 0; x < outWidth; x++) {
      const src = applyMatrix(m, x + 0.5, y + 0.5);
      const sx = Math.min(width - 1, Math.max(0, src.x - 0.5));
      const sy = Math.min(height - 1, Math.max(0, src.y - 0.5));
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(width - 1, x0 + 1);
      const y1 = Math.min(height - 1, y0 + 1);
      const fx = sx - x0;
      const fy = sy - y0;
      const o = (y * outWidth + x) * 4;
      const a = (y0 * width + x0) * 4;
      const b = (y0 * width + x1) * 4;
      const c = (y1 * width + x0) * 4;
      const d = (y1 * width + x1) * 4;
      for (let k = 0; k < 3; k++) {
        const top = rgba[a + k]! * (1 - fx) + rgba[b + k]! * fx;
        const bottom = rgba[c + k]! * (1 - fx) + rgba[d + k]! * fx;
        out[o + k] = top * (1 - fy) + bottom * fy;
      }
      out[o + 3] = 255;
    }
  }
  return out;
}
