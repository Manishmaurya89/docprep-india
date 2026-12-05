import AxeBuilder from "@axe-core/playwright";
import { type Locator, type Page, expect, test } from "@playwright/test";
import { hydrated } from "./helpers";

const LIGHT_CANVAS = "rgb(246, 243, 236)";
const DARK_CANVAS = "rgb(22, 20, 15)";

const canvas = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const themeAttribute = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("data-theme"));
const storage = (page: Page) => page.evaluate(() => ({ ...localStorage }));
const footerSwitch = (page: Page) => page.getByRole("contentinfo").getByTestId("theme-switch");

/** Clicks the option's label, as a person does: the radio itself is visually hidden inside it. */
async function choose(group: Locator, name: string) {
  const radio = group.getByRole("radio", { name });
  await group.locator("label").filter({ has: group.page().getByRole("radio", { name }) }).click();
  await expect(radio).toBeChecked();
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

/** The theme in force when <body> first appears: what the first paint uses, before any app script runs. */
async function recordFirstPaintTheme(page: Page) {
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.body) return;
      (window as unknown as { firstTheme: string | null }).firstTheme = document.documentElement.getAttribute("data-theme");
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
}

test.describe("light and dark", () => {
  test("follows the device until a choice is made, then keeps that choice without a flash", async ({ page, isMobile }) => {
    test.skip(isMobile, "the header switch is for wide screens; the menu test covers phones");
    await page.emulateMedia({ colorScheme: "dark" });
    await recordFirstPaintTheme(page);
    await page.goto("/");
    const header = page.getByTestId("theme-switch-compact");
    await hydrated(header.getByRole("radio", { name: "Dark" }));
    await expect(header.getByRole("radio", { name: "Auto" })).toBeChecked();
    expect(await canvas(page)).toBe(DARK_CANVAS);
    expect(await themeAttribute(page)).toBeNull();
    expect(await storage(page)).toEqual({});

    // The device is dark; the person asks for light.
    await choose(header, "Light");
    expect(await canvas(page)).toBe(LIGHT_CANVAS);
    expect(await storage(page)).toEqual({ "docprep.theme": "light" });
    await expect(footerSwitch(page).getByRole("radio", { name: "Light" })).toBeChecked();

    // Now dark on a light device, kept across pages from the first paint.
    await page.emulateMedia({ colorScheme: "light" });
    await choose(header, "Dark");
    expect(await canvas(page)).toBe(DARK_CANVAS);
    expect(await storage(page)).toEqual({ "docprep.theme": "dark" });
    await page.goto("/tools/compress-pdf");
    expect(await page.evaluate(() => (window as unknown as { firstTheme: string | null }).firstTheme)).toBe("dark");
    await hydrated(page.getByTestId("theme-switch-compact").getByRole("radio", { name: "Dark" }));
    await expect(page.getByTestId("theme-switch-compact").getByRole("radio", { name: "Dark" })).toBeChecked();
    expect(await themeAttribute(page)).toBe("dark");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");

    // Auto forgets the choice and follows the device again.
    await choose(page.getByTestId("theme-switch-compact"), "Auto");
    // (The tool page itself is remembered under "Your tools", a separate key.)
    expect(Object.keys(await storage(page))).toEqual(["docprep.my-tools"]);
    expect(await themeAttribute(page)).toBeNull();
    expect(await canvas(page)).toBe(LIGHT_CANVAS);
  });

  test("a saved word other than light or dark is ignored", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("docprep.theme", '"><img src=x onerror=alert(1)>'));
    await page.goto("/");
    await hydrated(footerSwitch(page).getByRole("radio", { name: "Auto" }));
    expect(await themeAttribute(page)).toBeNull();
    await expect(footerSwitch(page).getByRole("radio", { name: "Auto" })).toBeChecked();
  });

  test("the privacy page lists the saved choice and forgets it", async ({ page }) => {
    await page.goto("/privacy");
    const stored = page.getByTestId("stored-theme");
    await expect(stored).toContainText("docprep.theme");
    const forget = stored.getByRole("button", { name: "Forget theme choice" });
    await hydrated(forget);
    await expect(forget).toBeDisabled();
    await expect(stored).toContainText("No theme choice is saved");

    await choose(footerSwitch(page), "Dark");
    await expect(forget).toBeEnabled();
    await forget.click();
    await expect(stored).toContainText("Forgotten. The site now follows your device.");
    expect(await storage(page)).toEqual({});
    expect(await themeAttribute(page)).toBeNull();
    await expect(footerSwitch(page).getByRole("radio", { name: "Auto" })).toBeChecked();
  });

  test("the phone menu has the switch", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phones only");
    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Open menu" });
    await hydrated(toggle);
    await toggle.click();
    const inMenu = page.getByRole("navigation", { name: "Main" }).getByTestId("theme-switch");
    await choose(inMenu, "Dark");
    expect(await canvas(page)).toBe(DARK_CANVAS);
    expect(await storage(page)).toEqual({ "docprep.theme": "dark" });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  for (const path of ["/", "/tools", "/tools/protect-pdf", "/tools/photo-signature", "/privacy", "/hi/tools/compress-image"]) {
    test(`dark ${path} passes the accessibility checks`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto(path);
      expect(await canvas(page)).toBe(DARK_CANVAS);
      expect(await axe(page)).toEqual([]);
    });
  }

  test("a chosen dark theme on a light device passes the accessibility checks", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("docprep.theme", "dark"));
    await page.goto("/tools/sign-pdf");
    expect(await canvas(page)).toBe(DARK_CANVAS);
    expect(await axe(page)).toEqual([]);
  });
});
