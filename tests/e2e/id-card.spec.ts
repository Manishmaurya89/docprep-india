import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";
import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import { browserJpeg, downloadFrom, hydrated, jpegFile, recordRequests } from "./helpers";

/** Opens the tool and adds a front and a back photo, each a little wider than a card. */
async function addBothSides(page: Page) {
  await page.goto("/tools/id-card-front-back");
  const front = page.getByTestId("id-card-front");
  const back = page.getByTestId("id-card-back");
  await hydrated(front.getByTestId("image-input"));
  const photo = await browserJpeg(page, 1200, 800);
  await front.getByTestId("image-input").setInputFiles(jpegFile("front.jpg", photo));
  await expect(front.getByText("front.jpg")).toBeVisible();
  await back.getByTestId("image-input").setInputFiles(jpegFile("back.jpg", photo));
  await expect(back.getByText("back.jpg")).toBeVisible();
}

test.describe("ID card front and back on one page", () => {
  test("puts both sides on one A4 PDF page at real card size", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await addBothSides(page);
    await page.getByRole("button", { name: "Make the page" }).click();

    const result = page.getByTestId("id-card-result");
    await expect(result).toHaveAttribute("data-format", "pdf", { timeout: 30_000 });
    await expect(result).toContainText("85.6 × 54.0 mm");
    await expect(result.getByRole("img", { name: "The A4 page with your card" })).toBeVisible();

    const { download, bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    expect(download.suggestedFilename()).toBe("id-card-both-sides.pdf");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const [sheet] = doc.getPages();
    expect(sheet!.getWidth()).toBeCloseTo(595.28, 1);
    expect(sheet!.getHeight()).toBeCloseTo(841.89, 1);
    expect(sheet!.node.Resources()!.lookup(PDFName.of("XObject"), PDFDict).keys()).toHaveLength(2);
    network.assertNoUploads(baseURL!);
  });

  test("makes a black-and-white JPG page that prints at A4", async ({ page }) => {
    await addBothSides(page);
    await page.getByText("JPG", { exact: true }).click();
    await page.getByLabel("Black and white").check();
    await page.getByRole("button", { name: "Make the page" }).click();

    const result = page.getByTestId("id-card-result");
    await expect(result).toHaveAttribute("data-format", "jpg", { timeout: 30_000 });
    const { bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download JPG" }).click());
    expect(readImageMetadata(bytes)).toMatchObject({ format: "jpeg", width: 1654, height: 2339, dpi: { x: 200, y: 200 } });
  });

  test("makes a front-only page, and is accessible with photos added", async ({ page }) => {
    await page.goto("/tools/id-card-front-back");
    const front = page.getByTestId("id-card-front");
    await hydrated(front.getByTestId("image-input"));
    await expect(page.getByRole("button", { name: "Make the page" })).toBeDisabled();
    await front.getByTestId("image-input").setInputFiles(jpegFile("front.jpg", await browserJpeg(page, 900, 600)));
    await expect(front.getByText("front.jpg")).toBeVisible();

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

    await page.getByRole("button", { name: "Make the page" }).click();
    const result = page.getByTestId("id-card-result");
    await expect(result).toHaveAttribute("data-format", "pdf", { timeout: 30_000 });
    const { bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    const [sheet] = (await PDFDocument.load(bytes)).getPages();
    expect(sheet!.node.Resources()!.lookup(PDFName.of("XObject"), PDFDict).keys()).toHaveLength(1);
  });

  test("takes two photos dropped on the home page as the front and the back", async ({ page }) => {
    await page.goto("/");
    const input = page.getByTestId("quick-start-input");
    await hydrated(input);
    const photo = await browserJpeg(page, 800, 500);
    await input.setInputFiles([jpegFile("aadhaar-front.jpg", photo), jpegFile("aadhaar-back.jpg", photo)]);
    const suggestions = page.getByTestId("quick-start-suggestions");
    await suggestions.getByRole("link", { name: "ID card front & back on one page" }).click();

    await expect(page).toHaveURL(/\/tools\/id-card-front-back$/);
    await expect(page.getByTestId("id-card-front").getByText("aadhaar-front.jpg")).toBeVisible();
    await expect(page.getByTestId("id-card-back").getByText("aadhaar-back.jpg")).toBeVisible();
  });
});
