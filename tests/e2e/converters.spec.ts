import { expect, test } from "@playwright/test";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import { AVIF_GRADIENT, BMP_GRADIENT, GIF_GRADIENT, HEIC_GRADIENT, TIFF_TWO_PAGES } from "../fixtures/pictures";
import { CONVERT_LANDING_PAGES } from "@/lib/tools/conversions";
import { TOOL_GROUPS } from "@/lib/tools/registry";
import { appAlert, downloadFrom, hydrated, recordRequests, sitemapPaths } from "./helpers";

const file = (name: string, mimeType: string, bytes: Uint8Array) => ({ name, mimeType, buffer: Buffer.from(bytes) });
const SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60"><rect x="10" y="10" width="100" height="40" fill="#1a7f5a"/><image href="https://example.com/tracker.png" width="10" height="10"/></svg>`;

test.describe("opening other picture formats", () => {
  test("an iPhone HEIC photo converts to JPG on the device", async ({ page, baseURL, browserName }) => {
    const network = recordRequests(page);
    await page.goto("/tools/convert-image");
    const input = page.getByTestId("image-input");
    await hydrated(input);
    await input.setInputFiles(file("IMG_0001.HEIC", "image/heic", HEIC_GRADIENT));
    await expect(page.getByText("HEIC · 96 × 64 px · 641 B · opened as JPEG")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("IMG_0001.HEIC", { exact: true })).toBeVisible();
    await expect(page.getByText(/HEIC files are opened here on your device/)).toBeVisible();

    await page.getByRole("button", { name: "Convert to JPEG" }).click();
    const result = page.getByTestId("image-result");
    const { download, bytes } = await downloadFrom(page, () => result.getByRole("button", { name: /Download/ }).click());
    expect(download.suggestedFilename()).toBe("IMG_0001.jpg");
    expect(readImageMetadata(bytes)).toMatchObject({ format: "jpeg", width: 96, height: 64 });
    // Chrome cannot read HEIC itself, so the reader comes from this site (never another one).
    const reader = network.requests.filter((r) => r.url.includes("/vendor/libheif/"));
    if (browserName === "chromium") expect(reader.map((r) => new URL(r.url).pathname)).toEqual(expect.arrayContaining(["/vendor/libheif/1.23.5/libheif.js", "/vendor/libheif/1.23.5/libheif.wasm"]));
    network.assertNoUploads(baseURL!);
  });

  test("AVIF, BMP and GIF convert to PNG", async ({ page }) => {
    await page.goto("/tools/convert-image?to=png");
    const input = page.getByTestId("image-input");
    await hydrated(input);
    for (const [name, mime, bytes, label] of [
      ["picture.avif", "image/avif", AVIF_GRADIENT, "AVIF"],
      ["scan.bmp", "image/bmp", BMP_GRADIENT, "BMP"],
      ["sticker.gif", "image/gif", GIF_GRADIENT, "GIF"],
    ] as const) {
      await page.getByTestId("image-input").setInputFiles(file(name, mime, bytes));
      await expect(page.getByText(new RegExp(`^${label} · 96 × 64 px · .* · opened as ${label === "AVIF" ? "JPEG" : "PNG"}$`))).toBeVisible({ timeout: 30_000 });
      await page.getByRole("button", { name: "Convert to PNG" }).click();
      const result = page.getByTestId("image-result");
      const { download, bytes: out } = await downloadFrom(page, () => result.getByRole("button", { name: /Download/ }).click());
      expect(download.suggestedFilename()).toBe(name.replace(/\.\w+$/, ".png"));
      expect(readImageMetadata(out)).toMatchObject({ format: "png", width: 96, height: 64 });
      await page.getByRole("button", { name: "Remove", exact: true }).click();
    }
  });

  test("a two-page TIFF scan: choose the page to convert", async ({ page }) => {
    await page.goto("/tools/convert-image");
    const input = page.getByTestId("image-input");
    await hydrated(input);
    await input.setInputFiles(file("scan.tiff", "image/tiff", TIFF_TWO_PAGES));
    await expect(page.getByText("TIFF · page 1 of 2 · 96 × 64 px", { exact: false })).toBeVisible({ timeout: 30_000 });
    await page.getByLabel("Page", { exact: true }).selectOption({ label: "2" });
    await expect(page.getByText("TIFF · page 2 of 2 · 40 × 30 px", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Convert to JPEG" }).click();
    const { bytes } = await downloadFrom(page, () => page.getByTestId("image-result").getByRole("button", { name: /Download/ }).click());
    expect(readImageMetadata(bytes)).toMatchObject({ format: "jpeg", width: 40, height: 30 });
  });

  test("an SVG drawing becomes a sharp PNG, without fetching what it links to", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/convert-image");
    const input = page.getByTestId("image-input");
    await hydrated(input);
    await input.setInputFiles(file("logo.svg", "image/svg+xml", new TextEncoder().encode(SVG)));
    await expect(page.getByText(/^SVG · 120 × 60 px · .* · opened as PNG at 2048 × 1024 px · has transparency$/)).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Convert to PNG" }).click();
    const { bytes } = await downloadFrom(page, () => page.getByTestId("image-result").getByRole("button", { name: /Download/ }).click());
    expect(readImageMetadata(bytes)).toMatchObject({ format: "png", width: 2048, height: 1024 });
    network.assertNoUploads(baseURL!);
    expect(network.requests.filter((r) => r.url.includes("example.com"))).toEqual([]);
  });

  test("Images to PDF adds every page of a TIFF, and HEIC photos", async ({ page }) => {
    await page.goto("/tools/images-to-pdf");
    const input = page.getByTestId("image-input");
    await hydrated(input);
    await input.setInputFiles([file("scan.tiff", "image/tiff", TIFF_TWO_PAGES), file("photo.heic", "image/heic", HEIC_GRADIENT)]);
    await expect(page.getByText("TIFF · page 2 of 2", { exact: false })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/^HEIC · 96 × 64 px/)).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Create PDF" }).click();
    await expect(page.getByTestId("pdf-result")).toHaveAttribute("data-page-count", "3");
  });

  test("Compress image takes a HEIC photo", async ({ page }) => {
    await page.goto("/tools/compress-image");
    const input = page.getByTestId("image-input");
    await hydrated(input);
    await input.setInputFiles(file("IMG_0002.heic", "image/heic", HEIC_GRADIENT));
    await expect(page.getByText(/^HEIC · 96 × 64 px/)).toBeVisible({ timeout: 30_000 });
    // The original is a HEIC, which forms do not take, so it is never offered as it is.
    await expect(page.getByText(/already under/i)).toHaveCount(0);
  });

  test("Remove hidden details refuses a HEIC and says why", async ({ page }) => {
    await page.goto("/tools/remove-metadata");
    const input = page.getByTestId("details-input");
    await hydrated(input);
    await input.setInputFiles(file("IMG_0003.heic", "image/heic", HEIC_GRADIENT));
    await expect(appAlert(page)).toContainText('"IMG_0003.heic" is a HEIC file, which this tool does not accept.');
    await expect(appAlert(page)).toContainText("Convert image makes that new copy, and it has no hidden details.");
  });
});

test.describe("conversion pages", () => {
  test("a conversion page chooses its target, and links to the others", async ({ page }) => {
    await page.goto("/tools/convert-image/bmp-to-png");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Convert BMP to PNG");
    expect(await page.title()).toContain("BMP to PNG Converter");
    expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toMatch(/\/tools\/convert-image\/bmp-to-png$/);
    const others = page.getByRole("navigation", { name: "Other conversions" });
    await expect(others.getByRole("link", { name: "BMP → PNG" })).toHaveAttribute("aria-current", "page");
    await expect(others.getByRole("link")).toHaveCount(CONVERT_LANDING_PAGES.length);

    // A BMP would become a JPEG on the plain Convert image page; here it becomes a PNG.
    const input = page.getByTestId("image-input");
    await hydrated(input);
    await input.setInputFiles(file("scan.bmp", "image/bmp", BMP_GRADIENT));
    await page.getByRole("button", { name: "Convert to PNG" }).click();
    const { download } = await downloadFrom(page, () => page.getByTestId("image-result").getByRole("button", { name: /Download/ }).click());
    expect(download.suggestedFilename()).toBe("scan.png");

    await others.getByRole("link", { name: "HEIC → JPG" }).click();
    await expect(page).toHaveURL(/\/tools\/convert-image\/heic-to-jpg$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Convert HEIC to JPG");
  });

  test("every conversion page is served in English and Hindi, and listed in the sitemap", async ({ request }) => {
    const sitemap = sitemapPaths(await (await request.get("/sitemap.xml")).text());
    for (const landing of CONVERT_LANDING_PAGES) {
      expect((await request.get(landing.path)).status(), landing.path).toBe(200);
      expect(sitemap, landing.path).toContain(landing.path);
    }
    const hindi = await request.get("/hi/tools/convert-image/heic-to-jpg");
    expect(hindi.status()).toBe(200);
    expect(await hindi.text()).toContain("HEIC को JPG में बदलें");
    expect((await request.get("/tools/convert-image/pdf-to-jpg")).status()).toBe(404);
    expect((await request.get("/tools/convert-image/heic-to-heic")).status()).toBe(404);
  });

  test("the Tools page has a section per group, with the conversions under Convert", async ({ page }) => {
    await page.goto("/tools");
    const jump = page.getByRole("navigation", { name: "Tool groups" });
    await jump.getByRole("link", { name: /Convert/ }).click();
    await expect(page).toHaveURL(/\/tools#convert$/);
    const section = page.locator("section#convert");
    await expect(section).toBeInViewport();
    await expect(section.getByRole("navigation", { name: "Other conversions" }).getByRole("link")).toHaveCount(CONVERT_LANDING_PAGES.length);
    for (const group of TOOL_GROUPS) await expect(page.locator(`section#${group}`)).toHaveCount(1);
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Sign & secure" })).toHaveAttribute("href", "/tools#sign-secure");
  });
});
