import { describe, expect, it } from "vitest";
import { packBilevel, toBlackAndWhite, toGrey, whitenPaper } from "@/lib/file-processing/image/tone";

/**
 * A page lit unevenly, from bright on the left to dim on the right, with
 * writing at `ink` (a share of the paper's brightness) in a band of rows.
 */
function unevenPage(width: number, height: number, ink: number, rows: [number, number] = [40, 50]): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const paper = 245 - (125 * x) / (width - 1); // 245 down to 120
      const writing = y >= rows[0] && y < rows[1] && x % 10 < 5;
      const value = Math.round(writing ? paper * ink : paper);
      rgba.set([value, value, value, 255], (y * width + x) * 4);
    }
  }
  return rgba;
}

const at = (rgba: Uint8ClampedArray, width: number, x: number, y: number) => rgba[(y * width + x) * 4]!;

describe("toGrey", () => {
  it("sets every channel to the brightness and keeps transparency", () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 100]);
    toGrey(rgba, 2, 1);
    expect([...rgba]).toEqual([76, 76, 76, 255, 29, 29, 29, 100]);
  });
});

describe("toBlackAndWhite", () => {
  it("makes paper white and writing black, even where the page is in shadow", () => {
    const width = 200;
    const rgba = unevenPage(width, 100, 0.4);
    toBlackAndWhite(rgba, width, 100);
    // Paper is white on the bright side and on the dim side.
    expect(at(rgba, width, 2, 10)).toBe(255);
    expect(at(rgba, width, 197, 10)).toBe(255);
    // Writing is black on both sides, though the dim paper (120) is darker than the bright side's writing (98).
    expect(at(rgba, width, 0, 45)).toBe(0);
    expect(at(rgba, width, 190, 45)).toBe(0);
    // Gaps between letters stay white.
    expect(at(rgba, width, 196, 45)).toBe(255);
    for (let i = 0; i < rgba.length; i += 4) {
      expect([0, 255]).toContain(rgba[i]);
      expect(rgba[i + 3]).toBe(255);
    }
  });

  it("keeps faint writing only when asked for darker", () => {
    const width = 200;
    const faint = () => unevenPage(width, 100, 0.8);
    const normal = faint();
    toBlackAndWhite(normal, width, 100, "normal");
    expect(at(normal, width, 100, 45)).toBe(255);
    const darker = faint();
    toBlackAndWhite(darker, width, 100, "darker");
    expect(at(darker, width, 100, 45)).toBe(0);
  });

  it("keeps a dark photo on the page dark", () => {
    const width = 160;
    const rgba = new Uint8ClampedArray(width * 160 * 4).fill(240);
    for (let y = 30; y < 130; y++) for (let x = 30; x < 130; x++) rgba.set([50, 50, 50, 240], (y * width + x) * 4);
    for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
    toBlackAndWhite(rgba, width, 160);
    expect(at(rgba, width, 80, 80)).toBe(0);
    expect(at(rgba, width, 5, 5)).toBe(255);
  });
});

describe("whitenPaper", () => {
  it("lifts dim paper to white and keeps writing dark", () => {
    const width = 200;
    const rgba = unevenPage(width, 100, 0.3);
    whitenPaper(rgba, width, 100, true);
    expect(at(rgba, width, 197, 10)).toBeGreaterThan(240);
    expect(at(rgba, width, 2, 10)).toBeGreaterThan(240);
    expect(at(rgba, width, 190, 45)).toBeLessThan(80);
  });

  it("turns cream paper white in colour, and keeps blue ink blue", () => {
    const width = 100;
    const height = 60;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      const ink = Math.floor(i / width) >= 30 && Math.floor(i / width) < 34 && i % 10 < 5;
      rgba.set(ink ? [40, 50, 150, 255] : [233, 228, 216, 255], i * 4);
    }
    whitenPaper(rgba, width, height, false);
    const paper = Array.from(rgba.subarray(0, 3));
    expect(Math.min(...paper)).toBeGreaterThan(245);
    expect(Math.max(...paper) - Math.min(...paper)).toBeLessThan(6);
    const ink = Array.from(rgba.subarray((30 * width) * 4, (30 * width) * 4 + 3));
    expect(ink[2]!).toBeGreaterThan(ink[0]! + 40);
  });
});

describe("packBilevel", () => {
  it("packs one bit per pixel, 1 for white, rows padded to whole bytes", () => {
    const width = 10;
    const rgba = new Uint8ClampedArray(width * 2 * 4).fill(255);
    // Row 0: black at x = 0 and x = 9. Row 1: all white except x = 8.
    for (const [x, y] of [[0, 0], [9, 0], [8, 1]] as const) rgba.set([0, 0, 0, 255], (y * width + x) * 4);
    expect([...packBilevel(rgba, width, 2)]).toEqual([0b01111111, 0b10000000, 0b11111111, 0b01000000]);
  });

  it("counts transparent pixels as white", () => {
    expect([...packBilevel(new Uint8ClampedArray(4), 1, 1)]).toEqual([0b10000000]);
  });
});
