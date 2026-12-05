import { describe, expect, it } from "vitest";
import { CARD_ASPECT, CARD_MM, ID_CARD_PAGE, POINTS_PER_MM, layoutCardSides, pixelsFor } from "@/lib/file-processing/pdf/id-card-layout";

const [PAGE_W, PAGE_H] = ID_CARD_PAGE;
const mm = (points: number) => points / POINTS_PER_MM;
const card = { width: 1011, height: 638 };

describe("ID card page layout", () => {
  it("prints a card-shaped crop at real card size, centred, front above back", () => {
    const [front, back] = layoutCardSides([card, card], "actual");
    for (const side of [front!, back!]) {
      expect(mm(side.width)).toBeCloseTo(CARD_MM.width, 1);
      expect(side.width / side.height).toBeCloseTo(card.width / card.height, 3);
      expect(side.x + side.width / 2).toBeCloseTo(PAGE_W / 2, 6);
    }
    expect(back!.y).toBeGreaterThan(front!.y + front!.height);
    // The pair is centred on the page.
    expect(front!.y).toBeCloseTo(PAGE_H - (back!.y + back!.height), 6);
  });

  it("keeps an upright card upright: the long side is the height", () => {
    const [side] = layoutCardSides([{ width: 638, height: 1011 }], "actual");
    expect(mm(side!.height)).toBeCloseTo(CARD_MM.width, 1);
    expect(side!.width).toBeLessThan(side!.height);
  });

  it("makes the card as wide as the page's margins allow when large", () => {
    const [front, back] = layoutCardSides([card, card], "large");
    expect(mm(front!.width)).toBeCloseTo(210 - 2 * 15, 1);
    expect(back!.width).toBeCloseTo(front!.width, 6);
  });

  it("shrinks very tall crops to fit their half of the page, never past the margins", () => {
    const rects = layoutCardSides([{ width: 100, height: 400 }, card], "large");
    for (const rect of rects) {
      expect(rect.x).toBeGreaterThanOrEqual(15 * POINTS_PER_MM - 1e-6);
      expect(rect.y).toBeGreaterThanOrEqual(15 * POINTS_PER_MM - 1e-6);
      expect(rect.x + rect.width).toBeLessThanOrEqual(PAGE_W - 15 * POINTS_PER_MM + 1e-6);
      expect(rect.y + rect.height).toBeLessThanOrEqual(PAGE_H - 15 * POINTS_PER_MM + 1e-6);
    }
    expect(rects[0]!.width / rects[0]!.height).toBeCloseTo(0.25, 6);
    expect(rects[1]!.y).toBeGreaterThan(rects[0]!.y + rects[0]!.height);
  });

  it("centres a front-only page, and places nothing for no sides", () => {
    const [only] = layoutCardSides([card], "actual");
    expect(only!.y + only!.height / 2).toBeCloseTo(PAGE_H / 2, 6);
    expect(layoutCardSides([], "actual")).toEqual([]);
  });

  it("knows the ID-1 card shape and the pixels needed to print it", () => {
    expect(CARD_ASPECT).toBeCloseTo(1.586, 3);
    expect(pixelsFor(CARD_MM.width * POINTS_PER_MM, 300)).toBe(1011);
    expect(pixelsFor(PAGE_W, 200)).toBe(1654);
    expect(pixelsFor(PAGE_H, 200)).toBe(2339);
  });
});
