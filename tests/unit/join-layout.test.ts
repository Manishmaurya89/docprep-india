import { describe, expect, it } from "vitest";
import { layoutJoin } from "@/lib/file-processing/join-layout";

const inside = (inner: { x: number; y: number; width: number; height: number }, outer: { x: number; y: number; width: number; height: number }) =>
  inner.x >= outer.x - 1e-9 && inner.y >= outer.y - 1e-9 && inner.x + inner.width <= outer.x + outer.width + 1e-9 && inner.y + inner.height <= outer.y + outer.height + 1e-9;

describe("layoutJoin", () => {
  it("puts the signature under the photo, then the name and date between them", () => {
    const layout = layoutJoin({ width: 350, height: 450 }, { width: 600, height: 200 }, { arrangement: "below", lines: 2, width: 400 });
    expect(layout.photo).toMatchObject({ width: 400, height: Math.round((400 * 450) / 350) });
    expect(layout.signatureBox.width).toBe(400);
    expect(layout.signatureBox.y).toBeGreaterThan(layout.lines[1]!.y);
    expect(layout.lines[0]!.y).toBeGreaterThan(layout.photo.y + layout.photo.height);
    expect(inside(layout.signature, layout.signatureBox)).toBe(true);
    expect(inside(layout.signatureBox, { x: 0, y: 0, width: layout.width, height: layout.height })).toBe(true);
    // The signature keeps its shape.
    expect(layout.signature.width / layout.signature.height).toBeCloseTo(3, 1);
  });

  it("puts the signature beside the photo, as tall as the photo and its text", () => {
    const layout = layoutJoin({ width: 350, height: 450 }, { width: 600, height: 200 }, { arrangement: "beside", lines: 1, width: 300 });
    expect(layout.signatureBox.x).toBeGreaterThan(layout.photo.x + layout.photo.width);
    expect(layout.signatureBox.y).toBe(layout.photo.y);
    expect(layout.signatureBox.height).toBeGreaterThan(layout.photo.height);
    expect(layout.width).toBe(layout.signatureBox.x + layout.signatureBox.width + (layout.photo.x));
    expect(inside(layout.signature, layout.signatureBox)).toBe(true);
  });

  it("leaves no room for text when there are no lines", () => {
    const layout = layoutJoin({ width: 300, height: 400 }, { width: 100, height: 100 }, { arrangement: "below", lines: 0, width: 300 });
    expect(layout.lines).toEqual([]);
    expect(layout.signatureBox.y).toBe(layout.photo.y + layout.photo.height + layout.photo.x);
  });
});
