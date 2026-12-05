import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { PYPDF_RESTRICTIONS_ONLY_PDF } from "../fixtures/locked-pdfs";
import { makePdf, pageTags } from "../helpers/pdf";
import { downloadFrom, hydrated, pdfFile, recordRequests } from "./helpers";

const PASSWORD = "Sunrise#2026";

test.describe("PDF passwords", () => {
  test("adds a password that PDF.js needs to open the file, then takes it off again", async ({ page, baseURL }) => {
    const network = recordRequests(page);
    await page.goto("/tools/protect-pdf");
    const input = page.getByTestId("pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("salary-slip.pdf", await makePdf([1, 2, 3])));

    const add = page.getByRole("button", { name: "Add password" });
    const password = page.getByLabel("Password to open the PDF");
    await expect(password).toHaveAttribute("type", "password");
    await expect(password).toHaveAttribute("autocomplete", "off");
    await password.fill("abc");
    await expect(page.getByText("Short passwords are easy to guess.", { exact: false })).toBeVisible();
    await password.fill(PASSWORD);
    await page.getByLabel("Type the password again").fill("Sunrise#2025");
    await expect(page.getByText("The two passwords are different.")).toBeVisible();
    await expect(add).toBeDisabled();
    await page.getByLabel("Type the password again").fill(PASSWORD);
    await page.getByRole("button", { name: /^Show Password to open the PDF$/ }).click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByLabel("Copy its text and pictures").uncheck();
    await add.click();

    const result = page.getByTestId("pdf-result");
    await expect(result).toHaveAttribute("data-page-count", "3", { timeout: 30_000 });
    await expect(result).toContainText("Checked: the new copy opens only with your password.");
    await expect(result).toContainText("Some actions blocked");
    const locked = await downloadFrom(page, () => result.getByRole("button", { name: "Download PDF" }).click());
    expect(locked.download.suggestedFilename()).toBe("salary-slip-protected.pdf");
    await expect(PDFDocument.load(locked.bytes)).rejects.toThrow(/encrypted/);

    // PDF.js, a separate implementation, asks for the password and opens the pages with it.
    await page.goto("/tools/pdf-to-image");
    await page.getByTestId("pdf-input").setInputFiles(pdfFile("salary-slip-protected.pdf", locked.bytes));
    const lock = page.getByTestId("pdf-password");
    await lock.getByLabel("PDF password").fill("sunrise#2026");
    await lock.getByRole("button", { name: "Open PDF" }).click();
    await expect(lock.getByText("That password is not correct.", { exact: false })).toBeVisible();
    await lock.getByLabel("PDF password").fill(PASSWORD);
    await lock.getByRole("button", { name: "Open PDF" }).click();
    await expect(page.getByText(/PDF · 3 pages · .* · opened with its password/)).toBeVisible();

    // Unlocking needs the password, and gives back the same pages.
    await page.goto("/tools/unlock-pdf");
    const lockedInput = page.getByTestId("locked-pdf-input");
    await hydrated(lockedInput);
    await lockedInput.setInputFiles(pdfFile("salary-slip-protected.pdf", locked.bytes));
    const card = page.getByTestId("pdf-lock");
    await expect(card).toHaveAttribute("data-lock", "password");
    await card.getByLabel("Password", { exact: true }).fill("wrong");
    await card.getByRole("button", { name: "Unlock PDF" }).click();
    await expect(card.getByText("That password does not open", { exact: false })).toBeVisible();
    await card.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await card.getByLabel("Password", { exact: true }).press("Enter");
    const unlocked = page.getByTestId("pdf-result");
    await expect(unlocked).toContainText("Checked: the new copy opens without a password", { timeout: 30_000 });
    const plain = await downloadFrom(page, () => unlocked.getByRole("button", { name: "Download PDF" }).click());
    expect(plain.download.suggestedFilename()).toBe("salary-slip-protected-unlocked.pdf");
    expect(await pageTags(plain.bytes)).toEqual([1, 2, 3]);
    expect(network.requests.filter((request) => request.url.includes("Sunrise"))).toEqual([]);
    network.assertNoUploads(baseURL!);
  });

  test("removes restrictions without a password, says when there is nothing to remove, and is accessible", async ({ page }) => {
    await page.goto("/tools/unlock-pdf");
    const input = page.getByTestId("locked-pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("statement.pdf", PYPDF_RESTRICTIONS_ONLY_PDF));
    const card = page.getByTestId("pdf-lock");
    await expect(card).toHaveAttribute("data-lock", "restrictions");
    await expect(card.getByLabel("Password", { exact: true })).toHaveCount(0);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    await card.getByRole("button", { name: "Remove restrictions" }).click();
    const result = page.getByTestId("pdf-result");
    await expect(result).toHaveAttribute("data-page-count", "2", { timeout: 30_000 });

    await page.getByRole("button", { name: "Remove" }).first().click();
    await input.setInputFiles(pdfFile("plain.pdf", await makePdf([1])));
    await expect(page.getByText("This PDF has no password or restrictions, so there is nothing to remove.", { exact: false })).toBeVisible();
    await expect(page.getByTestId("pdf-lock")).toHaveCount(0);
  });

  test("other PDF tools point a locked file to Unlock PDF", async ({ page }) => {
    await page.goto("/tools/protect-pdf");
    const input = page.getByTestId("pdf-input");
    await hydrated(input);
    await input.setInputFiles(pdfFile("statement.pdf", PYPDF_RESTRICTIONS_ONLY_PDF));
    await expect(page.getByText("Unlock PDF on this site", { exact: false })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
});
