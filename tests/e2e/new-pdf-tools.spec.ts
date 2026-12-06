import { type Page, expect, test } from "@playwright/test";
import { PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { makePdf } from "../helpers/pdf";
import { noisePng } from "../helpers/png";
import { browserJpeg, downloadFrom, hydrated, pdfFile, recordRequests } from "./helpers";

/** Work on PDFs can take a while on CI's slow WebKit. */
const WORK_TIMEOUT = 45_000;

const jpgFile = (name: string, buffer: Uint8Array) => ({ name, mimeType: "image/jpeg", buffer: Buffer.from(buffer) });

/** A PDF of `pages` pages, each holding a noisy picture that hardly compresses (a couple of hundred KB a page). */
async function heavyPdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) {
    const image = await doc.embedPng(noisePng(300, 300, i + 1));
    doc.addPage([400, 400]).drawImage(image, { x: 50, y: 50, width: 300, height: 300 });
  }
  return doc.save();
}

/** A form with a text box and a tick box, the way application forms have them. */
async function formPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const form = doc.getForm();
  form.createTextField("applicant.full_name").addToPage(page, { x: 100, y: 700, width: 220, height: 24 });
  form.createCheckBox("agree").addToPage(page, { x: 100, y: 650, width: 16, height: 16 });
  return doc.save();
}

/** All the content streams of a PDF, decoded, as one string. */
function decodedStreams(doc: PDFDocument): string {
  let all = "";
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    try {
      all += Buffer.from(decodePDFRawStream(object).decode()).toString("latin1");
    } catch {
      // Not a stream pdf-lib can decode (an image, say).
    }
  }
  return all;
}

/** The colour of one pixel of a picture, decoded in the page. `x` and `y` are shares of its size. */
async function pixelAt(page: Page, bytes: Uint8Array, type: string, x: number, y: number) {
  return page.evaluate(
    async ({ base64, type, x, y }) => {
      const blob = new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type });
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      return Array.from(ctx.getImageData(Math.floor(x * bitmap.width), Math.floor(y * bitmap.height), 1, 1).data);
    },
    { base64: Buffer.from(bytes).toString("base64"), type, x, y },
  );
}

test.describe("Split PDF by size", () => {
  test("cuts a PDF into parts under the limit", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/split-pdf-by-size");
    const input = page.getByTestId("pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("statement.pdf", await heavyPdf(3)));
    await page.getByRole("button", { name: "500 KB", exact: true }).click();
    await page.getByRole("button", { name: "Split into parts under 500 KB" }).click();

    const result = page.getByTestId("size-split-result");
    await expect(result).toBeVisible({ timeout: WORK_TIMEOUT });
    const parts = result.getByTestId("size-split-part");
    expect(await parts.count()).toBeGreaterThan(1);
    await expect(parts.and(page.locator("[data-over-limit]"))).toHaveCount(0);
    let pages = 0;
    for (let index = 0; index < (await parts.count()); index++) {
      const { download, bytes } = await downloadFrom(page, () => parts.nth(index).getByRole("button", { name: "Download" }).click());
      expect(download.suggestedFilename()).toMatch(/^statement-part-\d+(-\d+)?\.pdf$/);
      expect(bytes.length).toBeLessThanOrEqual(500 * 1024);
      pages += (await PDFDocument.load(bytes)).getPageCount();
    }
    expect(pages).toBe(3);
    await expect(result.getByRole("button", { name: "Download all (ZIP)" })).toBeVisible();
    network.assertNoUploads(baseURL!);
  });
});

test.describe("Resize PDF", () => {
  test("puts every page on A4", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/resize-pdf");
    const input = page.getByTestId("pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("mixed.pdf", await makePdf([1, 2])));
    await page.getByRole("button", { name: "Put every page on A4" }).click();

    const result = page.getByTestId("pdf-result");
    await expect(result).toHaveAttribute("data-page-count", "2", { timeout: WORK_TIMEOUT });
    await expect(page.getByTestId("resized-preview")).toBeVisible();
    const { bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    for (const sheet of (await PDFDocument.load(bytes)).getPages().map((p) => p.getSize())) {
      expect(sheet.width).toBeCloseTo(595.28, 0);
      expect(sheet.height).toBeCloseTo(841.89, 0);
    }
    network.assertNoUploads(baseURL!);
  });
});

test.describe("Fill PDF form", () => {
  test("fills the form's boxes and adds text on the page", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/fill-pdf");
    const input = page.getByTestId("pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("form.pdf", await formPdf()));

    const fields = page.getByTestId("fill-fields");
    await fields.getByLabel("1. full name").fill("ASHA KUMARI", { timeout: WORK_TIMEOUT });
    await fields.getByLabel("2. agree").check();
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.getByTestId("fill-selected").getByLabel("What to write").fill("Roll 42");
    await expect(page.getByTestId("fill-item")).toHaveCount(1);
    await page.getByRole("button", { name: "Save filled PDF" }).click();

    const result = page.getByTestId("pdf-result");
    await expect(result).toBeVisible({ timeout: WORK_TIMEOUT });
    const { bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    const filled = await PDFDocument.load(bytes);
    expect(filled.getForm().getTextField("applicant.full_name").getText()).toBe("ASHA KUMARI");
    expect(filled.getForm().getCheckBox("agree").isChecked()).toBe(true);
    // Added text stays real text: Helvetica, written as hex in the page's content.
    expect(decodedStreams(filled)).toContain(`<${Buffer.from("Roll 42").toString("hex").toUpperCase()}>`);
    network.assertNoUploads(baseURL!);
  });
});

test.describe("Mask Aadhaar / hide details", () => {
  test("covers the part you draw a box over", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/mask-aadhaar");
    const input = page.getByTestId("mask-input");
    await hydrated(input);
    await input.setInputFiles(jpgFile("aadhaar.jpg", await browserJpeg(page, 800, 500)));

    const editor = page.getByTestId("mask-editor");
    await expect(editor).toBeVisible({ timeout: WORK_TIMEOUT });
    // A finger drag, as on a phone (the same pointer events a mouse gives).
    await editor.scrollIntoViewIfNeeded();
    const box = (await editor.boundingBox())!;
    const at = (share: number) => ({ clientX: box.x + box.width * share, clientY: box.y + box.height * share });
    const touch = { pointerType: "touch", pointerId: 7, isPrimary: true, button: 0, bubbles: true };
    await editor.dispatchEvent("pointerdown", { ...touch, ...at(0.1) });
    await editor.dispatchEvent("pointermove", { ...touch, ...at(0.3) });
    await editor.dispatchEvent("pointermove", { ...touch, ...at(0.5) });
    await editor.dispatchEvent("pointerup", { ...touch, ...at(0.5) });
    await expect(page.getByTestId("mask-box")).toHaveCount(1);
    await expect(page.getByTestId("mask-count")).toHaveText("1 box.");
    await page.getByRole("button", { name: "Hide and save" }).click();

    const result = page.getByTestId("mask-result");
    await expect(result).toBeVisible({ timeout: WORK_TIMEOUT });
    const { bytes } = await downloadFrom(page, () => result.getByRole("button", { name: /^Download / }).click());
    const [r, g, b] = await pixelAt(page, bytes, "image/jpeg", 0.3, 0.3);
    expect(Math.max(r!, g!, b!)).toBeLessThan(24);
    const outside = await pixelAt(page, bytes, "image/jpeg", 0.8, 0.8);
    expect(Math.max(...outside.slice(0, 3))).toBeGreaterThan(24);
    network.assertNoUploads(baseURL!);
  });

  test("hides the same part of a PDF page, and the PDF keeps no text under it", async ({ page }) => {
    await page.goto("/tools/mask-aadhaar");
    const input = page.getByTestId("mask-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("eaadhaar.pdf", await makePdf([1, 2])));
    const editor = page.getByTestId("mask-editor");
    await expect(editor).toBeVisible({ timeout: WORK_TIMEOUT });
    await page.getByRole("button", { name: "Add a box" }).click();
    await expect(page.getByTestId("mask-box")).toHaveCount(1);
    await page.getByRole("button", { name: "Hide and save" }).click();
    const result = page.getByTestId("pdf-result");
    await expect(result).toHaveAttribute("data-page-count", "2", { timeout: WORK_TIMEOUT });
    const { bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    // Every page is redrawn as a picture, so the hidden text is really gone.
    expect(decodedStreams(await PDFDocument.load(bytes))).not.toContain("Page tag");
  });
});
