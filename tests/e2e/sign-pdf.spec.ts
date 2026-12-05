import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";
import { PDFDict, PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import { makePdf } from "../helpers/pdf";
import { downloadFrom, hydrated, jpegFile, pdfFile, recordRequests } from "./helpers";

/** How many images (XObjects) each page of a PDF draws. */
async function imagesPerPage(bytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => page.node.Resources()?.lookupMaybe(PDFName.of("XObject"), PDFDict)?.keys().length ?? 0);
}

async function openWith(page: Page, bytes: Uint8Array, name = "form.pdf") {
  await page.goto("/tools/sign-pdf");
  const input = page.getByTestId("pdf-input");
  await hydrated(input);
  await input.setInputFiles(pdfFile(name, bytes));
  await expect(page.getByText(name)).toBeVisible();
}

/** A zigzag across the signature pad with the mouse. */
async function drawSignature(page: Page) {
  const pad = page.getByTestId("signature-pad");
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  const at = (x: number, y: number) => [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...at(0.15, 0.6));
  await page.mouse.down();
  for (const [x, y] of [[0.3, 0.3], [0.45, 0.65], [0.6, 0.35], [0.8, 0.55]] as const) await page.mouse.move(...at(x, y), { steps: 5 });
  await page.mouse.up();
}

/** A photo-like JPEG made in the page: paper (unevenly lit), optionally with a dark scribble on it. */
async function paperPhoto(page: Page, withSignature: boolean): Promise<Uint8Array> {
  const base64 = await page.evaluate(async (ink) => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 500;
    const ctx = canvas.getContext("2d")!;
    const light = ctx.createLinearGradient(0, 0, 900, 0);
    light.addColorStop(0, "#c9c6bf");
    light.addColorStop(1, "#f4f2ee");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 900, 500);
    if (ink) {
      ctx.strokeStyle = "#22252b";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(150, 320);
      ctx.bezierCurveTo(250, 80, 330, 420, 430, 220);
      ctx.bezierCurveTo(520, 60, 600, 380, 760, 260);
      ctx.stroke();
    }
    const blob: Blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.9));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }, withSignature);
  return new Uint8Array(Buffer.from(base64, "base64"));
}

test.describe("sign a PDF", () => {
  test("draws a signature, signs the page in view, then every page", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await openWith(page, await makePdf([1, 2, 3]));
    await drawSignature(page);
    await expect(page.getByTestId("signature-box")).toBeVisible();
    await expect(page.getByTestId("signed-pages")).toHaveText("On page 1.");

    await page.getByRole("button", { name: "Sign PDF" }).click();
    const result = page.getByTestId("pdf-result");
    await expect(result).toHaveAttribute("data-page-count", "3", { timeout: 30_000 });
    await expect(result.getByRole("img", { name: "Preview of page 1" })).toBeVisible();
    const first = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    expect(first.download.suggestedFilename()).toBe("form-signed.pdf");
    expect(await imagesPerPage(first.bytes)).toEqual([1, 0, 0]);

    await page.getByRole("button", { name: "Put it on every page" }).click();
    await expect(page.getByTestId("signed-pages")).toHaveText("On pages 1-3.");
    await page.getByRole("button", { name: "Next page" }).click();
    await expect(page.getByText("Page 2 of 3")).toBeVisible();
    await page.getByRole("button", { name: "Remove from this page" }).click();
    await expect(page.getByTestId("signed-pages")).toHaveText("On pages 1, 3.");
    await page.getByRole("button", { name: "Sign PDF" }).click();
    await expect(result).toBeVisible({ timeout: 30_000 });
    const second = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    expect(await imagesPerPage(second.bytes)).toEqual([1, 0, 1]);
    network.assertNoUploads(baseURL!);
  });

  test("moves the signature with the keyboard, and is accessible", async ({ page }) => {
    await openWith(page, await makePdf([1]));
    await drawSignature(page);
    const box = page.getByTestId("signature-box");
    await expect(box).toBeVisible();
    const before = await box.evaluate((el) => (el as HTMLElement).style.left);
    await box.focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowLeft");
    await expect.poll(() => box.evaluate((el) => (el as HTMLElement).style.left)).not.toBe(before);
    const width = await box.evaluate((el) => (el as HTMLElement).style.width);
    await page.keyboard.press("Shift+ArrowRight");
    await expect.poll(() => box.evaluate((el) => (el as HTMLElement).style.width)).not.toBe(width);

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  test("types a name, or takes the ink from a photo of a signature on paper", async ({ page }) => {
    await openWith(page, await makePdf([1]));
    await page.getByText("Typing", { exact: true }).click();
    await page.getByLabel("Your name").fill("Asha Verma");
    await expect(page.getByTestId("signature-preview")).toBeVisible();
    await expect(page.getByTestId("signature-box")).toBeVisible();

    const maker = page.getByTestId("signature-maker");
    await page.getByText("Photo", { exact: true }).click();
    await page.getByTestId("image-input").setInputFiles(jpegFile("blank-paper.jpg", await paperPhoto(page, false)));
    await expect(page.getByText("No signature was found in this photo.", { exact: false })).toBeVisible({ timeout: 15_000 });

    await maker.getByRole("button", { name: "Remove" }).click();
    await page.getByTestId("image-input").setInputFiles(jpegFile("my-signature.jpg", await paperPhoto(page, true)));
    const preview = page.getByTestId("signature-preview");
    await expect(preview).toBeVisible({ timeout: 15_000 });
    // Cropped to the scribble: much wider than tall, and far smaller than the photo.
    const size = await preview.evaluate((img: HTMLImageElement) => ({ width: img.naturalWidth, height: img.naturalHeight }));
    expect(size.width).toBeLessThan(900);
    expect(size.width / size.height).toBeGreaterThan(1.5);

    await page.getByRole("button", { name: "Sign PDF" }).click();
    await expect(page.getByTestId("pdf-result")).toHaveAttribute("data-page-count", "1", { timeout: 30_000 });
  });

  test("warns before signing a PDF that carries a digital signature", async ({ page }) => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    doc.addPage([400, 400]).drawText("Certificate", { x: 40, y: 200, size: 24, font });
    // A signature dictionary with a /ByteRange, as signed PDFs carry.
    doc.catalog.set(PDFName.of("TestSignature"), doc.context.register(doc.context.obj({ Type: "Sig", ByteRange: [0, 100, 200, 300] })));
    await openWith(page, await doc.save({ useObjectStreams: false }), "certificate.pdf");
    await expect(page.getByText("This PDF carries a digital signature")).toBeVisible();
  });
});
