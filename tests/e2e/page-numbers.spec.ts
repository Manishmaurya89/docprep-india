import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { makePdf, pageTags } from "../helpers/pdf";
import { downloadFrom, hydrated, pdfFile, recordRequests } from "./helpers";

/** The page number written on each page (the last text drawn), or null. */
async function numbersOn(bytes: Uint8Array): Promise<(string | null)[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => {
    const contents = page.node.Contents();
    if (!(contents instanceof PDFArray)) return null;
    const last = doc.context.lookup(contents.get(contents.size() - 1)) as PDFRawStream;
    const ops = new TextDecoder().decode(decodePDFRawStream(last).decode());
    const hex = [...ops.matchAll(/<([0-9A-Fa-f]+)> Tj/g)].at(-1)?.[1];
    return hex ? hex.match(/../g)!.map((byte) => String.fromCharCode(parseInt(byte, 16))).join("") : null;
  });
}

test.describe("add page numbers", () => {
  test("numbers every page, or all but the cover from any number", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/pdf-page-numbers");
    const input = page.getByTestId("pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("report.pdf", await makePdf([1, 2, 3])));
    const summary = page.getByTestId("numbered-pages");
    await expect(summary).toHaveText("3 pages will be numbered, “Page 1 of 3” to “Page 3 of 3”.");

    await page.getByRole("button", { name: "Add page numbers" }).click();
    const result = page.getByTestId("pdf-result");
    await expect(result).toHaveAttribute("data-page-count", "3", { timeout: 30_000 });
    const first = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    expect(first.download.suggestedFilename()).toBe("report-numbered.pdf");
    expect(await pageTags(first.bytes)).toEqual([1, 2, 3]);
    const firstNumbers = await numbersOn(first.bytes);
    expect(firstNumbers).toEqual(["Page 1 of 3", "Page 2 of 3", "Page 3 of 3"]);

    await page.getByLabel("Looks like").selectOption("n-of-total");
    await page.getByLabel("First number").fill("10");
    await page.getByLabel("Leave the first page without a number").check();
    await expect(summary).toHaveText("2 pages will be numbered, “10 / 11” to “11 / 11”.");
    await page.getByRole("button", { name: "Add page numbers" }).click();
    await expect(result).toBeVisible({ timeout: 30_000 });
    const second = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    const secondNumbers = await numbersOn(second.bytes);
    expect(secondNumbers.slice(1)).toEqual(["10 / 11", "11 / 11"]);
    expect(secondNumbers[0]).not.toMatch(/\d+ \/ \d+/);
    network.assertNoUploads(baseURL!);
  });

  test("refuses a first number that is not a whole number, and is accessible", async ({ page }) => {
    await page.goto("/tools/pdf-page-numbers");
    const input = page.getByTestId("pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("one.pdf", await makePdf([1])));
    await page.getByLabel("First number").fill("1.5");
    await expect(page.getByText("Type a whole number from 0 to 99999.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add page numbers" })).toBeDisabled();
    await page.getByLabel("First number").fill("3");
    await expect(page.getByRole("button", { name: "Add page numbers" })).toBeEnabled();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
});
