import { type Page, expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { makePdf } from "../helpers/pdf";
import { gradientPng } from "../helpers/png";
import { browserJpeg, downloadFrom, hydrated, pdfFile, pngFile, recordRequests } from "./helpers";

/** Work on pictures can take a while on CI's slow WebKit. */
const WORK_TIMEOUT = 45_000;

const jpgFile = (name: string, buffer: Uint8Array) => ({ name, mimeType: "image/jpeg", buffer: Buffer.from(buffer) });

/** Picks an option of a segmented control by clicking its label, as a person does: the radio beside it is visually hidden. */
async function choose(page: Page, legend: string, name: string) {
  const group = page.getByRole("group", { name: legend });
  const radio = group.getByRole("radio", { name, exact: true });
  await group.locator("label").getByText(name, { exact: true }).click();
  await expect(radio).toBeChecked();
}

/** JFIF density of a JPEG: [units, x, y], or null when it has no JFIF header. */
function jfifDensity(jpeg: Uint8Array): [number, number, number] | null {
  if (jpeg[2] !== 0xff || jpeg[3] !== 0xe0 || String.fromCharCode(...jpeg.subarray(6, 10)) !== "JFIF") return null;
  return [jpeg[13]!, (jpeg[14]! << 8) | jpeg[15]!, (jpeg[16]! << 8) | jpeg[17]!];
}

/** Decodes a picture in the page and reports what its pixels are like. */
async function pixelStats(page: Page, bytes: Uint8Array, type: string) {
  return page.evaluate(
    async ({ base64, type }) => {
      const blob = new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type });
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let pureBlackOrWhite = true;
      let grey = true;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
        if (r !== g || g !== b) grey = false;
        if (!((r === 0 || r === 255) && grey)) pureBlackOrWhite = false;
      }
      return { width: canvas.width, height: canvas.height, grey, pureBlackOrWhite };
    },
    { base64: Buffer.from(bytes).toString("base64"), type },
  );
}

/** A signature: dark strokes on white paper, drawn in the page. */
async function signaturePng(page: Page): Promise<Uint8Array> {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 200;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#f4f1ea";
    ctx.fillRect(0, 0, 600, 200);
    ctx.strokeStyle = "#1a1a40";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(40, 140);
    ctx.bezierCurveTo(120, 20, 200, 180, 300, 80);
    ctx.bezierCurveTo(380, 10, 460, 170, 560, 60);
    ctx.stroke();
    const blob: Blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b!), "image/png"));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  });
  return new Uint8Array(Buffer.from(base64, "base64"));
}

test.describe("Change DPI", () => {
  test("writes the chosen DPI into a JPG and keeps every pixel", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/change-dpi");
    const input = page.getByTestId("image-input");
    await hydrated(input);
    await input.setInputFiles(jpgFile("photo.jpg", await browserJpeg(page, 600, 400)));
    await choose(page, "New DPI", "200");
    await expect(page.getByTestId("printed-size")).toContainText("7.6 × 5.1 cm");
    await page.getByRole("button", { name: "Set to 200 DPI" }).click();

    const result = page.getByTestId("dpi-result");
    await expect(result).toHaveAttribute("data-dpi", "200", { timeout: WORK_TIMEOUT });
    await expect(result.getByText("The pixels are exactly the same", { exact: false })).toBeVisible();
    const { download, bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download JPG" }).click());
    expect(download.suggestedFilename()).toBe("photo-200dpi.jpg");
    expect(jfifDensity(bytes)).toEqual([1, 200, 200]);
    network.assertNoUploads(baseURL!);
  });
});

test.describe("Black & white", () => {
  test("turns a photo into pure black and white", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/black-and-white");
    const input = page.getByTestId("tone-input");
    await hydrated(input);
    await input.setInputFiles(pngFile("form.png", gradientPng(300, 200)));
    await expect(page.getByTestId("tone-preview")).toHaveAttribute("data-mode", "bw");
    await page.getByRole("button", { name: "Make it black and white" }).click();

    const result = page.getByTestId("tone-result");
    await expect(result).toBeVisible({ timeout: WORK_TIMEOUT });
    const { download, bytes } = await downloadFrom(page, () => result.getByRole("button", { name: /^Download / }).click());
    expect(download.suggestedFilename()).toMatch(/^form.*\.png$/);
    const stats = await pixelStats(page, bytes, "image/png");
    expect(stats).toMatchObject({ width: 300, height: 200, pureBlackOrWhite: true });
    network.assertNoUploads(baseURL!);
  });

  test("makes a grey PDF, page for page", async ({ page }) => {
    await page.goto("/tools/black-and-white");
    const input = page.getByTestId("tone-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("pages.pdf", await makePdf([1, 2])));
    await choose(page, "Make it", "Shades of grey");
    await page.getByRole("button", { name: "Make it grey" }).click();
    const result = page.getByTestId("pdf-result");
    await expect(result).toHaveAttribute("data-page-count", "2", { timeout: WORK_TIMEOUT });
    const { bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
  });
});

test.describe("Passport photo sheet", () => {
  test("puts eight 3.5 × 4.5 cm photos on 4 × 6 in paper", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/passport-photo-sheet");
    const input = page.getByTestId("image-input");
    await hydrated(input);
    await input.setInputFiles(jpgFile("me.jpg", await browserJpeg(page, 600, 800)));
    await expect(page.getByTestId("sheet-summary")).toHaveText("8 photos of 3.5 × 4.5 cm on 4 × 6 in paper.");
    await page.getByRole("button", { name: "Make the photo sheet" }).click();

    const result = page.getByTestId("sheet-result");
    await expect(result).toHaveAttribute("data-count", "8", { timeout: WORK_TIMEOUT });
    await expect(result).toHaveAttribute("data-format", "jpg");
    const { bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download JPG" }).click());
    // 4 × 6 in at 300 DPI, turned sideways to fit more photos.
    expect(await pixelStats(page, bytes, "image/jpeg")).toMatchObject({ width: 1800, height: 1200 });
    expect(jfifDensity(bytes)).toEqual([1, 300, 300]);
    network.assertNoUploads(baseURL!);
  });

  test("saves a PDF at the real size", async ({ page }) => {
    await page.goto("/tools/passport-photo-sheet");
    const input = page.getByTestId("image-input");
    await hydrated(input);
    await input.setInputFiles(jpgFile("me.jpg", await browserJpeg(page, 600, 800)));
    await choose(page, "Paper", "A4");
    await choose(page, "Save as", "PDF");
    await page.getByRole("button", { name: "Make the photo sheet" }).click();
    const result = page.getByTestId("sheet-result");
    await expect(result).toHaveAttribute("data-format", "pdf", { timeout: WORK_TIMEOUT });
    const { bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    const sheet = (await PDFDocument.load(bytes)).getPage(0).getSize();
    expect(sheet.width).toBeCloseTo(595.28, 0);
    expect(sheet.height).toBeCloseTo(841.89, 0);
  });
});

test.describe("Photo + signature", () => {
  test("joins a photo and a signature into one small JPG", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/join-photo-signature");
    const photo = page.getByTestId("join-photo").getByTestId("image-input");
    await hydrated(photo);
    await photo.setInputFiles(jpgFile("photo.jpg", await browserJpeg(page, 400, 500)));
    await page.getByTestId("join-signature").getByTestId("image-input").setInputFiles(pngFile("sign.png", await signaturePng(page)));
    await page.getByLabel("Name under the photo (optional)").fill("ASHA KUMARI");
    await page.getByLabel("Keep under a file size").check();
    await page.getByRole("button", { name: "Join photo and signature" }).click();

    const result = page.getByTestId("join-result");
    await expect(result).toBeVisible({ timeout: WORK_TIMEOUT });
    expect(Number(await result.getAttribute("data-output-size"))).toBeLessThanOrEqual(50 * 1024);
    const { download, bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download JPG" }).click());
    expect(download.suggestedFilename()).toBe("photo-and-signature.jpg");
    const stats = await pixelStats(page, bytes, "image/jpeg");
    // The signature goes below the photo by default: the picture is taller than wide.
    expect(stats.height).toBeGreaterThan(stats.width);
    network.assertNoUploads(baseURL!);
  });
});
