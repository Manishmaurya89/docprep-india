# DocPrep — privacy-first document preparation

Free tools for preparing photos, signatures, scans and PDFs for Indian online
applications (SSC, UPSC, IBPS, SBI, RRB and others), plus everyday image and
PDF utilities. **Every tool processes files in the browser; no file is
uploaded.**

> "DocPrep" is a placeholder brand. Set `NEXT_PUBLIC_SITE_NAME` to change it.

## What it does

| Area | Tools |
| --- | --- |
| Image tools | Resize (pixels or %, aspect lock, no upscaling by default) · Compress to a target size (iterative, measured) · Compress many photos (up to 50 at once, each under the same size, kept as they are when already small enough, one ZIP) · Crop & rotate (freeform or fixed ratio, keyboard and touch) · Convert JPEG/PNG/WebP (re-encoding, transparency warning) · Photo & signature maker (exact size, KB range, validation report) · Clean signature photo (paper, shadows and ruled lines removed; dark ink on white JPG or a transparent PNG) · Change photo background (white, blue, red or any colour; live from the camera with the new background shown before the photo is taken, or from a photo; passport-size framing around the face; all on the device with MediaPipe) |
| PDF tools | Merge · Split by ranges / every N pages · Extract pages · Reorder, rotate, delete with previews · Compress (structural, image recompression, or rasterise) · Sign PDF (draw, type or photograph a signature; the paper is removed from photos; place it on any or every page by dragging or with the keyboard) · Add page numbers (top or bottom, left, centre or right, "Page 1 of 10" or just "1", any start, skip a cover) · Images to PDF · ID card front & back on one A4 page (Aadhaar, PAN, voter ID; real card size or large, PDF or JPG, optional black and white) · PDF to JPG/PNG (also password-protected PDFs such as e-Aadhaar) · Unlock PDF (take off a password you know, or printing and copying limits) · Add password to PDF (AES-256, optionally blocking printing, copying or changes) |
| ID copies | Watermark ID copies: stamp "Only for KYC at …" and the date across a photo or every page of a PDF, tiled or once in the middle, in grey, red or blue; photos get it in their pixels, PDFs on top of each page or burned in so a PDF editor cannot remove it |
| Privacy | Remove hidden details: shows, then removes, the location, camera, dates and author that photos (EXIF, XMP, IPTC, PNG text) and PDFs (document info, XMP) carry; photos are not re-encoded |
| Finding tools | Home page drop zone: drop, choose or paste photos or PDFs and get the tools that work on them, with the files already loaded · Tool search on every page (Ctrl+K, ⌘K or "/") · "Your tools": starred and recently opened tools, kept only in this browser (tool names only; clearable on the privacy page) |
| Look | Light, dark or Auto (follows the device, the default). A Light or Dark choice is kept in this browser as one word, applied before the page is drawn, and can be cleared on the privacy page |

## Quick start

Requirements: Node.js 22.13 or newer (developed on Node 24), npm.

```bash
npm install
```

`npm install` also copies the PDF.js worker, fonts and decoders into
`public/vendor/pdfjs/` (see `scripts/copy-pdf-worker.mjs`) so they are served
from this site's own origin.

```bash
npm run dev
```

Open http://localhost:3000.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server (Turbopack). |
| `npm run build` | Production build. |
| `npm start` | Serve the production build. |
| `npm run lint` | ESLint (Next.js core-web-vitals + TypeScript rules). |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm test` | Vitest unit tests (Node). |
| `npm run test:e2e` | Playwright end-to-end tests against the production build (port 3100). Run `npm run build` first. |
| `npm run check` | lint + typecheck + unit tests + build. |
| `npm run brand-assets` | Regenerates the share image and app icons from the running site (after changing the brand). |
| `npm run samples` | Writes synthetic test files (photos, signatures, scans, broken and locked PDFs) to `sample-files/`. |

End-to-end tests need the browsers once:

```bash
npx playwright install chromium webkit
```

Projects: `desktop-chromium` (all specs), `mobile-chromium` (Pixel 7:
accessibility and responsive specs), `mobile-webkit` (iPhone 14: core
journeys). Run one with `npx playwright test --project=mobile-webkit`.
Firefox is opt-in: `npx playwright install firefox`, then
`E2E_FIREFOX=1 npx playwright test --project=desktop-firefox`.

## Environment variables

All optional; none are secret. See `.env.example`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_NAME` | `DocPrep` | Brand name in the header, titles and metadata. |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | Canonical origin for metadata. |

## Deployment

Full guide: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) (Vercel, Docker, post-deploy checks, search
engines). Launch and growth plan: [docs/LAUNCH_PLAN.md](docs/LAUNCH_PLAN.md).

The app must run as a Node.js server (or a platform that runs Next.js
`proxy.ts`, such as Vercel). **Static export is not supported**: each page
gets a per-request Content Security Policy nonce, which needs server
rendering.

```bash
npm ci
npm run build
NODE_ENV=production npm start -- --port 3000
```

Checklist for production:

1. Serve over HTTPS only (a reverse proxy such as Nginx or a platform load
   balancer). The app sends `Strict-Transport-Security` and
   `upgrade-insecure-requests` in production.
2. Make sure the proxy passes the app's response headers through unchanged
   (especially `Content-Security-Policy`).
3. Set `NEXT_PUBLIC_SITE_NAME` and `NEXT_PUBLIC_SITE_URL` before building.
4. Publish a security contact (see `docs/SECURITY.md` §7).
5. Before each release: `npm run check`, `npm run test:e2e`, `npm audit`.

No database, object storage, secrets or background jobs are needed.

## Project layout

```
app/                       routes (home, tools, privacy)
components/ui|layout|workspace   design system, layout, file workspace
features/image-tools|pdf-tools|photo-background|id-card|sign-pdf|watermark|clean-signature|page-numbers|
         remove-details|batch-compress|pdf-password|exam-preparation   tool UIs; exam-preparation is the photo & signature maker engine
lib/file-processing        framework-independent processing and validation
lib/privacy, lib/security, lib/tools   disclosures, CSP, tool registry
data/exam-requirements     requirement schema used by the photo & signature maker
workers/image.worker.ts    background image processing
tests/unit, tests/e2e      Vitest and Playwright suites (fixtures generated at test time)
docs/                      requirements, architecture, security, plan, test report
```

## Documentation

- [Product requirements](docs/PRODUCT_REQUIREMENTS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Security and privacy](docs/SECURITY.md)
- [Implementation plan and status](docs/IMPLEMENTATION_PLAN.md)
- [Test report](docs/TEST_REPORT.md)
- [Manual test plan](docs/MANUAL_TEST_PLAN.md) — hands-on checks with the sample files, phone testing, data verification

## Important disclaimer

This project is not affiliated with any recruitment body, bank or government
department. Always confirm the requirements with the organisation you are
applying to.
