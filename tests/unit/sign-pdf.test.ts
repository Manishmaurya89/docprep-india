import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream, degrees } from "pdf-lib";
import { zlibSync } from "fflate";
import { describe, expect, it } from "vitest";
import { signPdf } from "@/lib/file-processing/pdf/operations";
import {
  type PageFrame,
  type PageRotation,
  clampSpot,
  defaultSpot,
  hasDigitalSignature,
  imagePlacement,
  shownSize,
  spotHeight,
  toUserSpace,
} from "@/lib/file-processing/pdf/sign-layout";
import { extractInk } from "@/lib/file-processing/signature/ink";

/** Where pdf-lib's drawImage puts an image's corners: translate(x, y) · rotate(r) · scale(w, h) applied to the unit square. */
function drawnCorners({ x, y, width, height, rotate }: ReturnType<typeof imagePlacement>) {
  const r = (rotate * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ].map(([u, v]) => ({ x: x + u! * width * cos - v! * height * sin, y: y + u! * width * sin + v! * height * cos, u: u!, v: v! }));
}

/** The inverse of toUserSpace: a user-space point as fractions of the shown page. */
function toShown(frame: PageFrame, point: { x: number; y: number }) {
  const a = (point.x - frame.x) / frame.width;
  const b = (point.y - frame.y) / frame.height;
  switch (frame.rotation) {
    case 0:
      return { u: a, v: 1 - b };
    case 90:
      return { u: b, v: a };
    case 180:
      return { u: 1 - a, v: b };
    case 270:
      return { u: 1 - b, v: 1 - a };
  }
}

const A4 = { width: 595.28, height: 841.89 };

describe("signature placement", () => {
  for (const rotation of [0, 90, 180, 270] as PageRotation[]) {
    it(`lands where it was placed, upright, on a page turned ${rotation}°`, () => {
      // A crop box that does not start at 0, 0, as in many scanned PDFs.
      const frame: PageFrame = { x: 30, y: 50, width: 500, height: 700, rotation };
      const aspect = 3;
      const spot = { x: 0.2, y: 0.6, width: 0.3 };
      const shown = shownSize(frame);
      const h = spotHeight(spot, shown, aspect);
      const placement = imagePlacement(frame, spot, aspect);
      for (const corner of drawnCorners(placement)) {
        const at = toShown(frame, corner);
        // The image's left/right edges are the box's; its bottom (v = 0) is the box's bottom, so it reads upright.
        expect(at.u).toBeCloseTo(spot.x + corner.u * spot.width, 6);
        expect(at.v).toBeCloseTo(spot.y + h - corner.v * h, 6);
      }
      expect(placement.width / placement.height).toBeCloseTo(aspect, 6);
    });
  }

  it("maps the shown page's corners to the crop box's corners", () => {
    const frame: PageFrame = { x: 10, y: 20, width: 100, height: 200, rotation: 90 };
    expect(toUserSpace(frame, 0, 0)).toEqual({ x: 10, y: 20 });
    expect(toUserSpace(frame, 1, 1)).toEqual({ x: 110, y: 220 });
    expect(shownSize(frame)).toEqual({ width: 200, height: 100 });
  });

  it("keeps the signature on the page and shrinks one taller than the page", () => {
    expect(clampSpot({ x: 0.9, y: 0.95, width: 0.3 }, A4, 3)).toMatchObject({ x: 0.7, width: 0.3 });
    const tall = clampSpot({ x: 0, y: 0, width: 1 }, A4, 0.2);
    expect(spotHeight(tall, A4, 0.2)).toBeCloseTo(1, 6);
    expect(clampSpot({ x: -1, y: -1, width: 0 }, A4, 3)).toMatchObject({ x: 0, y: 0, width: 0.04 });
  });

  it("starts about 5 cm wide near the bottom-right corner", () => {
    const spot = defaultSpot(A4, 3);
    expect((spot.width * A4.width) / (72 / 25.4)).toBeCloseTo(50, 0);
    expect(spot.x + spot.width).toBeCloseTo(0.92, 6);
    expect(spot.y + spotHeight(spot, A4, 3)).toBeCloseTo(0.9, 6);
  });

  it("notices a digitally signed PDF", () => {
    expect(hasDigitalSignature(new TextEncoder().encode("<< /Type /Sig /ByteRange [0 10 20 30] >>"))).toBe(true);
    expect(hasDigitalSignature(new TextEncoder().encode("%PDF-1.7 plain"))).toBe(false);
  });
});

/** A 3 × 1 RGBA PNG made by hand (no canvas in Node): transparent, opaque dark blue, transparent. */
function tinyPng(): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(data, 8);
    let crc = ~0;
    for (const byte of out.subarray(4, 8 + data.length)) {
      crc ^= byte;
      for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    view.setUint32(8 + data.length, ~crc >>> 0);
    return out;
  };
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, 3);
  new DataView(header.buffer).setUint32(4, 1);
  header.set([8, 6, 0, 0, 0], 8);
  const pixels = zlibSync(new Uint8Array([0, 0, 0, 0, 0, 20, 40, 160, 255, 0, 0, 0, 0]));
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", pixels), chunk("IEND", new Uint8Array())];
  const png = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    png.set(part, at);
    at += part.length;
  }
  return png;
}

async function threePagePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([595.28, 841.89]);
  doc.addPage([595.28, 841.89]).setRotation(degrees(90));
  doc.addPage([400, 300]);
  doc.setTitle("Form");
  return doc.save();
}

function imagesOn(page: ReturnType<PDFDocument["getPage"]>): number {
  const xobjects = page.node.Resources()?.lookupMaybe(PDFName.of("XObject"), PDFDict);
  return xobjects ? xobjects.keys().length : 0;
}

describe("signPdf", () => {
  it("draws one shared signature image on the chosen pages and keeps the rest of the file", async () => {
    const png = tinyPng();
    const spot = { x: 0.6, y: 0.8, width: 0.25 };
    const out = await signPdf(await threePagePdf(), { png, width: 3, height: 1 }, [
      { pageIndex: 1, spot },
      { pageIndex: 2, spot },
    ]);
    expect(out.pageCount).toBe(3);
    const doc = await PDFDocument.load(out.bytes);
    expect(doc.getTitle()).toBe("Form");
    const [first, second, third] = doc.getPages();
    expect(imagesOn(first!)).toBe(0);
    expect(imagesOn(second!)).toBe(1);
    expect(imagesOn(third!)).toBe(1);
    expect(second!.getRotation().angle).toBe(90);
    // The same image object on both pages.
    const ref = (page: typeof second) => page!.node.Resources()!.lookup(PDFName.of("XObject"), PDFDict).values()[0]!.toString();
    expect(ref(second)).toBe(ref(third));
    // The drawing is wrapped in q … Q and turns the image to cancel the page's rotation.
    const contents = second!.node.Contents() as PDFArray;
    const last = doc.context.lookup(contents.get(contents.size() - 1)) as PDFRawStream;
    const ops = new TextDecoder().decode(decodePDFRawStream(last).decode());
    expect(ops).toMatch(/^q\b/m);
    expect(ops).toContain("Do");
  });

  it("refuses an empty placement list and pages that do not exist", async () => {
    const png = tinyPng();
    const bytes = await threePagePdf();
    await expect(signPdf(bytes, { png, width: 3, height: 1 }, [])).rejects.toMatchObject({ code: "invalid-option" });
    await expect(signPdf(bytes, { png, width: 3, height: 1 }, [{ pageIndex: 5, spot: { x: 0, y: 0, width: 0.2 } }])).rejects.toMatchObject({ code: "page-range" });
  });
});

describe("ink from a photo of a signature", () => {
  /** Paper that gets brighter from left to right (uneven light), with a dark stroke. */
  function photo(width: number, height: number, stroke?: { x: number; y: number; width: number; height: number }) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const o = (y * width + x) * 4;
        const inStroke = stroke && x >= stroke.x && x < stroke.x + stroke.width && y >= stroke.y && y < stroke.y + stroke.height;
        const level = inStroke ? 50 : 170 + Math.round((x / width) * 70);
        data.set([level, level, level, 255], o);
      }
    }
    return data;
  }

  it("keeps the strokes, drops the paper and crops to the signature", () => {
    const stroke = { x: 120, y: 80, width: 160, height: 10 };
    const ink = extractInk(photo(400, 200, stroke), 400, 200, [20, 40, 160]);
    expect(ink).not.toBeNull();
    const { bounds, data, width } = ink!;
    expect(bounds.x).toBeLessThanOrEqual(stroke.x);
    expect(bounds.x + bounds.width).toBeGreaterThanOrEqual(stroke.x + stroke.width);
    expect(bounds.width).toBeLessThan(stroke.width + 20);
    expect(bounds.height).toBeLessThan(stroke.height + 20);
    const alphaAt = (x: number, y: number) => data[((y - bounds.y) * width + (x - bounds.x)) * 4 + 3];
    expect(alphaAt(200, 85)).toBe(255);
    expect(alphaAt(bounds.x, bounds.y)).toBe(0);
    expect([...data.subarray(0, 3)]).toEqual([20, 40, 160]);
  });

  it("finds nothing on blank, unevenly lit paper", () => {
    expect(extractInk(photo(300, 150), 300, 150, [0, 0, 0])).toBeNull();
  });
});
