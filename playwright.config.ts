import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://127.0.0.1:${PORT}`;

/**
 * Matches only the named spec files. Playwright tests `testMatch` against the absolute path, so a bare
 * word like /home/ would also match a folder such as /home/runner/ on CI and pull in every file.
 */
const specs = (...names: string[]) => new RegExp(`[\\\\/](${names.join("|")})\\.spec\\.ts$`);

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    acceptDownloads: true,
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"] },
      testMatch: specs("responsive", "accessibility", "hindi", "home", "quick-start", "theme", "menu"),
    },
    // Opt-in: Playwright's Firefox could not launch in the environment where this suite was written
    // ("Could not find profile folder"), so it is not part of the default run. Enable with E2E_FIREFOX=1.
    ...(process.env.E2E_FIREFOX
      ? [{ name: "desktop-firefox", use: { ...devices["Desktop Firefox"] }, testMatch: specs("image-tools", "pdf-tools", "photo-signature", "errors", "resilience") }]
      : []),
    {
      // Safari engine (iPhone emulation): core journeys only. Run with --project=mobile-webkit.
      name: "mobile-webkit",
      use: { ...devices["iPhone 14"] },
      testMatch: specs(
        "image-tools",
        "pdf-tools",
        "pdf-to-image",
        "photo-background",
        "photo-signature",
        "errors",
        "real-content",
        "arrange-pages",
        "hindi",
        "home",
        "quick-start",
        "id-card",
        "sign-pdf",
        "watermark",
        "clean-signature",
        "page-numbers",
        "remove-details",
        "batch-compress",
        "pdf-password",
        "theme",
        "converters",
        "pdf-text",
        "menu",
        "new-image-tools",
        "new-pdf-tools",
        "scan",
        "ocr",
      ),
    },
  ],
  webServer: {
    // Tests run against the production build so CSP and headers match deployment.
    command: `npm run start -- --hostname 127.0.0.1 --port ${PORT}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
