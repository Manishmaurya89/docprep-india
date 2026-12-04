import { expect, test } from "@playwright/test";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import { gradientPng, noisePng } from "../helpers/png";
import { downloadFrom, enterRequirements, pngFile, recordRequests } from "./helpers";

test.describe("photo & signature maker", () => {
  test("prepares an image with a custom preset and validates the output", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/photo-signature?label=Photograph&type=photograph&w=200&h=230&min=20&max=50");
    await expect(page.getByTestId("spec-warnings")).toContainText("You entered these requirements");

    const card = page.getByTestId("document-photograph");
    await card.getByTestId("image-input").setInputFiles(pngFile("me.png", noisePng(600, 760, 7)));
    await expect(card.getByRole("group", { name: /^Crop area:/ })).toBeVisible();
    await card.getByRole("button", { name: "Prepare photograph" }).click();

    const report = card.getByTestId("validation-report");
    await expect(report).toBeVisible({ timeout: 30_000 });
    await expect(report).toHaveAttribute("data-failed", "0");
    await expect(report.locator('[data-finding="pixels"]')).toHaveAttribute("data-status", "pass");
    await expect(report.locator('[data-finding="max-size"]')).toHaveAttribute("data-status", "pass");
    await expect(report.locator('[data-finding="min-size"]')).toHaveAttribute("data-status", "pass");

    const { download, bytes } = await downloadFrom(page, () => card.getByRole("button", { name: "Download photograph.jpg" }).click());
    expect(download.suggestedFilename()).toBe("photograph.jpg");
    expect(readImageMetadata(bytes)).toMatchObject({ format: "jpeg", width: 200, height: 230 });
    expect(bytes.length).toBeLessThanOrEqual(50_000);
    expect(bytes.length).toBeGreaterThanOrEqual(20_480);
    await expect(page.getByTestId("application-checklist")).toContainText("Ready");
    network.assertNoUploads(baseURL!);
  });

  test("reports a failure honestly when the minimum size cannot be reached", async ({ page }) => {
    await page.goto("/tools/photo-signature?label=Signature&type=signature&w=140&h=60&min=10&max=20");
    const card = page.getByTestId("document-signature");
    // A smooth gradient compresses so well that 140×60 px cannot reach 10 KB.
    await card.getByTestId("image-input").setInputFiles(pngFile("sig.png", gradientPng(700, 300)));
    await card.getByRole("button", { name: "Prepare signature" }).click();
    const report = card.getByTestId("validation-report");
    await expect(report).toBeVisible({ timeout: 30_000 });
    await expect(report.locator('[data-finding="min-size"]')).toHaveAttribute("data-status", "fail");
    await expect(report).toContainText("not met");
    await expect(page.getByTestId("application-checklist")).toContainText("1 not met");
  });

  test("builds a PDF from a photo of a certificate within the size limit", async ({ page }) => {
    await page.goto("/tools/photo-signature");
    await enterRequirements(page, { name: "Certificate", type: "educational-certificate", pdf: true, maxKB: 500 });
    const card = page.getByTestId("document-certificate");
    await card.locator('input[type="file"]').setInputFiles(pngFile("certificate.png", gradientPng(1200, 1600)));
    await card.getByRole("button", { name: "Prepare PDF" }).click();
    const report = card.getByTestId("validation-report");
    await expect(report).toBeVisible({ timeout: 30_000 });
    await expect(report.locator('[data-finding="format"]')).toHaveAttribute("data-status", "pass");
    await expect(report.locator('[data-finding="max-size"]')).toHaveAttribute("data-status", "pass");
  });
});
