import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { downloadFrom, hydrated, jpegFile, paperPhoto, recordRequests } from "./helpers";

test.describe("clean a signature photo", () => {
  test("keeps only the ink, on white as JPG or transparent as PNG", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/clean-signature");
    const input = page.getByTestId("image-input");
    await hydrated(input);
    await input.setInputFiles(jpegFile("my-signature.jpg", await paperPhoto(page, true)));

    const result = page.getByTestId("clean-signature-result");
    await expect(result).toHaveAttribute("data-format", "jpeg", { timeout: 15_000 });
    const image = result.getByRole("img", { name: "Your signature, cleaned" });
    // Cropped to the scribble (wider than tall, smaller than the 900 × 500 photo); the shaded paper became pure white.
    const white = await image.evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const corner = ctx.getImageData(0, 0, 1, 1).data;
      return { width: img.naturalWidth, height: img.naturalHeight, corner: [...corner] };
    });
    expect(white.width).toBeLessThan(900);
    expect(white.width / white.height).toBeGreaterThan(1.5);
    expect(white.corner.slice(0, 3).every((value) => value >= 250)).toBe(true);
    const jpg = await downloadFrom(page, () => result.getByRole("button", { name: "Download JPG" }).click());
    expect(jpg.download.suggestedFilename()).toBe("my-signature-clean.jpg");

    await page.getByText("Transparent", { exact: true }).click();
    await expect(result).toHaveAttribute("data-format", "png", { timeout: 15_000 });
    const alpha = await image.evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, 1, 1).data[3];
    });
    expect(alpha).toBe(0);

    // Turning a quarter turn swaps width and height.
    await page.getByRole("button", { name: "Rotate 90° right" }).click();
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalHeight > img.naturalWidth), { timeout: 15_000 }).toBe(true);
    network.assertNoUploads(baseURL!);
  });

  test("says so when there is no signature in the photo, and is accessible", async ({ page }) => {
    await page.goto("/tools/clean-signature");
    const input = page.getByTestId("image-input");
    await hydrated(input);
    await input.setInputFiles(jpegFile("blank.jpg", await paperPhoto(page, false)));
    await expect(page.getByText("No signature was found in this photo.", { exact: false })).toBeVisible({ timeout: 15_000 });
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
});
