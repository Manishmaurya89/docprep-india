import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { readImageMetadata } from "../../lib/file-processing/image-metadata";
import { PHONE_EXIF, withExif } from "../helpers/exif";
import { browserJpeg, downloadFrom, hydrated, jpegFile, pdfFile, recordRequests } from "./helpers";

test.describe("remove hidden details", () => {
  test("shows where a phone photo was taken, then removes it all but the orientation", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/remove-metadata");
    const input = page.getByTestId("details-input");
    await hydrated(input);
    const photo = withExif(await browserJpeg(page, 400, 300), PHONE_EXIF);
    await input.setInputFiles(jpegFile("IMG_2041.jpg", photo));

    const found = page.getByTestId("found-details");
    await expect(found).toHaveAttribute("data-count", "5");
    await expect(found).toContainText("Location (GPS)");
    await expect(found).toContainText("28.61390, 77.20900");
    await expect(found).toContainText("samsung SM-A525F");
    await expect(found).toContainText("Asha Verma");
    await expect(page.getByText("This photo records the place where it was taken.")).toBeVisible();

    await page.getByRole("button", { name: "Remove hidden details" }).click();
    const result = page.getByTestId("clean-result");
    await expect(result).toContainText("5 details");
    await expect(result).toContainText("Checked again: no hidden details are left in the new file.");
    const { download, bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download clean copy" }).click());
    expect(download.suggestedFilename()).toBe("IMG_2041-clean.jpg");
    expect(Buffer.from(bytes).includes("SM-A525F")).toBe(false);
    expect(Buffer.from(bytes).includes("Asha")).toBe(false);
    expect(readImageMetadata(bytes)).toMatchObject({ width: 400, height: 300, orientation: 6 });
    network.assertNoUploads(baseURL!);
  });

  test("removes a PDF's author and app names, and says when a file is already clean", async ({ page }) => {
    const doc = await PDFDocument.create();
    doc.addPage([300, 300]);
    doc.setAuthor("Asha Verma");
    doc.setTitle("Rent agreement");
    await page.goto("/tools/remove-metadata");
    const input = page.getByTestId("details-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("agreement.pdf", await doc.save()));
    const found = page.getByTestId("found-details");
    await expect(found).toContainText("Asha Verma");
    await expect(found).toContainText("Rent agreement");

    await page.getByRole("button", { name: "Remove hidden details" }).click();
    const result = page.getByTestId("pdf-result");
    await expect(result).toHaveAttribute("data-page-count", "1", { timeout: 30_000 });
    const { bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    const clean = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(clean.getAuthor()).toBeUndefined();
    expect(clean.getTitle()).toBeUndefined();

    await page.getByRole("button", { name: "Remove" }).first().click();
    await input.setInputFiles(pdfFile("clean.pdf", bytes));
    await expect(page.getByText("No hidden details found: this file is already clean.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove hidden details" })).toHaveCount(0);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
});
