import { crc32 } from "node:zlib";
import { PDFDocument, PDFName, PDFRawStream, type PDFRef, PDFString } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import { findImageDetails, readTiffDetails, removeImageDetails } from "@/lib/file-processing/metadata/image-details";
import { readPdfDetails, removePdfDetails } from "@/lib/file-processing/pdf/operations";
import { stripJpegMetadata } from "@/lib/file-processing/strip-metadata";
import { GRADIENT_JPEG_64x48 } from "../fixtures/jpeg";
import { PHONE_EXIF, buildTiff, withExif } from "../helpers/exif";
import { gradientPng } from "../helpers/png";

const bytesOf = (text: string) => [...new TextEncoder().encode(text)];
/** The fixture carries an (empty) EXIF block and a Photoshop block of its own; this is it without them. */
const CLEAN_JPEG = stripJpegMetadata(GRADIENT_JPEG_64x48)!;

const EXPECTED = [
  { kind: "location", value: "28.61390, 77.20900" },
  { kind: "camera", value: "samsung SM-A525F" },
  { kind: "serial", value: "R58N123" },
  { kind: "taken", value: "2026-11-30 14:22" },
  { kind: "person", value: "Asha Verma" },
];

function segment(marker: number, payload: number[] | Uint8Array): number[] {
  const length = payload.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...payload];
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(bytesOf(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function concat(...parts: (Uint8Array | number[])[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

describe("readTiffDetails", () => {
  it("reads location, camera, serial number, date and owner from EXIF", () => {
    expect(readTiffDetails(PHONE_EXIF, 0, PHONE_EXIF.length)).toEqual(EXPECTED);
  });

  it("survives damaged and looping structures", () => {
    expect(readTiffDetails(new Uint8Array([0x4d, 0x4d, 0, 42, 0, 0, 0, 8]), 0, 8)).toEqual([]);
    expect(readTiffDetails(new Uint8Array([0x00, 0x00, 0, 42, 0, 0, 0, 8, 0, 0]), 0, 10)).toEqual([{ kind: "other" }]);
    const loop = buildTiff([[[0x8769, 4, { ifd: 0 }]]]);
    expect(readTiffDetails(loop, 0, loop.length)).toEqual([]);
    expect(readTiffDetails(PHONE_EXIF, 0, 40).length).toBeLessThan(EXPECTED.length);
  });
});

describe("JPEG", () => {
  const tagged = concat(
    [0xff, 0xd8],
    segment(0xe1, concat(bytesOf("Exif\0\0"), PHONE_EXIF)),
    segment(0xe1, bytesOf("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>")),
    segment(0xfe, bytesOf("Scanned at the bank")),
    CLEAN_JPEG.subarray(2),
    bytesOf("motion-photo-video"),
  );

  it("lists every detail, then removes them all without touching the picture, keeping the orientation", () => {
    expect(findImageDetails(tagged, "jpeg")).toEqual([...EXPECTED, { kind: "xmp" }, { kind: "comment", value: "Scanned at the bank" }, { kind: "appended" }]);
    expect(readImageMetadata(tagged)?.orientation).toBe(6);
    const clean = removeImageDetails(tagged, "jpeg", 6)!;
    expect(findImageDetails(clean, "jpeg")).toEqual([]);
    expect(readImageMetadata(clean)?.orientation).toBe(6);
    expect(Buffer.from(clean).includes("Asha")).toBe(false);
    expect(Buffer.from(clean).includes("motion-photo")).toBe(false);
    // The compressed picture is byte-for-byte the same.
    const sof = (bytes: Uint8Array) => bytes.subarray(bytes.findIndex((byte, i) => byte === 0xff && bytes[i + 1] === 0xc0));
    expect(Buffer.compare(sof(clean), sof(CLEAN_JPEG))).toBe(0);
    // An upright photo needs no EXIF at all.
    expect(findImageDetails(removeImageDetails(tagged, "jpeg", 1)!, "jpeg")).toEqual([]);
    expect(readImageMetadata(removeImageDetails(tagged, "jpeg", 1)!)?.orientation).toBeUndefined();
  });

  it("finds nothing in a clean photo, nor in the empty Photoshop block Apple's encoder adds", () => {
    expect(findImageDetails(CLEAN_JPEG, "jpeg")).toEqual([]);
    // sips and Safari write an empty IPTC record and its checksum (the MD5 of nothing).
    expect(findImageDetails(GRADIENT_JPEG_64x48, "jpeg")).toEqual([]);
  });

  it("reads what a Photoshop block holds", () => {
    const resource = (id: number, data: number[]) => [...bytesOf("8BIM"), id >> 8, id & 0xff, 0, 0, 0, 0, data.length >> 8, data.length & 0xff, ...data, ...(data.length % 2 ? [0] : [])];
    const dataset = (record: number, set: number, text: number[]) => [0x1c, record, set, text.length >> 8, text.length & 0xff, ...text];
    const withBlock = (...parts: number[][]) =>
      concat(CLEAN_JPEG.subarray(0, 2), segment(0xed, [...bytesOf("Photoshop 3.0\0"), ...parts.flat()]), CLEAN_JPEG.subarray(2));
    const version = dataset(2, 0, [0, 4]);
    const caption = dataset(2, 120, bytesOf("Asha at home"));

    expect(findImageDetails(withBlock(resource(0x0404, version), resource(0x03ed, new Array(16).fill(1))), "jpeg")).toEqual([]);
    expect(findImageDetails(withBlock(resource(0x0404, [...version, ...caption])), "jpeg")).toEqual([{ kind: "iptc" }]);
    expect(findImageDetails(withBlock(resource(0x0409, [1, 2, 3])), "jpeg")).toEqual([{ kind: "other" }]);
    // A block that cannot be read counts as present.
    expect(findImageDetails(withBlock(bytesOf("not resources")), "jpeg")).toEqual([{ kind: "iptc" }]);
    expect(findImageDetails(concat(CLEAN_JPEG.subarray(0, 2), segment(0xed, bytesOf("Other 1.0")), CLEAN_JPEG.subarray(2)), "jpeg")).toEqual([{ kind: "iptc" }]);
    // Removing drops the block whatever it holds.
    const cleaned = removeImageDetails(withBlock(resource(0x0404, [...version, ...caption])), "jpeg")!;
    expect(Buffer.from(cleaned).includes("Photoshop")).toBe(false);
  });
});

describe("PNG", () => {
  it("removes EXIF, text notes and the edit time, leaving the original PNG", () => {
    const plain = gradientPng(8, 6);
    const iend = plain.length - 12;
    const tagged = concat(
      plain.subarray(0, iend),
      pngChunk("tEXt", new Uint8Array(bytesOf("Author\0Asha Verma"))),
      pngChunk("eXIf", PHONE_EXIF),
      pngChunk("tIME", new Uint8Array([0x07, 0xea, 11, 30, 14, 22, 1])),
      plain.subarray(iend),
    );
    expect(findImageDetails(tagged, "png")).toEqual([...EXPECTED, { kind: "modified" }, { kind: "text", value: "Author" }]);
    const clean = removeImageDetails(tagged, "png")!;
    expect(Buffer.compare(clean, plain)).toBe(0);
    expect(findImageDetails(clean, "png")).toEqual([]);
  });
});

describe("WebP", () => {
  it("removes EXIF and XMP chunks and clears their flags", () => {
    const chunk = (type: string, data: number[] | Uint8Array) => {
      const padded = data.length % 2 ? [...data, 0] : [...data];
      return concat(bytesOf(type), [data.length & 0xff, (data.length >> 8) & 0xff, 0, 0], padded);
    };
    const vp8x = chunk("VP8X", [0x0c, 0, 0, 0, 7, 0, 0, 5, 0, 0]);
    const image = chunk("VP8L", [0x2f, 7, 0x40, 1, 0x10]);
    const body = concat(bytesOf("WEBP"), vp8x, image, chunk("EXIF", concat(bytesOf("Exif\0\0"), PHONE_EXIF)), chunk("XMP ", bytesOf("<x:xmpmeta/>")));
    const tagged = concat(bytesOf("RIFF"), [body.length & 0xff, (body.length >> 8) & 0xff, 0, 0], body);
    expect(findImageDetails(tagged, "webp")).toEqual([...EXPECTED, { kind: "xmp" }]);
    const clean = removeImageDetails(tagged, "webp")!;
    expect(findImageDetails(clean, "webp")).toEqual([]);
    expect(new DataView(clean.buffer).getUint32(4, true)).toBe(clean.length - 8);
    expect(clean[20]! & 0x0c).toBe(0);
    expect(readImageMetadata(clean)).toMatchObject({ width: 8, height: 6 });
  });
});

describe("PDF details", () => {
  it("reads the document information and XMP, then removes them and keeps the pages", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([300, 300]);
    doc.addPage([300, 300]);
    doc.setTitle("Salary slip");
    doc.setAuthor("Asha Verma");
    doc.setKeywords(["salary", "november"]);
    doc.setCreator("Word");
    doc.setProducer("Acrobat");
    doc.setCreationDate(new Date(2026, 10, 30, 14, 22));
    doc.catalog.set(PDFName.of("Metadata"), doc.context.register(doc.context.flateStream("<x:xmpmeta>Asha</x:xmpmeta>", { Type: "Metadata", Subtype: "XML" })));
    const bytes = await doc.save();

    const found = await readPdfDetails(bytes);
    expect(found.map((item) => item.kind)).toEqual(["title", "author", "keywords", "creator", "producer", "created", "modified", "xmp"]);
    expect(found.find((item) => item.kind === "author")?.value).toBe("Asha Verma");
    expect(found.find((item) => item.kind === "created")?.value).toBe("2026-11-30 14:22");

    const clean = await removePdfDetails(bytes);
    expect(clean.removed).toBe(found.length);
    expect(clean.pageCount).toBe(2);
    expect(await readPdfDetails(clean.bytes)).toEqual([]);
    const reloaded = await PDFDocument.load(clean.bytes, { updateMetadata: false });
    expect(reloaded.getAuthor()).toBeUndefined();
    expect(reloaded.catalog.has(PDFName.of("Metadata"))).toBe(false);
  });

  it("also cleans photos on the pages, XMP on any object, and what older saves left behind", async () => {
    const photo = withExif(CLEAN_JPEG, PHONE_EXIF);
    const first = await PDFDocument.create();
    const page = first.addPage([300, 300]);
    page.drawImage(await first.embedJpg(photo), { x: 10, y: 10, width: 64, height: 48 });
    const doc = await PDFDocument.load(await first.save());
    const [imageRef, image] = doc.context.enumerateIndirectObjects().find(([, object]) => object instanceof PDFRawStream && object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"))! as [PDFRef, PDFRawStream];
    image.dict.set(PDFName.of("Metadata"), doc.context.register(doc.context.flateStream("<x:xmpmeta>Asha Verma</x:xmpmeta>", { Type: "Metadata", Subtype: "XML" })));
    // An earlier save's document information, no longer used but still in the file.
    doc.context.register(doc.context.obj({ Author: PDFString.of("Old Owner") }));
    const bytes = await doc.save({ useObjectStreams: false });
    expect(Buffer.from(bytes).includes("Old Owner")).toBe(true);

    const found = await readPdfDetails(bytes);
    expect(found).toEqual(expect.arrayContaining([{ kind: "xmp" }, ...EXPECTED]));

    const clean = await removePdfDetails(bytes);
    expect(await readPdfDetails(clean.bytes)).toEqual([]);
    const reloaded = await PDFDocument.load(clean.bytes, { updateMetadata: false });
    const objects = reloaded.context.enumerateIndirectObjects().map(([, object]) => object);
    expect(objects.filter((object) => object.toString().includes("Old Owner"))).toEqual([]);
    expect(objects.filter((object) => object instanceof PDFRawStream && object.dict.get(PDFName.of("Type")) === PDFName.of("Metadata"))).toEqual([]);
    // The photo is still there, without its camera details, its picture byte-for-byte the same.
    const cleanImage = reloaded.context.lookup(imageRef);
    expect(cleanImage).toBeInstanceOf(PDFRawStream);
    const jpeg = (cleanImage as PDFRawStream).contents;
    expect(Buffer.from(jpeg).includes("SM-A525F")).toBe(false);
    expect(findImageDetails(jpeg, "jpeg")).toEqual([]);
    const sof = (b: Uint8Array) => b.subarray(b.findIndex((byte, i) => byte === 0xff && b[i + 1] === 0xc0));
    expect(Buffer.compare(sof(jpeg), sof(CLEAN_JPEG))).toBe(0);
  });
});
