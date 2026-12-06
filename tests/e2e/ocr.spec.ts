import { type Page, expect, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { downloadFrom, hydrated, pdfFile, pngFile } from "./helpers";

/** Loading the reader (about 7 MB) and reading takes a while, most of all on CI. */
const READ_TIMEOUT = 120_000;
test.describe.configure({ timeout: 180_000 });

/** Printed lines of text, black on white, drawn in the page. */
async function textPng(page: Page, lines: string[]): Promise<Uint8Array> {
  const base64 = await page.evaluate(async (lines) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1400;
    canvas.height = 120 + lines.length * 110;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#111111";
    ctx.font = "bold 64px Arial, Helvetica, sans-serif";
    lines.forEach((line, i) => ctx.fillText(line, 60, 120 + i * 110));
    const blob: Blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b!), "image/png"));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }, lines);
  return new Uint8Array(Buffer.from(base64, "base64"));
}

/** Watches every request the page and its workers make. */
function watchRequests(page: Page) {
  const urls: string[] = [];
  const bodies: string[] = [];
  page.context().on("request", (request) => {
    urls.push(request.url());
    if (request.postDataBuffer()?.length || !["GET", "HEAD"].includes(request.method())) bodies.push(`${request.method()} ${request.url()}`);
  });
  return { urls, bodies };
}

test.describe("Image to text (OCR)", () => {
  test("reads printed English text in a picture, on the device", async ({ page, baseURL }) => {
    const network = watchRequests(page);
    await page.goto("/tools/image-to-text");
    const input = page.getByTestId("ocr-input");
    await hydrated(input);
    await input.setInputFiles(pngFile("notice.png", await textPng(page, ["PRIVACY FIRST 2026", "Files stay on this phone"])));
    await expect(page.getByText("about 7 MB", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Read text" }).click();

    const text = page.getByTestId("ocr-text");
    await expect(text).toHaveValue(/PRIVACY FIRST 2026\s+Files stay on this phone/, { timeout: READ_TIMEOUT });
    // The text can be corrected before it is saved.
    await text.fill("PRIVACY FIRST 2026, checked");
    const { download, bytes } = await downloadFrom(page, () => page.getByRole("button", { name: "Download .txt" }).click());
    expect(download.suggestedFilename()).toBe("notice.txt");
    expect(new TextDecoder().decode(bytes)).toBe("PRIVACY FIRST 2026, checked");

    // The reader came from this site, and nothing was sent anywhere.
    expect(network.urls.filter((url) => !url.startsWith(baseURL!) && !url.startsWith("blob:") && !url.startsWith("data:"))).toEqual([]);
    expect(network.bodies).toEqual([]);
    expect(network.urls.some((url) => url.endsWith("/vendor/tesseract/lang/1.0.0/eng.traineddata.gz"))).toBe(true);
    expect(network.urls.some((url) => url.includes("hin.traineddata"))).toBe(false);
  });

  test("reads the pages of a scanned PDF, with English and Hindi loaded", async ({ page }) => {
    const network = watchRequests(page);
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    for (const line of ["ROLL NO 42", "RESULT PASSED"]) doc.addPage([595, 842]).drawText(line, { x: 60, y: 700, size: 40, font });
    await page.goto("/tools/image-to-text");
    const input = page.getByTestId("ocr-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("result.pdf", await doc.save()));
    await page.getByRole("group", { name: "Language of the text" }).getByText("English + Hindi", { exact: true }).click();
    await page.getByLabel("Pages to read").fill("2");
    await page.getByRole("button", { name: "Read text" }).click();

    const result = page.getByTestId("ocr-result");
    await expect(page.getByTestId("ocr-text")).toHaveValue(/RESULT PASSED/, { timeout: READ_TIMEOUT });
    await expect(page.getByTestId("ocr-text")).not.toHaveValue(/ROLL/);
    await expect(result.getByText("2 words")).toBeVisible();
    expect(network.urls.some((url) => url.endsWith("/vendor/tesseract/lang/1.0.0/hin.traineddata.gz"))).toBe(true);
  });

  test("links PDF to text for PDFs made on a computer", async ({ page }) => {
    await page.goto("/tools/image-to-text");
    const input = page.getByTestId("ocr-input");
    await hydrated(input);
    const doc = await PDFDocument.create();
    doc.addPage([200, 200]);
    await input.setInputFiles(pdfFile("typed.pdf", await doc.save()));
    await page.getByRole("link", { name: "PDF to text copies its text exactly" }).click();
    await expect(page).toHaveURL(/\/tools\/pdf-to-text$/);
  });
});
