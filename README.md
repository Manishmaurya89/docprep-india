# DocPrep — privacy-first document preparation

Free tools for preparing photos, signatures, scans and PDFs for Indian online
applications (SSC, UPSC, IBPS, SBI, RRB and others), plus everyday image and
PDF utilities. **Every tool processes files in the browser; no file is
uploaded.**

> "DocPrep" is a placeholder brand. Set `NEXT_PUBLIC_SITE_NAME` to change it.

## What it does

Tools are in six groups, the same ones the site uses (header menu, home page filter, `/tools` sections):

| Group | Tools |
| --- | --- |
| Compress | Compress image to a target size (iterative, measured) · Compress many photos (up to 50 at once, each under the same size, kept as they are when already small enough, one ZIP) · Compress PDF (structural, image recompression, or rasterise) |
| Convert | Convert image to JPEG, PNG or WebP, from JPEG, PNG, WebP, HEIC/HEIF (iPhone), AVIF, GIF, BMP, TIFF (choose the page of a multi-page scan) and SVG (drawn sharp, never fetching what it links to) · Images to PDF (any of those formats; every page of a TIFF) · PDF to JPG/PNG (also password-protected PDFs such as e-Aadhaar) · PDF to text (copy it, or download a .txt; also password-protected PDFs; says when a PDF is scanned pages with no text) · 18 conversion pages such as `/tools/convert-image/heic-to-jpg`, each Convert image with its target chosen · Scan to PDF (take or choose photos of paper pages; each page's corners are found and can be dragged, then the page is straightened and cleaned; several pages in one PDF) · Image to text, OCR (English, Hindi or both, from a photo or the pages of a scanned PDF; the text can be corrected, copied or saved as .txt) |
| Edit photos | Resize (pixels or %, aspect lock, no upscaling by default) · Crop & rotate (freeform or fixed ratio, keyboard and touch) · Change photo background (white, blue, red or any colour; live from the camera with the new background shown before the photo is taken, or from a photo; passport-size framing around the face; all on the device with MediaPipe) · Change DPI (JPG and PNG keep every pixel; only the DPI written in the file changes) · Black & white (a photo or PDF as a clean photocopy or in shades of grey; black-and-white PDF pages are sharp 1-bit images) |
| Forms & ID | Photo & signature maker (exact size, KB range, validation report) · Clean signature photo (paper, shadows and ruled lines removed; dark ink on white JPG or a transparent PNG) · ID card front & back on one A4 page (Aadhaar, PAN, voter ID; real card size or large, PDF or JPG, optional black and white) · Watermark ID copies (stamp "Only for KYC at …" and the date across a photo or every page of a PDF, tiled or once in the middle, in grey, red or blue; photos get it in their pixels, PDFs on top of each page or burned in so a PDF editor cannot remove it) · Passport photo sheet (3.5 × 4.5 cm, 5.1 × 5.1 cm, stamp size or any size, as many as fit on 4 × 6 in, 5 × 7 in or A4; a 300 DPI JPG or a real-size PDF) · Photo + signature on one image (below or beside, optional name, date and KB limit) · Fill PDF form (its fillable boxes, or text, ticks, crosses and dates anywhere on any PDF) |
| Organize PDF | Merge · Split by ranges / every N pages · Extract pages · Reorder, rotate, delete with previews · Add page numbers (top or bottom, left, centre or right, "Page 1 of 10" or just "1", any start, skip a cover) · Split PDF by size (parts under 500 KB, 1 MB or any size, in page order) · Resize PDF (every page on A4, Letter or Legal, optional margin; can cut off white edges first) |
| Sign & secure | Sign PDF (draw, type or photograph a signature; the paper is removed from photos; place it on any or every page by dragging or with the keyboard) · Add password to PDF (AES-256, optionally blocking printing, copying or changes) · Unlock PDF (take off a password you know, or printing and copying limits) · Remove hidden details (shows, then removes, the location, camera, dates and author that photos (EXIF, XMP, IPTC, PNG text) and PDFs carry; photos are not re-encoded) · Mask Aadhaar / hide details (draw boxes over what to hide; PDF pages are redrawn as pictures, so the covered text is gone, not just hidden) |

Other picture formats are opened on the device: HEIC with the browser's own decoder or, where there is none (Chrome, Firefox), libheif compiled to WebAssembly and served from this site; TIFF with UTIF.js; the rest with the browser. They become a JPEG or PNG copy with no hidden details. Office files (Word, Excel, PowerPoint) are not converted: that needs a server or a very large download.

Image to text reads with Tesseract (tesseract.js 7, WebAssembly) and its English and Hindi models, served from this site's `/vendor/tesseract/` and downloaded only when that tool runs (about 7 MB for English, 8.5 MB with Hindi). Scan to PDF opens the phone's own camera app through a file input, so the site never asks for camera permission.

| Area | |
| --- | --- |
| Finding tools | Tools menu in the header: every tool by group, a Quick convert picker (from HEIC to JPG, Convert), popular conversions and your recent tools; folding groups in the phone menu · Group filter on the home page and a section per group on `/tools` · Home page drop zone: drop, choose or paste photos or PDFs and get the tools that work on them, with the files already loaded · Tool search on every page (Ctrl+K, ⌘K or "/") · "Your tools": starred and recently opened tools, kept only in this browser (tool names only; clearable on the privacy page) |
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
features/image-tools|pdf-tools|pdf-text|photo-background|id-card|sign-pdf|watermark|clean-signature|page-numbers|
         remove-details|batch-compress|pdf-password|change-dpi|split-by-size|resize-pdf|black-and-white|passport-sheet|
         join-photo-signature|mask|fill-pdf|scan|image-to-text|document-input|exam-preparation   tool UIs; exam-preparation is the photo & signature maker engine
lib/file-processing        framework-independent processing and validation (import/ opens HEIC, AVIF, GIF, BMP, TIFF, SVG)
lib/tools                  tool registry and groups, conversion pages, search, suggestions
scripts/copy-libheif.mjs   copies the HEIC reader and its licences to public/vendor/libheif/<version>/ (runs on install and build)
scripts/copy-tesseract.mjs copies the text reader (worker, LSTM cores, English and Hindi data) and licences to public/vendor/tesseract/ (runs on install and build)
lib/privacy, lib/security   disclosures, CSP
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
