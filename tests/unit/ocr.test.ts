import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { countText } from "@/features/image-to-text/ocr-text";
import { summarise } from "@/features/image-to-text/read-text";
import { OCR_MAX_PIXELS, OCR_MIN_SIDE, TESSDATA_VERSION, TESSERACT_CORE_VERSION, TESSERACT_PATHS, TESSERACT_VERSION, ocrScale, tidyText } from "@/lib/file-processing/ocr/tesseract";

const ROOT = process.cwd();
const installed = (name: string) => JSON.parse(readFileSync(join(ROOT, "node_modules", name, "package.json"), "utf8")).version as string;

describe("the self-hosted text reader", () => {
  it("matches the installed tesseract.js, core and language data", () => {
    expect(TESSERACT_VERSION).toBe(installed("tesseract.js"));
    expect(TESSERACT_CORE_VERSION).toBe(installed("tesseract.js-core"));
    expect(TESSDATA_VERSION).toBe(installed("@tesseract.js-data/eng"));
    expect(TESSDATA_VERSION).toBe(installed("@tesseract.js-data/hin"));
  });

  it("loads only from this site's /vendor folder, without a blob worker or browser storage", () => {
    expect(TESSERACT_PATHS).toEqual({
      workerPath: `/vendor/tesseract/${TESSERACT_VERSION}/worker.min.js`,
      corePath: `/vendor/tesseract/core/${TESSERACT_CORE_VERSION}/`,
      langPath: `/vendor/tesseract/lang/${TESSDATA_VERSION}`,
    });
    const loader = readFileSync(join(ROOT, "lib/file-processing/ocr/tesseract.ts"), "utf8");
    expect(loader).toMatch(/workerBlobURL: false/);
    expect(loader).toMatch(/cacheMethod: "none"/);
    expect(loader).toMatch(/OEM\.LSTM_ONLY/);
  });

  it("is copied into /public on install, dev and build", () => {
    const scripts = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).scripts as Record<string, string>;
    for (const name of ["postinstall", "predev", "prebuild"]) expect(scripts[name]).toContain("node scripts/copy-tesseract.mjs");
    const copy = readFileSync(join(ROOT, "scripts/copy-tesseract.mjs"), "utf8");
    for (const file of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js", "worker.min.js", "4.0.0_best_int"]) expect(copy).toContain(file);
  });
});

describe("reading text", () => {
  it("tidies Tesseract's text", () => {
    expect(tidyText("  \nName: ASHA  \r\n\n\n\nDOB 01/02/2000\t\n\n")).toBe("Name: ASHA\n\nDOB 01/02/2000");
    expect(tidyText("")).toBe("");
  });

  it("enlarges small pictures and shrinks huge ones", () => {
    expect(ocrScale(900, 600)).toBe(2);
    expect(ocrScale(1200, 800)).toBeCloseTo(OCR_MIN_SIDE / 1200);
    expect(ocrScale(2480, 3508)).toBe(1);
    const huge = ocrScale(6000, 4000);
    expect(huge).toBeLessThan(1);
    expect(6000 * huge * 4000 * huge).toBeCloseTo(OCR_MAX_PIXELS, -3);
    expect(ocrScale(0, 100)).toBe(1);
  });

  it("counts words and characters, in Hindi too", () => {
    expect(countText("भारत सरकार\nGovernment of India")).toEqual({ words: 5, characters: 26 });
    expect(countText("   ")).toEqual({ words: 0, characters: 0 });
  });

  it("weights confidence by how much text each page has", () => {
    const result = summarise([
      { pageNumber: 1, text: "abcd efgh", confidence: 90 },
      { pageNumber: 2, text: "", confidence: 0 },
      { pageNumber: 3, text: "ab", confidence: 30 },
    ]);
    expect(result.words).toBe(3);
    expect(result.characters).toBe(10);
    expect(result.confidence).toBeCloseTo((90 * 8 + 30 * 2) / 10);
    expect(summarise([]).confidence).toBe(0);
  });
});
