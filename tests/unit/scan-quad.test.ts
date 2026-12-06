import { describe, expect, it } from "vitest";
import { type Quad, applyMatrix, findPaper, isConvexQuad, otsuThreshold, rectToQuad, straighten, straightenedSize } from "@/lib/file-processing/scan/quad";

/** A dark table with a light sheet whose corners are given in pixels. */
function photo(width: number, height: number, corners: [number, number][]): Uint8Array {
  const light = new Uint8Array(width * height).fill(40);
  const inside = (x: number, y: number) => {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = corners[i]!;
      const [bx, by] = corners[(i + 1) % 4]!;
      const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
      if (cross === 0) continue;
      if (sign === 0) sign = Math.sign(cross);
      else if (Math.sign(cross) !== sign) return false;
    }
    return true;
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (inside(x + 0.5, y + 0.5)) light[y * width + x] = 220;
  return light;
}

describe("finding the paper", () => {
  it("splits dark from light", () => {
    const light = new Uint8Array([...new Array(50).fill(30), ...new Array(50).fill(200)]);
    const t = otsuThreshold(light);
    expect(t).toBeGreaterThanOrEqual(30);
    expect(t).toBeLessThan(200);
  });

  it("finds the four corners of a tilted sheet", () => {
    const corners: [number, number][] = [[60, 40], [330, 70], [300, 380], [40, 350]];
    const quad = findPaper(photo(400, 420, corners), 400, 420)!;
    expect(quad).not.toBeNull();
    quad.forEach((point, i) => {
      expect(point.x * 400).toBeCloseTo(corners[i]![0], -1);
      expect(point.y * 420).toBeCloseTo(corners[i]![1], -1);
    });
    expect(isConvexQuad(quad)).toBe(true);
  });

  it("gives up when no sheet stands out", () => {
    expect(findPaper(new Uint8Array(100 * 100).fill(128), 100, 100)).toBeNull();
    expect(findPaper(photo(200, 200, [[10, 10], [30, 10], [30, 30], [10, 30]]), 200, 200)).toBeNull();
  });
});

describe("straightening", () => {
  it("maps the rectangle's corners onto the quad", () => {
    const quad = [{ x: 10, y: 20 }, { x: 300, y: 5 }, { x: 320, y: 400 }, { x: 0, y: 380 }];
    const m = rectToQuad(200, 300, quad);
    const corners = [applyMatrix(m, 0, 0), applyMatrix(m, 200, 0), applyMatrix(m, 200, 300), applyMatrix(m, 0, 300)];
    corners.forEach((point, i) => {
      expect(point.x).toBeCloseTo(quad[i]!.x, 6);
      expect(point.y).toBeCloseTo(quad[i]!.y, 6);
    });
  });

  it("sizes the page from its longest edges", () => {
    const quad: Quad = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }];
    expect(straightenedSize(quad, 1000, 2000, 5000)).toEqual({ width: 800, height: 1600 });
    expect(straightenedSize(quad, 1000, 2000, 800)).toEqual({ width: 400, height: 800 });
  });

  it("keeps only the sheet: the result is light all over", () => {
    const width = 300;
    const height = 300;
    const corners: [number, number][] = [[50, 40], [250, 60], [240, 260], [40, 250]];
    const light = photo(width, height, corners);
    const rgba = new Uint8ClampedArray(width * height * 4);
    light.forEach((value, i) => rgba.set([value, value, value, 255], i * 4));
    const quad = corners.map(([x, y]) => ({ x: x / width, y: y / height })) as Quad;
    // Pull the corners in a little so edge sampling stays on the sheet.
    const inset = quad.map((p) => ({ x: p.x + (0.5 - p.x) * 0.04, y: p.y + (0.5 - p.y) * 0.04 })) as Quad;
    const out = straighten(rgba, width, height, inset, 100, 100);
    let dark = 0;
    for (let i = 0; i < out.length; i += 4) if (out[i]! < 150) dark++;
    expect(dark).toBe(0);
    expect(out[3]).toBe(255);
  });
});
