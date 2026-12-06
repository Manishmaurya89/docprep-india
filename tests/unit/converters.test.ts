import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ProcessingError } from "@/lib/file-processing/errors";
import { downscaleRgba, fitWithin, hasTransparency, headerSize, svgDrawSize, svgLength, svgNaturalSize, tiffPages } from "@/lib/file-processing/import/geometry";
import { LIBHEIF_BASE, LIBHEIF_VERSION } from "@/lib/file-processing/import/libheif";
import { inspectImageFile } from "@/lib/file-processing/inspect";
import { LIMITS } from "@/lib/file-processing/limits";
import { joinPages, looksScanned, piecesToText } from "@/lib/file-processing/pdf/to-text";
import { CONVERT_FROM, CONVERT_LANDING_PAGES, conversionPath, findConvertLanding, targetsFor } from "@/lib/tools/conversions";
import { TOOLS, TOOL_GROUPS, homeTiles, toolsByGroup } from "@/lib/tools/registry";
import { BMP_GRADIENT, GIF_GRADIENT, HEIC_GRADIENT } from "../fixtures/pictures";

describe("opening other picture formats", () => {
  it("shrinks pictures to what a phone's canvas can hold, keeping their shape", () => {
    expect(fitWithin(4032, 3024, LIMITS.maxCanvasPixels, LIMITS.maxOutputSide)).toEqual({ width: 4032, height: 3024 });
    const big = fitWithin(8064, 6048, LIMITS.maxCanvasPixels, LIMITS.maxOutputSide);
    expect(big.width * big.height).toBeLessThanOrEqual(LIMITS.maxCanvasPixels);
    expect(big.width / big.height).toBeCloseTo(8064 / 6048, 2);
    expect(fitWithin(20000, 100, LIMITS.maxCanvasPixels, LIMITS.maxOutputSide)).toEqual({ width: 10000, height: 50 });
  });

  it("reads SVG sizes the way browsers do", () => {
    expect(svgLength("120")).toBe(120);
    expect(svgLength("1in")).toBe(96);
    expect(svgLength("10mm")).toBeCloseTo(37.8, 1);
    expect(svgLength("50%")).toBeNull();
    expect(svgLength("auto")).toBeNull();
    expect(svgNaturalSize({ viewBox: "0 0 120 60" })).toEqual({ width: 120, height: 60 });
    expect(svgNaturalSize({ width: "240", viewBox: "0,0,120,60" })).toEqual({ width: 240, height: 120 });
    expect(svgNaturalSize({ width: "100%", height: "100%" })).toEqual({ width: 300, height: 150 });
    expect(svgNaturalSize({ width: "40px", height: "30px", viewBox: "0 0 4 3" })).toEqual({ width: 40, height: 30 });
  });

  it("draws small SVGs at 2048 pixels on the longer side, and large ones as they are", () => {
    expect(svgDrawSize({ width: 24, height: 12 }, LIMITS.maxCanvasPixels, LIMITS.maxOutputSide)).toEqual({ width: 2048, height: 1024 });
    expect(svgDrawSize({ width: 3000, height: 1000 }, LIMITS.maxCanvasPixels, LIMITS.maxOutputSide)).toEqual({ width: 3000, height: 1000 });
    expect(svgDrawSize({ width: 30000, height: 30000 }, LIMITS.maxCanvasPixels, LIMITS.maxOutputSide)).toEqual({ width: 4096, height: 4096 });
  });

  it("reads GIF and BMP sizes from their headers, before decoding", () => {
    expect(headerSize("gif", GIF_GRADIENT)).toEqual({ width: 96, height: 64 });
    expect(headerSize("bmp", BMP_GRADIENT)).toEqual({ width: 96, height: 64 });
    expect(headerSize("gif", new Uint8Array(4))).toBeNull();
  });

  it("counts a TIFF's pages, leaving out preview thumbnails", () => {
    const page = { t256: [100], t257: [80] };
    const thumbnail = { t254: [1], t256: [10], t257: [8] };
    expect(tiffPages([page, thumbnail, { t256: [50], t257: [40], t254: [0] }, { t34665: [1] }])).toHaveLength(2);
  });

  it("finds see-through pixels and averages them without dark edges", () => {
    expect(hasTransparency(new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255]))).toBe(false);
    expect(hasTransparency(new Uint8Array([1, 2, 3, 255, 4, 5, 6, 0]))).toBe(true);
    // Two pixels, red opaque and black fully transparent, become one half-transparent red pixel.
    expect([...downscaleRgba(new Uint8Array([255, 0, 0, 255, 0, 0, 0, 0]), 2, 1, 1, 1)]).toEqual([255, 0, 0, 128]);
    const grey = new Uint8Array(4 * 4 * 4).fill(200);
    expect([...downscaleRgba(grey, 4, 4, 2, 2)]).toEqual(new Array(16).fill(200));
  });

  it("refuses them where the original file is needed, and says why", async () => {
    const heic = new File([HEIC_GRADIENT as Uint8Array<ArrayBuffer>], "IMG_0001.HEIC");
    const error = await inspectImageFile(heic, { convert: false }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ProcessingError);
    expect((error as ProcessingError).message).toBe('"IMG_0001.HEIC" is a HEIC file, which this tool does not accept.');
    expect((error as ProcessingError).hint).toMatch(/Convert image makes that new copy, and it has no hidden details/);
  });

  it("serves the HEIC reader from this site, from the installed version's folder", () => {
    const installed = JSON.parse(readFileSync(join(process.cwd(), "node_modules/libheif-js/package.json"), "utf8")).version;
    expect(LIBHEIF_VERSION).toBe(installed);
    expect(LIBHEIF_BASE).toBe(`/vendor/libheif/${installed}/`);
    const script = readFileSync(join(process.cwd(), "scripts/copy-libheif.mjs"), "utf8");
    expect(script).toContain("LICENSE");
  });
});

describe("conversion pages and the converter picker", () => {
  it("has one page per conversion, each converting to a picture format", () => {
    const slugs = CONVERT_LANDING_PAGES.map((page) => page.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const page of CONVERT_LANDING_PAGES) {
      expect(page.path).toBe(`/tools/convert-image/${page.from}-to-${page.to}`);
      expect(page.from).not.toBe(page.to);
      expect(["jpeg", "png", "webp"]).toContain(page.format);
    }
    expect(findConvertLanding("heic-to-jpg")).toMatchObject({ from: "heic", to: "jpg", format: "jpeg" });
    expect(findConvertLanding("pdf-to-jpg")).toBeUndefined();
  });

  it("sends every choice to a page that does it", () => {
    expect(conversionPath("heic", "jpg")).toBe("/tools/convert-image/heic-to-jpg");
    expect(conversionPath("gif", "webp")).toBe("/tools/convert-image?to=webp");
    expect(conversionPath("jpg", "pdf")).toBe("/tools/images-to-pdf");
    expect(conversionPath("pdf", "png")).toBe("/tools/pdf-to-image");
    expect(conversionPath("pdf", "text")).toBe("/tools/pdf-to-text");
    expect(targetsFor("pdf")).toEqual(["jpg", "png", "text"]);
    expect(targetsFor("png")).toEqual(["jpg", "webp", "pdf", "text"]);
    expect(targetsFor("svg")).toEqual(["jpg", "png", "webp", "pdf"]);
    expect(conversionPath("jpg", "text")).toBe("/tools/image-to-text");
    for (const from of CONVERT_FROM) {
      for (const to of targetsFor(from)) {
        const path = conversionPath(from, to).split("?")[0]!;
        const known = TOOLS.some((tool) => tool.href === path) || CONVERT_LANDING_PAGES.some((page) => page.path === path);
        expect(known, `${from} → ${to}: ${path}`).toBe(true);
      }
    }
  });
});

describe("tool groups", () => {
  it("puts every tool in one group, and no group is empty", () => {
    const grouped = TOOL_GROUPS.flatMap((group) => toolsByGroup(group).map((tool) => tool.slug));
    expect(grouped.sort()).toEqual(TOOLS.map((tool) => tool.slug).sort());
    for (const group of TOOL_GROUPS) expect(toolsByGroup(group).length).toBeGreaterThan(0);
  });

  it("lists a group's tools in home-tile order", () => {
    const order = homeTiles().map((tool) => tool.slug);
    for (const group of TOOL_GROUPS) {
      const slugs = toolsByGroup(group).map((tool) => tool.slug);
      expect(slugs).toEqual([...slugs].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
    }
    expect(toolsByGroup("convert").map((tool) => tool.slug)).toEqual(["convert-image", "images-to-pdf", "scan-to-pdf", "pdf-to-image", "pdf-to-text", "image-to-text"]);
  });
});

describe("PDF to text", () => {
  const piece = (str: string, y: number, hasEOL = false) => ({ str, transform: [1, 0, 0, 1, 0, y], height: 10, hasEOL });

  it("rebuilds lines from where the text sits on the page", () => {
    expect(piecesToText([piece("Name:", 700), piece(" ", 700), piece("Asha", 700), piece("Roll no. 42", 680)])).toBe("Name: Asha\nRoll no. 42");
    expect(piecesToText([piece("First", 700, true), piece("", 700, true), piece("", 700, true), piece("", 700, true), piece("Second", 650)])).toBe("First\n\nSecond");
    // Superscripts and small shifts stay on the same line.
    expect(piecesToText([piece("x", 700), piece("2", 703)])).toBe("x2");
    expect(piecesToText([])).toBe("");
  });

  it("joins pages, with headings when asked", () => {
    const pages = [
      { pageNumber: 1, text: "One" },
      { pageNumber: 2, text: "Two" },
    ];
    expect(joinPages(pages, false, (n) => `Page ${n}`)).toBe("One\n\nTwo");
    expect(joinPages(pages, true, (n) => `Page ${n}`)).toBe("Page 1\n\nOne\n\n\nPage 2\n\nTwo");
  });

  it("notices scanned PDFs, which have no text to copy", () => {
    expect(looksScanned({ pages: [{ pageNumber: 1, text: "" }], characters: 0, words: 0 })).toBe(true);
    expect(looksScanned({ pages: [{ pageNumber: 1, text: "Hello world, this is text" }], characters: 21, words: 5 })).toBe(false);
  });
});

describe("heic fixture", () => {
  it("is a real HEIC made by sips", () => {
    expect(String.fromCharCode(...HEIC_GRADIENT.slice(4, 12))).toBe("ftypheic");
  });
});
