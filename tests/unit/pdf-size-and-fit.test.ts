import { PDFDict, PDFDocument, PDFName, PDFArray, PDFNumber, type PDFPage } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { fitPagesToPaper, getPageSizes, splitPdfBySize } from "@/lib/file-processing/pdf/operations";
import { boundsToUserBox, contentBounds } from "@/lib/file-processing/pdf/page-fit";
import { encodePng } from "../helpers/png";
import { pageTags, pageWidthFor } from "../helpers/pdf";

/** A PDF whose pages each carry an image of noise (does not compress), tagged by page width like makePdf. */
async function noisyPdf(pages: number, side = 120): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  let seed = 0x9e3779b9;
  const random = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) & 0xff;
  };
  for (let i = 1; i <= pages; i++) {
    const png = encodePng(side, side, () => [random(), random(), random(), 255], { alpha: false });
    const image = await doc.embedPng(png);
    const page = doc.addPage([pageWidthFor(i), 300]);
    page.drawImage(image, { x: 10, y: 10, width: 150, height: 150 });
  }
  return doc.save();
}

describe("splitPdfBySize", () => {
  it("makes parts under the limit, in page order, as few as it can", async () => {
    const bytes = await noisyPdf(7);
    const one = (await splitPdfBySize(bytes, 1_000_000))[0]!;
    expect(one.range).toEqual({ start: 1, end: 7 });
    const parts = await splitPdfBySize(bytes, 130_000);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((part) => part.bytes.length <= 130_000 && !part.overLimit)).toBe(true);
    // Parts follow on from each other and cover every page once.
    const tags = await Promise.all(parts.map((part) => pageTags(part.bytes)));
    expect(tags.flat()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // As long as it can be: a part with the next page added is over the limit.
    const source = await PDFDocument.load(bytes);
    for (const part of parts.slice(0, -1)) {
      const longer = await PDFDocument.create();
      const indices = Array.from({ length: part.range.end - part.range.start + 2 }, (_, i) => part.range.start - 1 + i);
      for (const page of await longer.copyPages(source, indices)) longer.addPage(page);
      expect((await longer.save({ useObjectStreams: true })).length).toBeGreaterThan(130_000);
    }
  });

  it("puts a page bigger than the limit in a part by itself, marked", async () => {
    const bytes = await noisyPdf(3, 160);
    const parts = await splitPdfBySize(bytes, 20_000);
    expect(parts).toHaveLength(3);
    expect(parts.every((part) => part.overLimit)).toBe(true);
    expect(parts.map((part) => part.label)).toEqual(["1", "2", "3"]);
  });
});

function xObjectBoxes(page: PDFPage): number[][] {
  const resources = page.node.Resources()!;
  const xObjects = resources.lookup(PDFName.of("XObject"), PDFDict);
  return xObjects.keys().map((key) => {
    const stream = xObjects.lookup(key) as unknown as { dict: PDFDict };
    const bbox = stream.dict.lookup(PDFName.of("BBox"), PDFArray);
    return bbox.asArray().map((n) => (n as PDFNumber).asNumber());
  });
}

describe("fitPagesToPaper", () => {
  it("uses the paper asked for and places only the chosen part of each page", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([400, 600]).drawRectangle({ x: 100, y: 200, width: 50, height: 80 });
    doc.addPage([400, 600]).drawRectangle({ x: 0, y: 0, width: 400, height: 600 });
    const out = await fitPagesToPaper(await doc.save(), {
      paper: "letter",
      content: [{ left: 100, bottom: 200, right: 150, top: 280 }, null],
    });
    expect(await getPageSizes(out.bytes)).toEqual([
      { width: 612, height: 792 },
      { width: 612, height: 792 },
    ]);
    const result = await PDFDocument.load(out.bytes);
    expect(xObjectBoxes(result.getPage(0))).toEqual([[100, 200, 150, 280]]);
    expect(xObjectBoxes(result.getPage(1))).toEqual([[0, 0, 400, 600]]);
  });

  it("turns the paper for a wide content box", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([400, 600]).drawRectangle({ x: 20, y: 20, width: 300, height: 40 });
    const out = await fitPagesToPaper(await doc.save(), { paper: "legal", content: [{ left: 20, bottom: 20, right: 320, top: 60 }] });
    expect(await getPageSizes(out.bytes)).toEqual([{ width: 1008, height: 612 }]);
  });
});

/** An RGBA image of white paper with dark rectangles drawn on it. */
function paper(width: number, height: number, marks: [number, number, number, number][]): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [left, top, right, bottom] of marks) {
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) rgba.set([20, 20, 20, 255], (y * width + x) * 4);
    }
  }
  return rgba;
}

describe("contentBounds", () => {
  it("finds the box around everything written", () => {
    expect(contentBounds(paper(100, 80, [[10, 5, 30, 20], [50, 40, 70, 60]]), 100, 80)).toEqual({ left: 10, top: 5, right: 70, bottom: 60 });
  });

  it("returns null for a blank page, and ignores a single speck of dust", () => {
    expect(contentBounds(paper(60, 60, []), 60, 60)).toBeNull();
    expect(contentBounds(paper(60, 60, [[3, 3, 4, 4], [20, 20, 40, 40]]), 60, 60)).toEqual({ left: 20, top: 20, right: 40, bottom: 40 });
  });

  it("treats transparent pixels as paper", () => {
    const rgba = new Uint8ClampedArray(20 * 20 * 4); // all transparent black
    expect(contentBounds(rgba, 20, 20)).toBeNull();
  });
});

describe("boundsToUserBox", () => {
  it("turns pixel rows (top down) into PDF user space (bottom up), padded inside the page", () => {
    // A 400×600 pt page drawn at 0.5 px/pt is 200×300 px.
    const box = boundsToUserBox({ left: 20, top: 30, right: 120, bottom: 150 }, [0, 0, 400, 600], 0.5, 10);
    expect(box).toEqual({ left: 30, right: 250, top: 550, bottom: 290 });
    const edge = boundsToUserBox({ left: 0, top: 0, right: 200, bottom: 300 }, [0, 0, 400, 600], 0.5, 10);
    expect(edge).toEqual({ left: 0, right: 400, top: 600, bottom: 0 });
  });

  it("keeps the page's own origin", () => {
    expect(boundsToUserBox({ left: 0, top: 0, right: 10, bottom: 10 }, [50, 100, 250, 400], 1, 0)).toEqual({ left: 50, right: 60, top: 400, bottom: 390 });
  });
});
