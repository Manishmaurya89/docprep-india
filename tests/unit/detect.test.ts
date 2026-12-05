import { describe, expect, it } from "vitest";
import { detectFormat, isConvertibleFormat, isImageFormat, unsupportedFormatHint } from "@/lib/file-processing/detect";
import { AVIF_GRADIENT, BMP_GRADIENT, GIF_GRADIENT, HEIC_GRADIENT, TIFF_TWO_PAGES } from "../fixtures/pictures";
import { GRADIENT_JPEG_64x48 } from "../fixtures/jpeg";
import { gradientPng } from "../helpers/png";
import { makePdf } from "../helpers/pdf";

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);

describe("detectFormat", () => {
  it("detects real JPEG, PNG and PDF content", async () => {
    expect(detectFormat(GRADIENT_JPEG_64x48)).toBe("jpeg");
    expect(detectFormat(gradientPng(4, 4))).toBe("png");
    expect(detectFormat(await makePdf([1]))).toBe("pdf");
  });

  it("detects WebP RIFF containers", () => {
    expect(detectFormat(text("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "))).toBe("webp");
    expect(detectFormat(text("RIFF\u0000\u0000\u0000\u0000WAVEfmt "))).toBe("unknown");
  });

  it("detects the formats that are opened by converting them first", () => {
    expect(detectFormat(text("GIF89a......"))).toBe("gif");
    expect(detectFormat(text("BM.........."))).toBe("bmp");
    expect(detectFormat(text("\u0000\u0000\u0000\u0018ftypheic"))).toBe("heic");
    expect(detectFormat(bytes(0x49, 0x49, 0x2a, 0x00))).toBe("tiff");
    expect(detectFormat(HEIC_GRADIENT)).toBe("heic");
    expect(detectFormat(AVIF_GRADIENT)).toBe("avif");
    expect(detectFormat(TIFF_TWO_PAGES)).toBe("tiff");
    expect(detectFormat(BMP_GRADIENT)).toBe("bmp");
    expect(detectFormat(GIF_GRADIENT)).toBe("gif");
    for (const format of ["heic", "avif", "gif", "bmp", "tiff", "svg"] as const) expect(isConvertibleFormat(format)).toBe(true);
    expect(isConvertibleFormat("jpeg")).toBe(false);
    expect(isConvertibleFormat("pdf")).toBe(false);
  });

  it("tells HEIC from AVIF by the container's brands", () => {
    const ftyp = (major: string, ...compatible: string[]) => text(`\u0000\u0000\u0000${String.fromCharCode(16 + compatible.length * 4)}ftyp${major}\u0000\u0000\u0000\u0000${compatible.join("")}`);
    expect(detectFormat(ftyp("heic", "mif1", "heic"))).toBe("heic");
    expect(detectFormat(ftyp("avif", "mif1", "avif"))).toBe("avif");
    expect(detectFormat(ftyp("avis", "msf1"))).toBe("avif");
    // Generic HEIF major brand: the compatible brands decide.
    expect(detectFormat(ftyp("mif1", "mif1", "avif"))).toBe("avif");
    expect(detectFormat(ftyp("mif1", "mif1", "heic"))).toBe("heic");
    // Other ftyp files (videos) are not pictures.
    expect(detectFormat(ftyp("isom", "isom", "mp41"))).toBe("unknown");
  });

  it("recognises SVG drawings, but not web pages that contain one", () => {
    expect(detectFormat(text('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe("svg");
    expect(detectFormat(text('\ufeff<?xml version="1.0"?>\n<!-- logo -->\n<!DOCTYPE svg>\n<svg viewBox="0 0 1 1"></svg>'))).toBe("svg");
    expect(detectFormat(text("<!DOCTYPE html><html><body><svg></svg></body></html>"))).toBe("unknown");
    expect(detectFormat(text("svg is a format"))).toBe("unknown");
  });

  it("accepts a PDF header preceded by junk within the first 1024 bytes", () => {
    const junk = new Uint8Array(300).fill(0x20);
    const withHeader = new Uint8Array([...junk, ...text("%PDF-1.7\n")]);
    expect(detectFormat(withHeader)).toBe("pdf");
  });

  it("does not trust names: a text file is unknown regardless of extension", () => {
    expect(detectFormat(text("hello, this is not an image"))).toBe("unknown");
    expect(detectFormat(new Uint8Array(0))).toBe("unknown");
    expect(detectFormat(bytes(0xff, 0xd8))).toBe("unknown"); // truncated JPEG marker
  });

  it("classifies image formats and gives specific hints", () => {
    expect(isImageFormat("jpeg")).toBe(true);
    expect(isImageFormat("pdf")).toBe(false);
    // Refused only where the original file is needed (Remove hidden details).
    expect(unsupportedFormatHint("heic")).toMatch(/Convert image makes that new copy/);
    expect(unsupportedFormatHint("svg")).toMatch(/^SVG files are changed into a JPEG or PNG/);
    expect(unsupportedFormatHint("unknown")).toMatch(/Renaming/);
  });
});
