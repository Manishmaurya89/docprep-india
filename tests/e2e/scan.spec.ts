import { type Page, expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { downloadFrom, hydrated, recordRequests } from "./helpers";

/** Straightening big photos can take a while on CI's slow WebKit. */
const WORK_TIMEOUT = 45_000;

/** A phone photo of a page: a tilted, portrait sheet of paper with lines of writing, on a dark table. */
async function pagePhoto(page: Page): Promise<Uint8Array> {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 900;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#3b332c";
    ctx.fillRect(0, 0, 1200, 900);
    const corners = [
      [340, 60],
      [860, 95],
      [840, 860],
      [310, 830],
    ] as const;
    ctx.fillStyle = "#e9e4d8";
    ctx.beginPath();
    corners.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#20202a";
    ctx.lineWidth = 8;
    for (let row = 0; row < 8; row++) {
      ctx.beginPath();
      ctx.moveTo(400, 180 + row * 80);
      ctx.lineTo(790, 200 + row * 80);
      ctx.stroke();
    }
    const blob: Blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.9));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  });
  return new Uint8Array(Buffer.from(base64, "base64"));
}

test.describe("Scan to PDF", () => {
  test("finds the page in a photo, straightens it and makes a PDF", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/scan-to-pdf");
    // The phone's own camera app takes the photo: no camera permission is needed.
    const camera = page.getByTestId("scan-camera");
    await expect(camera).toHaveAttribute("capture", "environment");
    await expect(camera).toHaveAttribute("accept", "image/*");

    const input = page.getByTestId("scan-input");
    await hydrated(input);
    const photo = await pagePhoto(page);
    await input.setInputFiles({ name: "page-1.jpg", mimeType: "image/jpeg", buffer: Buffer.from(photo) });
    const corners = page.getByTestId("scan-corners");
    await expect(corners.getByText("Found the page’s corners.", { exact: false })).toBeVisible({ timeout: WORK_TIMEOUT });
    await expect(page.getByTestId("scan-corner")).toHaveCount(4);

    // A corner moves with the arrow keys.
    const first = page.getByTestId("scan-corner").first();
    const before = await first.boundingBox();
    await first.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await first.boundingBox())!.x).toBeGreaterThan(before!.x);

    await page.getByRole("button", { name: "Make PDF of 1 page" }).click();
    const result = page.getByTestId("pdf-result");
    await expect(result).toHaveAttribute("data-page-count", "1", { timeout: WORK_TIMEOUT });
    await expect(page.getByTestId("scan-result-page")).toBeVisible();
    const { download, bytes } = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    expect(download.suggestedFilename()).toBe("scan.pdf");
    const sheet = (await PDFDocument.load(bytes)).getPage(0).getSize();
    expect(sheet.width).toBeCloseTo(595.28, 0);
    expect(sheet.height).toBeCloseTo(841.89, 0);
    network.assertNoUploads(baseURL!);
  });

  test("puts several photos in one PDF, in order, and can use the whole photo", async ({ page }) => {
    await page.goto("/tools/scan-to-pdf");
    const input = page.getByTestId("scan-input");
    await hydrated(input);
    const photo = Buffer.from(await pagePhoto(page));
    await input.setInputFiles([
      { name: "page-1.jpg", mimeType: "image/jpeg", buffer: photo },
      { name: "page-2.jpg", mimeType: "image/jpeg", buffer: photo },
    ]);
    const corners = page.getByTestId("scan-corners");
    await expect(corners.getByText("Found the page’s corners.", { exact: false })).toBeVisible({ timeout: WORK_TIMEOUT });
    await expect(corners.getByRole("heading", { name: "Page 1 of 2: corners" })).toBeVisible();
    await page.getByRole("button", { name: "Next page" }).click();
    await expect(corners.getByRole("heading", { name: "Page 2 of 2: corners" })).toBeVisible();
    await page.getByRole("button", { name: "Use whole photo" }).click();
    await expect(corners.getByText("Drag the four dots onto the page’s corners.")).toBeVisible();

    await page.getByRole("button", { name: "Make PDF of 2 pages" }).click();
    const result = page.getByTestId("pdf-result");
    await expect(result).toHaveAttribute("data-page-count", "2", { timeout: WORK_TIMEOUT });
  });
});
