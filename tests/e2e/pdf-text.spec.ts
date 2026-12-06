import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { GHOSTSCRIPT_ENCRYPTED_PDF } from "../fixtures/encrypted-pdf";
import { makePdf } from "../helpers/pdf";
import { noisePng } from "../helpers/png";
import { downloadFrom, hydrated, pdfFile, recordRequests } from "./helpers";

/** Reading a PDF can take a while on CI's slow WebKit. */
const READ_TIMEOUT = 30_000;

/** A letter with a few lines of text, the way a typed form or bank statement has. */
async function letterPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  ["Name: Asha Kumari", "Roll no. 42", "Result: Passed"].forEach((line, i) => page.drawText(line, { x: 60, y: 760 - i * 24, size: 14, font }));
  return doc.save();
}

/** A "scanned" page: a picture of something, with no text in it. */
async function scannedPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const image = await doc.embedPng(noisePng(200, 280));
  doc.addPage([400, 560]).drawImage(image, { x: 0, y: 0, width: 400, height: 560 });
  return doc.save();
}

test.describe("PDF to text", () => {
  test("copies the text out of a PDF, on the device", async ({ page, baseURL, browserName, context }) => {
    const network = recordRequests(page);
    await page.goto("/tools/pdf-to-text");
    const input = page.getByTestId("pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("result.pdf", await letterPdf()));
    await page.getByRole("button", { name: "Get the text" }).click();

    const result = page.getByTestId("pdf-text-result");
    await expect(result.getByText("1 page · 8 words")).toBeVisible({ timeout: READ_TIMEOUT });
    const text = result.getByRole("textbox", { name: "Text from the PDF" });
    await expect(text).toHaveValue("Name: Asha Kumari\nRoll no. 42\nResult: Passed");
    await expect(result.getByText("Little or no text found")).toHaveCount(0);

    const { download, bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download .txt" }).click());
    expect(download.suggestedFilename()).toBe("result.txt");
    expect(new TextDecoder().decode(bytes)).toBe("Name: Asha Kumari\nRoll no. 42\nResult: Passed");

    if (browserName === "chromium") {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await result.getByRole("button", { name: "Copy text" }).click();
      await expect(page.getByText("Text copied.")).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Name: Asha Kumari\nRoll no. 42\nResult: Passed");
    }
    network.assertNoUploads(baseURL!);
  });

  test("marks where each page starts, when asked", async ({ page }) => {
    await page.goto("/tools/pdf-to-text");
    const input = page.getByTestId("pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("marks.pdf", await makePdf([1, 2])));
    await page.getByRole("button", { name: "Get the text" }).click();
    const text = page.getByTestId("pdf-text");
    await expect(text).toHaveValue("Page 1\n\nPage tag 1\n\n\nPage 2\n\nPage tag 2", { timeout: READ_TIMEOUT });
    // The setting changes the text straight away, without reading the PDF again.
    await page.getByLabel("Show where each page starts").uncheck();
    await expect(text).toHaveValue("Page tag 1\n\nPage tag 2");
    const { bytes } = await downloadFrom(page, () => page.getByRole("button", { name: "Download .txt" }).click());
    expect(new TextDecoder().decode(bytes)).toBe("Page tag 1\n\nPage tag 2");
  });

  test("says when a PDF is scanned pages, and points to PDF to image", async ({ page }) => {
    await page.goto("/tools/pdf-to-text");
    const input = page.getByTestId("pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("scan.pdf", await scannedPdf()));
    await page.getByRole("button", { name: "Get the text" }).click();
    const result = page.getByTestId("pdf-text-result");
    await expect(result.getByText("Little or no text found")).toBeVisible({ timeout: READ_TIMEOUT });
    await expect(result.getByRole("button", { name: "Copy text" })).toBeDisabled();
    await result.getByRole("link", { name: "Read the text with Image to text (OCR)" }).click();
    await expect(page).toHaveURL(/\/tools\/image-to-text$/);
  });

  test("opens a password-protected PDF with its password", async ({ page }) => {
    const network = recordRequests(page);
    await page.goto("/tools/pdf-to-text");
    const input = page.getByTestId("pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("e-aadhaar.pdf", GHOSTSCRIPT_ENCRYPTED_PDF));
    const lock = page.getByTestId("pdf-password");
    const field = lock.getByLabel("PDF password");
    await field.fill("test1234");
    await field.press("Enter");
    await expect(lock).toHaveCount(0, { timeout: READ_TIMEOUT });
    await expect(page.getByText(/PDF · 1 page · .* · opened with its password/)).toBeVisible();
    await page.getByRole("button", { name: "Get the text" }).click();
    await expect(page.getByTestId("pdf-text-result")).toBeVisible({ timeout: READ_TIMEOUT });
    expect(network.requests.filter((request) => request.url.includes("test1234"))).toEqual([]);
  });

  test("the result has no WCAG A/AA violations, and the page works in Hindi", async ({ page }) => {
    await page.goto("/tools/pdf-to-text");
    let input = page.getByTestId("pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("marks.pdf", await makePdf([1, 2])));
    await page.getByRole("button", { name: "Get the text" }).click();
    await expect(page.getByTestId("pdf-text-result")).toBeVisible({ timeout: READ_TIMEOUT });
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

    await page.goto("/hi/tools/pdf-to-text");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("PDF से टेक्स्ट");
    input = page.getByTestId("pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("marks.pdf", await makePdf([1])));
    await page.getByRole("button", { name: "टेक्स्ट निकालें" }).click();
    await expect(page.getByTestId("pdf-text")).toHaveValue("Page tag 1", { timeout: READ_TIMEOUT });
  });
});
