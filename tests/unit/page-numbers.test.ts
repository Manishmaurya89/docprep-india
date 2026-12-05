import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream, degrees } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { addPageNumbers } from "@/lib/file-processing/pdf/operations";
import { CAP_HEIGHT, DEFAULT_PAGE_NUMBERS, numberFontSize, numberLabel, numberOrigin, numberPages } from "@/lib/file-processing/pdf/page-numbers";
import { type PageFrame, type PageRotation, toUserSpace } from "@/lib/file-processing/pdf/sign-layout";
import { makeEncryptedPdf } from "../helpers/pdf";

describe("numberPages", () => {
  it("labels every page, with “of N” as the last number used", () => {
    expect(numberPages(3, { style: "page-n-of-total", startAt: 1, skipFirst: false })).toEqual([
      { pageIndex: 0, text: "Page 1 of 3" },
      { pageIndex: 1, text: "Page 2 of 3" },
      { pageIndex: 2, text: "Page 3 of 3" },
    ]);
    expect(numberPages(3, { style: "n-of-total", startAt: 5, skipFirst: true })).toEqual([
      { pageIndex: 1, text: "5 / 6" },
      { pageIndex: 2, text: "6 / 6" },
    ]);
    expect(numberPages(1, { style: "n", startAt: 1, skipFirst: true })).toEqual([]);
  });

  it("writes each style", () => {
    expect(["n", "n-of-total", "page-n", "page-n-of-total"].map((style) => numberLabel(style as never, 2, 9))).toEqual(["2", "2 / 9", "Page 2", "Page 2 of 9"]);
  });
});

describe("numberOrigin", () => {
  const a4 = { width: 595.28, height: 841.89 };
  it("puts the number at the chosen edge and side, inside the page", () => {
    const size = numberFontSize(a4, "medium");
    expect(size).toBeCloseTo(11, 6);
    const bottomCentre = numberOrigin(a4, 60, size, { vertical: "bottom", horizontal: "center" });
    expect(bottomCentre.x).toBeCloseTo((a4.width - 60) / 2, 6);
    expect(bottomCentre.y).toBeGreaterThan(a4.height - 40);
    expect(bottomCentre.y).toBeLessThan(a4.height);
    const topRight = numberOrigin(a4, 60, size, { vertical: "top", horizontal: "right" });
    expect(topRight.x + 60).toBeLessThan(a4.width);
    expect(topRight.y - CAP_HEIGHT * size).toBeGreaterThan(0);
    expect(numberOrigin(a4, 60, size, { vertical: "top", horizontal: "left" }).x).toBeGreaterThan(0);
  });

  it("scales with the page, within limits", () => {
    expect(numberFontSize({ width: 1190.56, height: 1683.78 }, "medium")).toBeCloseTo(22, 6);
    expect(numberFontSize({ width: 100, height: 100 }, "medium")).toBeCloseTo(5.5, 6);
  });
});

/** Text drawn on a page: its origin and turn (from the Tm matrix) and its words (hex in Tj). */
function drawnText(doc: PDFDocument, page: ReturnType<PDFDocument["getPage"]>) {
  const contents = page.node.Contents() as PDFArray;
  const last = doc.context.lookup(contents.get(contents.size() - 1)) as PDFRawStream;
  const ops = new TextDecoder().decode(decodePDFRawStream(last).decode());
  const tm = ops.match(/(-?[\d.e-]+) (-?[\d.e-]+) (-?[\d.e-]+) (-?[\d.e-]+) (-?[\d.e-]+) (-?[\d.e-]+) Tm/)!.slice(1).map(Number);
  const hex = ops.match(/<([0-9A-Fa-f]+)> Tj/)![1]!;
  const text = hex.match(/../g)!.map((byte) => String.fromCharCode(parseInt(byte, 16))).join("");
  return { x: tm[4]!, y: tm[5]!, angle: (Math.atan2(tm[1]!, tm[0]!) * 180) / Math.PI, text };
}

describe("addPageNumbers", () => {
  it("numbers each page upright as shown, whatever its rotation and crop box", async () => {
    const source = await PDFDocument.create();
    const rotations: PageRotation[] = [0, 90, 180, 270];
    for (const rotation of rotations) {
      const page = source.addPage([600, 800]);
      page.setCropBox(50, 60, 500, 700);
      page.setRotation(degrees(rotation));
    }
    source.setTitle("Report");
    const out = await addPageNumbers(await source.save(), DEFAULT_PAGE_NUMBERS);
    expect(out.pageCount).toBe(4);
    const doc = await PDFDocument.load(out.bytes);
    expect(doc.getTitle()).toBe("Report");
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
    doc.getPages().forEach((page, index) => {
      const frame: PageFrame = { x: 50, y: 60, width: 500, height: 700, rotation: rotations[index]! };
      const shown = frame.rotation % 180 === 0 ? { width: 500, height: 700 } : { width: 700, height: 500 };
      const drawn = drawnText(doc, page);
      expect(drawn.text).toBe(`Page ${index + 1} of 4`);
      const size = numberFontSize(shown, "medium");
      const origin = numberOrigin(shown, font.widthOfTextAtSize(drawn.text, size), size, DEFAULT_PAGE_NUMBERS);
      const expected = toUserSpace(frame, origin.x / shown.width, origin.y / shown.height);
      expect(drawn.x).toBeCloseTo(expected.x, 3);
      expect(drawn.y).toBeCloseTo(expected.y, 3);
      const turn = (((drawn.angle - rotations[index]!) % 360) + 360) % 360;
      expect(Math.min(turn, 360 - turn)).toBeCloseTo(0, 3);
    });
  });

  it("leaves the cover alone when asked, and refuses when nothing is left to number", async () => {
    const source = await PDFDocument.create();
    source.addPage([595, 842]);
    source.addPage([595, 842]);
    const out = await addPageNumbers(await source.save(), { ...DEFAULT_PAGE_NUMBERS, style: "n", skipFirst: true });
    const doc = await PDFDocument.load(out.bytes);
    // The cover has no text drawn on it, so it uses no font.
    const fonts = (index: number) => doc.getPage(index).node.Resources()?.lookupMaybe(PDFName.of("Font"), PDFDict)?.keys().length ?? 0;
    expect(fonts(0)).toBe(0);
    expect(fonts(1)).toBe(1);
    expect(drawnText(doc, doc.getPage(1)).text).toBe("1");

    const single = await PDFDocument.create();
    single.addPage([595, 842]);
    await expect(addPageNumbers(await single.save(), { ...DEFAULT_PAGE_NUMBERS, skipFirst: true })).rejects.toMatchObject({ code: "invalid-option" });
    await expect(addPageNumbers(await makeEncryptedPdf(), DEFAULT_PAGE_NUMBERS)).rejects.toMatchObject({ code: "pdf-encrypted" });
  });
});
