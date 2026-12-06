import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { TOOL_GROUPS, homeTiles, toolsByGroup } from "@/lib/tools/registry";
import { hydrated } from "./helpers";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

test.describe("the Tools menu (wide screens)", () => {
  test.beforeEach(({ isMobile }) => test.skip(isMobile, "the phone menu is tested below"));

  test("lists every tool by group, and closes with Escape, a click outside or a link", async ({ page }) => {
    await page.goto("/");
    const button = page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Tools" });
    await hydrated(button);
    const panel = page.getByTestId("tools-menu");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(panel).toBeHidden();

    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    const groups = panel.getByRole("navigation", { name: "All tools by group" });
    await expect(groups.getByRole("link")).toHaveCount(homeTiles().length);
    await expect(groups.getByRole("region")).toHaveCount(TOOL_GROUPS.length);
    await expect(groups.getByRole("region", { name: "Convert" }).getByRole("link")).toHaveCount(toolsByGroup("convert").length);
    await expect(groups.getByRole("region", { name: "Sign & secure" }).getByRole("link")).toHaveCount(toolsByGroup("sign-secure").length);
    await expect(panel.getByRole("link", { name: `See all ${homeTiles().length} tools` })).toHaveAttribute("href", "/tools");

    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(button).toBeFocused();

    // A click on the page outside the menu (here the header's blank margin; the open panel covers the page below).
    await button.click();
    await expect(panel).toBeVisible();
    await page.mouse.click(8, 28);
    await expect(panel).toBeHidden();

    await button.click();
    await groups.getByRole("link", { name: "PDF to text" }).click();
    await expect(page).toHaveURL(/\/tools\/pdf-to-text$/);
    await expect(panel).toBeHidden();
    await expect(button).toHaveAttribute("aria-expanded", "false");

    // On the tool's page the menu marks it, and the button shows the Tools section is open.
    await button.click();
    await expect(groups.getByRole("link", { name: "PDF to text" })).toHaveAttribute("aria-current", "page");
  });

  test("Quick convert opens the page that makes the change", async ({ page }) => {
    await page.goto("/");
    const button = page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Tools" });
    await hydrated(button);
    await button.click();
    const picker = page.getByTestId("tools-menu").getByTestId("converter-picker");
    const from = picker.getByLabel("From", { exact: true });
    const to = picker.getByLabel("To", { exact: true });

    // A PDF becomes pictures or text; pictures become other pictures, a PDF or text (read with OCR).
    await from.selectOption("pdf");
    await expect(to.locator("option")).toHaveText(["JPG", "PNG", "Text"]);
    await from.selectOption("png");
    await expect(to.locator("option")).toHaveText(["JPG", "WebP", "PDF", "Text"]);

    await from.selectOption("heic");
    await to.selectOption("jpg");
    await picker.getByRole("button", { name: "Convert HEIC to JPG" }).click();
    await expect(page).toHaveURL(/\/tools\/convert-image\/heic-to-jpg$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Convert HEIC to JPG");
    await expect(page.getByTestId("tools-menu")).toBeHidden();

    // No page of its own: Convert image with the target chosen.
    await button.click();
    await from.selectOption("gif");
    await to.selectOption("webp");
    await picker.getByRole("button", { name: "Convert GIF to WebP" }).click();
    await expect(page).toHaveURL(/\/tools\/convert-image\?to=webp$/);

    await button.click();
    await page.getByTestId("tools-menu").getByRole("link", { name: "JPG → PDF" }).click();
    await expect(page).toHaveURL(/\/tools\/images-to-pdf$/);
  });

  test("shows the tools opened recently in this browser", async ({ page }) => {
    await page.goto("/");
    const button = page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Tools" });
    await hydrated(button);
    await button.click();
    await expect(page.getByTestId("menu-recent")).toHaveCount(0);

    await page.goto("/tools/compress-pdf");
    await page.goto("/tools/watermark");
    await hydrated(button);
    await button.click();
    const recent = page.getByTestId("menu-recent");
    await expect(recent.getByRole("link")).toHaveText([/Watermark/, /Compress PDF/]);
    await recent.getByRole("link", { name: /Compress PDF/ }).click();
    await expect(page).toHaveURL(/\/tools\/compress-pdf$/);
  });

  test("works in Hindi", async ({ page }) => {
    await page.goto("/hi");
    const button = page.getByRole("navigation", { name: "मुख्य" }).getByRole("button", { name: "टूल" });
    await hydrated(button);
    await button.click();
    const panel = page.getByTestId("tools-menu");
    const groups = panel.getByRole("navigation", { name: "समूह के हिसाब से सभी टूल" });
    await expect(groups.getByRole("region", { name: "फॉर्मेट बदलें" })).toBeVisible();
    await expect(groups.getByRole("link", { name: "PDF से टेक्स्ट" })).toHaveAttribute("href", "/hi/tools/pdf-to-text");
    const picker = panel.getByTestId("converter-picker");
    await picker.getByLabel("किससे", { exact: true }).selectOption("pdf");
    await picker.getByLabel("किसमें", { exact: true }).selectOption("text");
    await picker.getByRole("button", { name: "PDF को टेक्स्ट में बदलें" }).click();
    await expect(page).toHaveURL(/\/hi\/tools\/pdf-to-text$/);
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`open menu has no WCAG A/AA violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/tools/compress-pdf");
      const button = page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Tools" });
      await hydrated(button);
      await button.click();
      await expect(page.getByTestId("menu-recent")).toBeVisible();
      const results = await new AxeBuilder({ page }).include('[data-testid="tools-menu"]').withTags(AXE_TAGS).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  }
});

test.describe("the phone menu", () => {
  test.beforeEach(({ isMobile }) => test.skip(!isMobile, "phones only"));

  test("folds tools by group and has the quick converter", async ({ page }) => {
    await page.goto("/");
    await hydrated(page.getByRole("button", { name: "Open menu" }));
    await page.getByRole("button", { name: "Open menu" }).click();
    const menu = page.getByTestId("tools-menu-mobile");
    await expect(menu.locator("details")).toHaveCount(TOOL_GROUPS.length);
    const pdfToText = menu.getByRole("link", { name: "PDF to text" });
    await expect(pdfToText).toBeHidden();
    await menu.locator("summary", { hasText: "Convert" }).click();
    await expect(pdfToText).toBeVisible();
    await pdfToText.click();
    await expect(page).toHaveURL(/\/tools\/pdf-to-text$/);
    await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();

    await page.getByRole("button", { name: "Open menu" }).click();
    const picker = menu.getByTestId("converter-picker");
    await picker.getByLabel("From", { exact: true }).selectOption("webp");
    await picker.getByLabel("To", { exact: true }).selectOption("png");
    await picker.getByRole("button", { name: "Convert WebP to PNG" }).click();
    await expect(page).toHaveURL(/\/tools\/convert-image\/webp-to-png$/);
    await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
  });

  test("open phone menu has no WCAG A/AA violations, and the page does not scroll sideways", async ({ page }) => {
    await page.goto("/");
    await hydrated(page.getByRole("button", { name: "Open menu" }));
    await page.getByRole("button", { name: "Open menu" }).click();
    const menu = page.getByTestId("tools-menu-mobile");
    for (const details of await menu.locator("summary").all()) await details.click();
    const results = await new AxeBuilder({ page }).include('[data-testid="tools-menu-mobile"]').withTags(AXE_TAGS).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
