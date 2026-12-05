import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";
import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { makeEncryptedPdf, makePdf, pageTags } from "../helpers/pdf";
import { downloadFrom, hydrated, jpegFile, pdfFile, recordRequests } from "./helpers";

/** Distinct images each page of a PDF draws. */
async function imagesPerPage(bytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => {
    const xobjects = page.node.Resources()?.lookupMaybe(PDFName.of("XObject"), PDFDict);
    return new Set(xobjects?.values().map(String) ?? []).size;
  });
}

/** Pages that still carry text (a font), as the original pages did. */
async function pagesWithText(bytes: Uint8Array): Promise<boolean[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => Boolean(page.node.Resources()?.lookupMaybe(PDFName.of("Font"), PDFDict)?.keys().length));
}

/** A plain white JPEG made in the page, so any mark on the result comes from the watermark. */
async function whiteJpeg(page: Page, width: number, height: number): Promise<Uint8Array> {
  const base64 = await page.evaluate(
    async ({ width, height }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      const blob: Blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.95));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary);
    },
    { width, height },
  );
  return new Uint8Array(Buffer.from(base64, "base64"));
}

async function open(page: Page, path = "/tools/watermark") {
  await page.goto(path);
  const input = page.getByTestId("watermark-input");
  await hydrated(input);
  return input;
}

test.describe("watermark ID copies", () => {
  test("stamps the words and the date into a photo, at its own size", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    const input = await open(page);
    await input.setInputFiles(jpegFile("pan-card.jpg", await whiteJpeg(page, 1200, 760)));
    await expect(page.getByText("pan-card.jpg")).toBeVisible();
    await page.getByLabel("Words to stamp").fill("Only for KYC at SBI");
    await expect(page.getByTestId("watermark-preview")).toBeVisible();

    await page.getByRole("button", { name: "Add watermark" }).click();
    const result = page.getByTestId("watermark-result");
    await expect(result).toHaveAttribute("data-format", "jpeg", { timeout: 30_000 });
    // The same size as the photo, and no longer plain white.
    const marked = await result.getByRole("img").evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i]! < 200) dark++;
      return { width: img.naturalWidth, height: img.naturalHeight, darkShare: dark / (data.length / 4) };
    });
    expect(marked.width).toBe(1200);
    expect(marked.height).toBe(760);
    expect(marked.darkShare).toBeGreaterThan(0.01);
    expect(marked.darkShare).toBeLessThan(0.5);

    const { download } = await downloadFrom(page, () => result.getByRole("button", { name: "Download JPG" }).click());
    expect(download.suggestedFilename()).toBe("pan-card-watermarked.jpg");
    network.assertNoUploads(baseURL!);
  });

  test("stamps every page of a PDF on top, or burns it into the pages", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    const input = await open(page);
    await input.setInputFiles(pdfFile("statement.pdf", await makePdf([1, 2, 3])));
    await expect(page.getByText("statement.pdf")).toBeVisible();
    await expect(page.getByText("Page 1 is shown. All 3 pages get the watermark.")).toBeVisible();

    await page.getByRole("button", { name: "Add watermark" }).click();
    const result = page.getByTestId("pdf-result");
    await expect(result).toHaveAttribute("data-page-count", "3", { timeout: 30_000 });
    await expect(result).toContainText("On top of the pages");
    const onTop = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    expect(onTop.download.suggestedFilename()).toBe("statement-watermarked.pdf");
    expect(await imagesPerPage(onTop.bytes)).toEqual([1, 1, 1]);
    // The original pages, text included, with the watermark on top.
    expect(await pageTags(onTop.bytes)).toEqual([1, 2, 3]);
    expect(await pagesWithText(onTop.bytes)).toEqual([true, true, true]);

    await page.getByLabel("Burn it into the pages").check();
    await expect(result).toHaveCount(0);
    await page.getByRole("button", { name: "Add watermark" }).click();
    await expect(result).toContainText("Burned into the pages", { timeout: 60_000 });
    const burned = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    // Each page is now one picture of the page and its watermark, at the same size.
    expect(await imagesPerPage(burned.bytes)).toEqual([1, 1, 1]);
    expect(await pagesWithText(burned.bytes)).toEqual([false, false, false]);
    expect(await pageTags(burned.bytes)).toEqual([1, 2, 3]);
    network.assertNoUploads(baseURL!);
  });

  test("points a locked e-Aadhaar to PDF to JPG, and is accessible", async ({ page }) => {
    const input = await open(page);
    await input.setInputFiles(pdfFile("e-aadhaar.pdf", await makeEncryptedPdf()));
    const hint = page.getByText("Is it an e-Aadhaar or another PDF that opens with a password?");
    await expect(hint).toBeVisible();
    await expect(page.getByRole("link", { name: "PDF to JPG" }).first()).toHaveAttribute("href", "/tools/pdf-to-image");

    await input.setInputFiles(jpegFile("card.jpg", await whiteJpeg(page, 600, 380)));
    await expect(page.getByTestId("watermark-preview")).toBeVisible();
    await expect(hint).toHaveCount(0);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  test("opens from the home page with the dropped PDF, in Hindi", async ({ page }) => {
    await page.goto("/hi");
    const input = page.getByTestId("quick-start-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("aadhaar.pdf", await makePdf([1])));
    await page.getByTestId("quick-start-suggestions").getByRole("link", { name: "ID कॉपी पर वॉटरमार्क" }).click();
    await expect(page).toHaveURL(/\/hi\/tools\/watermark$/);
    await expect(page.getByText("aadhaar.pdf")).toBeVisible();
    await expect(page.getByTestId("watermark-preview")).toBeVisible();
    await page.getByRole("button", { name: "वॉटरमार्क लगाएं" }).click();
    await expect(page.getByTestId("pdf-result")).toHaveAttribute("data-page-count", "1", { timeout: 30_000 });
  });
});
