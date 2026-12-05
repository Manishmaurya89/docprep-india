import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream, degrees } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { watermarkPdf } from "@/lib/file-processing/pdf/operations";
import { type PageFrame, type PageRotation, shownSize, toUserSpace } from "@/lib/file-processing/pdf/sign-layout";
import {
  MAX_COPIES,
  WATERMARK_ANGLE,
  layoutWatermark,
  tiltedBounds,
  watermarkDate,
  watermarkLines,
} from "@/lib/file-processing/watermark/layout";
import { makeEncryptedPdf } from "../helpers/pdf";
import { gradientPng } from "../helpers/png";

/** "Only for KYC at SBI" with a date line, measured in ems. */
const LABEL = { width: 11, height: 2.6 };
const A4 = { width: 595.28, height: 841.89 };

describe("layoutWatermark", () => {
  it("puts one copy in the middle, as large as fits", () => {
    const layout = layoutWatermark(A4, LABEL, { pattern: "single", size: "medium" });
    expect(layout.centres).toEqual([{ x: A4.width / 2, y: A4.height / 2 }]);
    expect(layout.angle).toBe(WATERMARK_ANGLE);
    const bounds = tiltedBounds({ width: layout.width, height: layout.height }, layout.angle);
    expect(bounds.width).toBeLessThanOrEqual(A4.width * 0.85 + 1e-6);
    expect(bounds.height).toBeLessThanOrEqual(A4.height * 0.85 + 1e-6);
    // A very long label shrinks to fit rather than running off the page.
    const long = layoutWatermark(A4, { width: 60, height: 1.6 }, { pattern: "single", size: "large" });
    expect(tiltedBounds({ width: long.width, height: long.height }, long.angle).width).toBeCloseTo(A4.width * 0.85, 6);
  });

  it("tiles copies over the whole page, with one in the middle", () => {
    const page = { width: 1600, height: 1000 };
    const layout = layoutWatermark(page, LABEL, { pattern: "tile", size: "medium" });
    expect(layout.centres.length).toBeGreaterThan(4);
    expect(layout.centres).toContainEqual({ x: 800, y: 500 });
    // No point of the page is far from a copy: within one step along a row or across rows.
    const reach = Math.hypot(layout.width + 2.5 * layout.fontSize, layout.height + 2.2 * layout.fontSize);
    for (let x = 0; x <= page.width; x += 100) {
      for (let y = 0; y <= page.height; y += 100) {
        const nearest = Math.min(...layout.centres.map((c) => Math.hypot(c.x - x, c.y - y)));
        expect(nearest).toBeLessThan(reach);
      }
    }
    // Copies whose centre is off the page are kept only if part of them can show.
    const radius = Math.hypot(layout.width, layout.height) / 2;
    for (const c of layout.centres) {
      expect(c.x).toBeGreaterThanOrEqual(-radius);
      expect(c.x).toBeLessThanOrEqual(page.width + radius);
      expect(c.y).toBeGreaterThanOrEqual(-radius);
      expect(c.y).toBeLessThanOrEqual(page.height + radius);
    }
  });

  it("looks the same on a page of any resolution, and grows with the size option", () => {
    const small = layoutWatermark({ width: 800, height: 500 }, LABEL, { pattern: "tile", size: "medium" });
    const big = layoutWatermark({ width: 1600, height: 1000 }, LABEL, { pattern: "tile", size: "medium" });
    expect(big.fontSize).toBeCloseTo(small.fontSize * 2, 6);
    expect(big.centres.length).toBe(small.centres.length);
    const sizes = (["small", "medium", "large"] as const).map((size) => layoutWatermark(A4, LABEL, { pattern: "tile", size }).fontSize);
    expect(sizes[0]).toBeLessThan(sizes[1]!);
    expect(sizes[1]).toBeLessThan(sizes[2]!);
  });

  it("never draws more than MAX_COPIES on a long, thin page", () => {
    const layout = layoutWatermark({ width: 20_000, height: 150 }, { width: 3, height: 1.6 }, { pattern: "tile", size: "small" });
    expect(layout.centres.length).toBeGreaterThan(0);
    expect(layout.centres.length).toBeLessThanOrEqual(MAX_COPIES);
  });
});

describe("watermark text", () => {
  it("writes dates as dd-mm-yyyy and tidies the words", () => {
    expect(watermarkDate(new Date(2026, 11, 5))).toBe("05-12-2026");
    expect(watermarkLines("  Only for   KYC ", "05-12-2026")).toEqual(["Only for KYC", "05-12-2026"]);
    expect(watermarkLines("Only for KYC", null)).toEqual(["Only for KYC"]);
    expect(watermarkLines("   ", "05-12-2026")).toEqual([]);
  });
});

/** The matrices pdf-lib writes for each drawImage (translate · rotate · scale · skew), from a page's last content stream. */
function drawnImages(doc: PDFDocument, page: ReturnType<PDFDocument["getPage"]>) {
  const contents = page.node.Contents() as PDFArray;
  const last = doc.context.lookup(contents.get(contents.size() - 1)) as PDFRawStream;
  const ops = new TextDecoder().decode(decodePDFRawStream(last).decode());
  return ops
    .split(/\bDo\b/)
    .slice(0, -1)
    .map((segment) => {
      const matrices = [...segment.matchAll(/(-?[\d.e-]+) (-?[\d.e-]+) (-?[\d.e-]+) (-?[\d.e-]+) (-?[\d.e-]+) (-?[\d.e-]+) cm/g)].map((m) => m.slice(1).map(Number));
      const [translate, rotate, scale] = matrices.slice(-4);
      const [x, y] = [translate![4]!, translate![5]!];
      const [cos, sin] = [rotate![0]!, rotate![1]!];
      const [w, h] = [scale![0]!, scale![3]!];
      // The centre of the unit square after scale, rotate and translate.
      return { centre: { x: x + (w / 2) * cos - (h / 2) * sin, y: y + (w / 2) * sin + (h / 2) * cos }, angle: (Math.atan2(sin, cos) * 180) / Math.PI, w, h };
    });
}

/** Distinct image objects a page uses (pdf-lib gives each drawImage its own name for the same object). */
function imageObjects(page: ReturnType<PDFDocument["getPage"]>): string[] {
  const xobjects = page.node.Resources()?.lookupMaybe(PDFName.of("XObject"), PDFDict);
  return [...new Set(xobjects?.values().map(String) ?? [])];
}

describe("watermarkPdf", () => {
  const stamp = { png: gradientPng(40, 10, true), box: LABEL };

  it("centres a single copy on each page as shown, whatever its rotation and crop box", async () => {
    const source = await PDFDocument.create();
    const rotations: PageRotation[] = [0, 90, 180, 270];
    for (const rotation of rotations) {
      const page = source.addPage([600, 800]);
      page.setCropBox(50, 60, 500, 700);
      page.setRotation(degrees(rotation));
    }
    source.setTitle("Aadhaar");
    const out = await watermarkPdf(await source.save(), stamp, { pattern: "single", size: "medium" });
    expect(out.pageCount).toBe(4);
    const doc = await PDFDocument.load(out.bytes);
    expect(doc.getTitle()).toBe("Aadhaar");
    doc.getPages().forEach((page, index) => {
      const frame: PageFrame = { x: 50, y: 60, width: 500, height: 700, rotation: rotations[index]! };
      const [drawn] = drawnImages(doc, page);
      const expected = toUserSpace(frame, 0.5, 0.5);
      expect(drawn!.centre.x).toBeCloseTo(expected.x, 3);
      expect(drawn!.centre.y).toBeCloseTo(expected.y, 3);
      // Tilted as seen: the page's clockwise /Rotate is added to the counter-clockwise tilt.
      const angle = (((drawn!.angle - WATERMARK_ANGLE - rotations[index]!) % 360) + 360) % 360;
      expect(Math.min(angle, 360 - angle)).toBeCloseTo(0, 3);
      const layout = layoutWatermark(shownSize(frame), LABEL, { pattern: "single", size: "medium" });
      expect(drawn!.w).toBeCloseTo(layout.width, 3);
      expect(drawn!.h).toBeCloseTo(layout.height, 3);
    });
  });

  it("tiles every page with one shared image", async () => {
    const source = await PDFDocument.create();
    source.addPage([A4.width, A4.height]);
    source.addPage([400, 250]);
    const out = await watermarkPdf(await source.save(), stamp, { pattern: "tile", size: "small" });
    const doc = await PDFDocument.load(out.bytes);
    const pages = doc.getPages();
    pages.forEach((page) => {
      const { width, height } = page.getSize();
      expect(imageObjects(page)).toHaveLength(1);
      expect(drawnImages(doc, page)).toHaveLength(layoutWatermark({ width, height }, LABEL, { pattern: "tile", size: "small" }).centres.length);
    });
    expect(imageObjects(pages[0]!)).toEqual(imageObjects(pages[1]!));
  });

  it("refuses a locked PDF", async () => {
    await expect(watermarkPdf(await makeEncryptedPdf(), stamp, { pattern: "tile", size: "medium" })).rejects.toMatchObject({ code: "pdf-encrypted" });
  });
});
