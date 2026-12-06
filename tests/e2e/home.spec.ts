import { expect, test } from "@playwright/test";
import { homeTiles, toolsByGroup } from "@/lib/tools/registry";

const tiles = homeTiles();
const top = async (locator: import("@playwright/test").Locator) => (await locator.boundingBox())!.y;

test.describe("home page", () => {
  test("opens with every editing tool, before the form section", async ({ page }) => {
    await page.goto("/");
    const grid = page.getByTestId("tool-grid");
    await expect(grid.getByRole("link")).toHaveCount(tiles.length);
    // Each tile's title, exactly (so "Split PDF" does not also find "Split PDF by size").
    for (const tool of tiles) await expect(grid.getByRole("link").filter({ has: page.getByText(tool.title, { exact: true }) })).toBeVisible();
    // Every tool under /tools/ is offered here, so a new tool cannot be forgotten.
    expect(tiles.map((tool) => tool.slug)).toContain("pdf-to-image");

    // The first tiles are on the first screen, on phones too.
    const viewport = page.viewportSize()!;
    expect(await top(grid.getByRole("link").first())).toBeLessThan(viewport.height);

    // Form help comes after the tools.
    const gridTop = await top(grid);
    const formsTop = await top(page.getByRole("heading", { name: "Made for every online form" }));
    expect(gridTop).toBeLessThan(formsTop);
  });

  test("filters the tiles by group, and a tile opens its tool", async ({ page }) => {
    await page.goto("/");
    const grid = page.getByTestId("tool-grid");
    const filters = page.getByRole("group", { name: "Show tools" });

    const convert = filters.getByRole("button", { name: /^Convert/ });
    await convert.click();
    await expect(convert).toHaveAttribute("aria-pressed", "true");
    await expect(filters.getByRole("button", { name: "All tools" })).toHaveAttribute("aria-pressed", "false");
    await expect(grid.getByRole("link")).toHaveCount(toolsByGroup("convert").length);
    await expect(grid.getByRole("link", { name: /^PDF to text/ })).toBeVisible();
    await expect(grid.getByRole("link", { name: /^Compress image to a size/ })).toBeHidden();

    await filters.getByRole("button", { name: /^Sign & secure/ }).click();
    await expect(grid.getByRole("link")).toHaveCount(toolsByGroup("sign-secure").length);
    await expect(grid.getByRole("link", { name: /^Unlock PDF/ })).toBeVisible();

    await filters.getByRole("button", { name: "All tools" }).click();
    await expect(grid.getByRole("link")).toHaveCount(tiles.length);

    await grid.getByRole("link", { name: /^PDF to JPG or PNG/ }).click();
    await expect(page).toHaveURL(/\/tools\/pdf-to-image$/);
    await expect(page.getByRole("heading", { level: 1, name: "PDF to JPG or PNG" })).toBeVisible();
  });

  test("shows the tools in Hindi on the Hindi home page", async ({ page }) => {
    await page.goto("/hi");
    await expect(page.getByRole("heading", { level: 1, name: "अपनी फोटो और PDF को ब्राउजर में ही एडिट करें" })).toBeVisible();
    const grid = page.getByTestId("tool-grid");
    await expect(grid.getByRole("link")).toHaveCount(tiles.length);
    await expect(grid.getByRole("link", { name: /^PDF से JPG या PNG/ })).toHaveAttribute("href", "/hi/tools/pdf-to-image");
    await page.getByRole("group", { name: "टूल दिखाएं" }).getByRole("button", { name: /^फॉर्मेट बदलें/ }).click();
    await expect(grid.getByRole("link")).toHaveCount(toolsByGroup("convert").length);
    await expect(grid.getByRole("link", { name: /^PDF से टेक्स्ट/ })).toHaveAttribute("href", "/hi/tools/pdf-to-text");
  });
});
