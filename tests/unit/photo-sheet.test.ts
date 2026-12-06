import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { photoSheetPdf } from "@/lib/file-processing/pdf/operations";
import { PHOTO_SIZES, SHEETS, layoutPhotoSheet } from "@/lib/file-processing/photo-sheet";
import { GRADIENT_JPEG_64x48 } from "../fixtures/jpeg";

describe("layoutPhotoSheet", () => {
  it("fits eight 3.5 × 4.5 cm photos on a 4 × 6 in print, sideways", () => {
    const layout = layoutPhotoSheet(SHEETS["4x6"], PHOTO_SIZES["35x45"]);
    expect(layout.fits).toBe(8);
    expect(layout.photos).toHaveLength(8);
    expect(layout.sheet).toEqual({ width: 152.4, height: 101.6 });
  });

  it("fits thirty on A4, upright", () => {
    const layout = layoutPhotoSheet(SHEETS.a4, PHOTO_SIZES["35x45"]);
    expect(layout.fits).toBe(30);
    expect(layout.sheet).toEqual({ width: 210, height: 297 });
  });

  it("keeps every photo on the sheet, inside the margin, without overlapping", () => {
    for (const sheet of Object.values(SHEETS)) {
      for (const photo of Object.values(PHOTO_SIZES)) {
        const { sheet: paper, photos } = layoutPhotoSheet(sheet, photo);
        expect(photos.length).toBeGreaterThan(0);
        for (const [i, a] of photos.entries()) {
          expect(a.x).toBeGreaterThanOrEqual(2 - 1e-9);
          expect(a.y).toBeGreaterThanOrEqual(2 - 1e-9);
          expect(a.x + a.width).toBeLessThanOrEqual(paper.width - 2 + 1e-9);
          expect(a.y + a.height).toBeLessThanOrEqual(paper.height - 2 + 1e-9);
          for (const b of photos.slice(i + 1)) {
            const apart = a.x + a.width + 2 <= b.x + 1e-9 || b.x + b.width + 2 <= a.x + 1e-9 || a.y + a.height + 2 <= b.y + 1e-9 || b.y + b.height + 2 <= a.y + 1e-9;
            expect(apart).toBe(true);
          }
        }
      }
    }
  });

  it("centres the grid and fills it row by row when fewer are wanted", () => {
    const all = layoutPhotoSheet(SHEETS["4x6"], PHOTO_SIZES["35x45"]);
    const some = layoutPhotoSheet(SHEETS["4x6"], PHOTO_SIZES["35x45"], { count: 3 });
    expect(some.photos).toEqual(all.photos.slice(0, 3));
    expect(some.fits).toBe(8);
    const first = all.photos[0]!;
    const last = all.photos.at(-1)!;
    expect(first.x).toBeCloseTo(all.sheet.width - (last.x + last.width));
    expect(first.y).toBeCloseTo(all.sheet.height - (last.y + last.height));
  });

  it("fits none when the photo is bigger than the sheet", () => {
    expect(layoutPhotoSheet(SHEETS["4x6"], { width: 120, height: 160 }).photos).toEqual([]);
  });
});

describe("photoSheetPdf", () => {
  it("prints at the real size and stores the photo once", async () => {
    const layout = layoutPhotoSheet(SHEETS["4x6"], PHOTO_SIZES["35x45"]);
    const out = await photoSheetPdf(GRADIENT_JPEG_64x48, layout.sheet, layout.photos, true);
    const doc = await PDFDocument.load(out.bytes);
    const page = doc.getPage(0);
    expect(page.getWidth()).toBeCloseTo(432); // 6 in
    expect(page.getHeight()).toBeCloseTo(288); // 4 in
    const xObjects = page.node.Resources()!.lookup(PDFName.of("XObject"), PDFDict);
    // Eight places, one stored image.
    const refs = new Set(xObjects.keys().map((key) => String(xObjects.get(key))));
    expect(xObjects.keys()).toHaveLength(8);
    expect(refs.size).toBe(1);
  });

  it("refuses an empty sheet", async () => {
    await expect(photoSheetPdf(GRADIENT_JPEG_64x48, SHEETS["4x6"], [], false)).rejects.toMatchObject({ code: "no-file" });
  });
});
