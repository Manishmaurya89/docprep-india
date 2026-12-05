import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { unzipSync } from "fflate";
import { readImageMetadata } from "../../lib/file-processing/image-metadata";
import { PHONE_EXIF, withExif } from "../helpers/exif";
import { browserJpeg, downloadFrom, hydrated, jpegFile, recordRequests } from "./helpers";

test.describe("compress many photos", () => {
  test("brings every photo under the limit, keeps one that already is, and zips them", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/batch-compress-images");
    const input = page.getByTestId("batch-input");
    await hydrated(input);
    const small = withExif(await browserJpeg(page, 40, 30), PHONE_EXIF);
    await input.setInputFiles([
      jpegFile("aadhaar-front.jpg", await browserJpeg(page, 900, 600)),
      jpegFile("marksheet.jpg", await browserJpeg(page, 700, 1000)),
      jpegFile("photo.jpg", small),
      { name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") },
    ]);
    const list = page.getByTestId("batch-list");
    await expect(list.getByRole("listitem")).toHaveCount(4);
    await expect(list).toContainText("900 × 600");

    await page.getByRole("button", { name: "50 KB" }).click();
    await page.getByRole("button", { name: "Compress 3 photos" }).click();
    const result = page.getByTestId("batch-result");
    await expect(result).toHaveAttribute("data-made", "3", { timeout: 60_000 });
    await expect(result).toContainText("All 3 photos are under 50 KB.");
    const items = result.getByTestId("batch-item");
    await expect(items.nth(0)).toHaveAttribute("data-status", "met");
    await expect(items.nth(1)).toHaveAttribute("data-status", "met");
    await expect(items.nth(2)).toHaveAttribute("data-status", "kept");

    const { download, bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download all (ZIP)" }).click());
    expect(download.suggestedFilename()).toBe("compressed-photos.zip");
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toEqual(["aadhaar-front-compressed.jpg", "marksheet-compressed.jpg", "photo-compressed.jpg"]);
    for (const data of Object.values(files)) expect(data.length).toBeLessThanOrEqual(50_000);
    const kept = files["photo-compressed.jpg"]!;
    expect(Buffer.from(kept).includes("Asha")).toBe(false);
    expect(readImageMetadata(kept)).toMatchObject({ width: 40, height: 30, orientation: 6 });

    const one = await downloadFrom(page, () => items.nth(1).getByRole("button", { name: "Download" }).click());
    expect(one.download.suggestedFilename()).toBe("marksheet-compressed.jpg");
    network.assertNoUploads(baseURL!);
  });

  test("says which photos could not reach the limit, and is accessible", async ({ page }) => {
    await page.goto("/tools/batch-compress-images");
    const input = page.getByTestId("batch-input");
    await hydrated(input);
    await input.setInputFiles([jpegFile("scan-1.jpg", await browserJpeg(page, 1200, 900)), jpegFile("scan-2.jpg", await browserJpeg(page, 60, 40))]);
    await page.getByLabel("Largest size for each photo").fill("8");
    await page.getByLabel("Reduce dimensions if needed").uncheck();
    await page.getByRole("button", { name: "Compress 2 photos" }).click();
    const result = page.getByTestId("batch-result");
    await expect(result).toHaveAttribute("data-missed", "1", { timeout: 60_000 });
    await expect(result).toContainText("1 photo could not get under 8 KB.");
    await expect(result.getByTestId("batch-item").first()).toContainText("Still over the limit");

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

    // Removing a photo clears the result and updates the button.
    await page.getByRole("button", { name: "Remove scan-2.jpg" }).click();
    await expect(result).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Compress 1 photo" })).toBeEnabled();
  });
});
