import { expect, test } from "@playwright/test";
import { makePdf } from "../helpers/pdf";
import { gradientPng } from "../helpers/png";
import { appAlert, hydrated, pdfFile, pngFile, recordRequests } from "./helpers";

test.describe("start from a file on the home page", () => {
  test("suggests tools for a photo and opens one with the photo already in it", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/");
    const input = page.getByTestId("quick-start-input");
    await hydrated(input);
    await input.setInputFiles(pngFile("form-photo.png", gradientPng(300, 200)));

    const suggestions = page.getByTestId("quick-start-suggestions");
    await expect(suggestions.getByRole("heading", { name: "What do you want to do with it?" })).toBeVisible();
    await expect(suggestions).toContainText("form-photo.png · PNG");
    await expect(suggestions.getByRole("link", { name: "Change photo background" })).toBeVisible();
    await expect(suggestions.getByRole("link", { name: "Merge PDFs" })).toHaveCount(0);

    await suggestions.getByRole("link", { name: "Compress image to a size" }).click();
    await expect(page).toHaveURL(/\/tools\/compress-image$/);
    await expect(page.getByText("form-photo.png")).toBeVisible();
    await expect(page.getByText("PNG · 300 × 200 px")).toBeVisible();
    network.assertNoUploads(baseURL!);
  });

  test("sends several PDFs to merge, in Hindi too", async ({ page }) => {
    await page.goto("/hi");
    const input = page.getByTestId("quick-start-input");
    await hydrated(input);
    await input.setInputFiles([pdfFile("first.pdf", await makePdf([1, 2])), pdfFile("second.pdf", await makePdf([3]))]);
    const suggestions = page.getByTestId("quick-start-suggestions");
    await expect(suggestions.getByRole("heading", { name: "इनके साथ क्या करना है?" })).toBeVisible();
    await expect(suggestions.getByRole("link")).toHaveCount(1);
    await suggestions.getByRole("link").click();
    await expect(page).toHaveURL(/\/hi\/tools\/merge-pdf$/);
    await expect(page.getByText("first.pdf")).toBeVisible();
    await expect(page.getByText("second.pdf")).toBeVisible();
  });

  test("explains files it cannot open, and photos mixed with PDFs", async ({ page }) => {
    await page.goto("/");
    const input = page.getByTestId("quick-start-input");
    await hydrated(input);
    await input.setInputFiles({ name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("just some text") });
    await expect(appAlert(page)).toContainText("“notes.jpg” is not a photo or PDF that these tools can open.");
    await expect(page.getByTestId("quick-start-suggestions")).toHaveCount(0);

    await input.setInputFiles([pngFile("a.png", gradientPng(20, 20)), pdfFile("b.pdf", await makePdf([1]))]);
    await expect(appAlert(page)).toContainText("Choose photos or PDFs, not both at once.");
  });

  test("takes a pasted screenshot", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "synthetic clipboard events with files are Chromium-only");
    await page.goto("/");
    await hydrated(page.getByTestId("quick-start-input"));
    await page.evaluate((bytes) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], "image.png", { type: "image/png" }));
      document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, [...gradientPng(40, 30)]);
    await expect(page.getByTestId("quick-start-suggestions")).toContainText("image.png · PNG");
  });
});

test.describe("tool search", () => {
  test("Ctrl+K finds a tool from any page and opens it", async ({ page }) => {
    await page.goto("/privacy");
    await hydrated(page.getByTestId("search-launcher"));
    await page.keyboard.press("Control+k");
    const search = page.getByRole("combobox", { name: "Search tools" });
    await expect(search).toBeFocused();
    await search.fill("merge");
    await expect(page.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/tools\/merge-pdf$/);
    await expect(search).toBeHidden();
  });

  test("the header button opens it, with arrow keys and Hindi names", async ({ page }) => {
    await page.goto("/hi/tools/split-pdf");
    const launcher = page.getByTestId("search-launcher");
    await hydrated(launcher);
    await launcher.click();
    const search = page.getByRole("combobox", { name: "टूल खोजें" });
    await expect(search).toBeFocused();
    // With nothing typed, every tool is listed.
    await expect(page.getByRole("option")).not.toHaveCount(0);
    await search.fill("pdf jpg");
    const first = page.getByRole("option").first();
    await expect(first).toContainText("PDF से JPG या PNG");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowUp");
    await expect(first).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/hi\/tools\/pdf-to-image$/);
  });
});

test.describe("your tools", () => {
  test("keeps starred and recent tool names in this browser only, and can clear them", async ({ page }) => {
    await page.goto("/tools/split-pdf");
    const star = page.getByRole("button", { name: "Add to your tools" });
    await hydrated(star);
    await star.click();
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("Saved only in this browser")).toBeVisible();

    await page.goto("/tools/compress-pdf");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("docprep.my-tools"))).toContain("compress-pdf");

    await page.goto("/");
    const mine = page.getByTestId("my-tools");
    await expect(mine.getByRole("link")).toHaveText([/^Split PDF/, /^Compress PDF/]);
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({
      "docprep.my-tools": JSON.stringify({ starred: ["split-pdf"], recent: ["compress-pdf", "split-pdf"] }),
    });

    // The search lists them first.
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("group", { name: "Your tools" }).getByRole("option")).toHaveCount(2);
    await page.keyboard.press("Escape");

    await page.goto("/privacy");
    const clear = page.getByRole("button", { name: "Clear saved tools" });
    await hydrated(clear);
    await clear.click();
    await expect(page.getByText("Cleared. Nothing is saved now.")).toBeVisible();
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    await page.goto("/");
    await expect(page.getByTestId("my-tools")).toHaveCount(0);
  });
});
