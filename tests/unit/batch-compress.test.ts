import { describe, expect, it } from "vitest";
import { keepAsItIs, zipEntries } from "@/features/batch-compress/compress-batch";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import { findImageDetails } from "@/lib/file-processing/metadata/image-details";
import { stripJpegMetadata } from "@/lib/file-processing/strip-metadata";
import { GRADIENT_JPEG_64x48 } from "../fixtures/jpeg";
import { PHONE_EXIF, withExif } from "../helpers/exif";

const tagged = withExif(stripJpegMetadata(GRADIENT_JPEG_64x48)!, PHONE_EXIF);

function inspected(bytes: Uint8Array, name = "photo.jpg"): InspectedImage {
  const file = new File([bytes as Uint8Array<ArrayBuffer>], name, { type: "image/jpeg" });
  return { file, format: "jpeg", width: 64, height: 48, size: bytes.length, hasAlpha: false, orientation: 6 } as InspectedImage;
}

describe("photos already under the limit", () => {
  it("are kept as they are, without their hidden details", async () => {
    const kept = await keepAsItIs(inspected(tagged), { format: "jpeg", maxBytes: 50_000, allowResize: true });
    expect(kept).not.toBeNull();
    const bytes = new Uint8Array(await kept!.arrayBuffer());
    expect(findImageDetails(bytes, "jpeg")).toEqual([]);
    expect(readImageMetadata(bytes)).toMatchObject({ width: 64, height: 48, orientation: 6 });
    expect(kept!.size).toBeLessThan(tagged.length);
  });

  it("are compressed when over the limit or in another format", async () => {
    expect(await keepAsItIs(inspected(tagged), { format: "jpeg", maxBytes: 1_000, allowResize: true })).toBeNull();
    expect(await keepAsItIs(inspected(tagged), { format: "webp", maxBytes: 50_000, allowResize: true })).toBeNull();
  });
});

describe("zipEntries", () => {
  it("includes only the files that were made", async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3])]);
    const entries = await zipEntries([
      { id: "a", name: "a.jpg", before: 9, status: "met", blob, outputName: "a-compressed.jpg" },
      { id: "b", name: "b.jpg", before: 9, status: "error" },
    ]);
    expect(entries.map((entry) => entry.name)).toEqual(["a-compressed.jpg"]);
    expect([...entries[0]!.data]).toEqual([1, 2, 3]);
  });
});
