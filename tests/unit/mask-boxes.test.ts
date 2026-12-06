import { describe, expect, it } from "vitest";
import { KEY_STEP, MIN_BOX, boxBetween, boxFromKey, boxPixels, clampBox, moveBox, resizeBox } from "@/lib/file-processing/mask-boxes";

const box = { id: 1, page: 0, x: 0.2, y: 0.3, width: 0.4, height: 0.1 };

describe("mask boxes", () => {
  it("makes a box from a drag in any direction, kept on the page", () => {
    expect(boxBetween(2, 1, { x: 0.6, y: 0.5 }, { x: 0.1, y: 0.2 })).toEqual({ id: 2, page: 1, x: 0.1, y: 0.2, width: 0.5, height: 0.3 });
    const off = boxBetween(3, 0, { x: -0.2, y: 0.9 }, { x: 0.3, y: 1.4 });
    expect(off).toMatchObject({ x: 0, y: 0.9, width: 0.3 });
    expect(off.height).toBeCloseTo(0.1);
    // A click without a drag still makes a box big enough to see and grab.
    const dot = boxBetween(4, 0, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 });
    expect(dot.width).toBe(MIN_BOX);
    expect(dot.height).toBe(MIN_BOX);
  });

  it("moves a box but not off the page", () => {
    const moved = moveBox(box, 0.1, -0.1);
    expect(moved.x).toBeCloseTo(0.3);
    expect(moved.y).toBeCloseTo(0.2);
    expect(moveBox(box, 1, 1)).toMatchObject({ x: 0.6, y: 0.9 });
    expect(moveBox(box, -1, -1)).toMatchObject({ x: 0, y: 0 });
  });

  it("resizes from the corner, not past the page edge or below the smallest size", () => {
    const grown = resizeBox(box, 1, 1);
    expect(grown.x).toBeCloseTo(0.2);
    expect(grown.y).toBeCloseTo(0.3);
    expect(grown.x + grown.width).toBeCloseTo(1);
    expect(grown.y + grown.height).toBeCloseTo(1);
    expect(resizeBox(box, -1, -1)).toMatchObject({ width: MIN_BOX, height: MIN_BOX });
  });

  it("moves with arrow keys, resizes with Alt, bigger steps with Shift", () => {
    expect(boxFromKey(box, "ArrowRight", { shift: false, alt: false })!.x).toBeCloseTo(0.2 + KEY_STEP);
    expect(boxFromKey(box, "ArrowUp", { shift: true, alt: false })!.y).toBeCloseTo(0.3 - KEY_STEP * 10);
    expect(boxFromKey(box, "ArrowDown", { shift: false, alt: true })).toMatchObject({ y: 0.3 });
    expect(boxFromKey(box, "ArrowDown", { shift: false, alt: true })!.height).toBeCloseTo(0.1 + KEY_STEP);
    expect(boxFromKey(box, "Enter", { shift: false, alt: false })).toBeNull();
  });

  it("covers whole pixels, rounding outwards", () => {
    expect(boxPixels({ ...box, x: 0.1015, y: 0.209, width: 0.3, height: 0.1 }, 1000, 500)).toEqual({ x: 101, y: 104, width: 301, height: 51 });
    expect(boxPixels(clampBox({ ...box, x: 0.95, width: 0.2 }), 100, 100)).toEqual({ x: 80, y: 30, width: 20, height: 10 });
  });
});
