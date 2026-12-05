# Architecture

## 1. Starting point

The repository was empty (no Git history, no files). The project was
initialised from scratch with the stack below. No existing code needed to be
preserved.

## 2. Stack

| Concern | Choice | Notes |
| --- | --- | --- |
| Framework | Next.js 16 (App Router) + React 19 + TypeScript 5.9 | TypeScript 7 (native port) was avoided because Next's build-time type check relies on the JS compiler API. |
| Styling | Tailwind CSS 4, CSS custom properties for theme tokens | System font stack: no web-font download, fast on slow connections. |
| PDF editing | `pdf-lib` 1.17.1 (MIT) | Stable but unmaintained upstream since 2021; acceptable because it is pure JS with no network or eval. Does not support encryption — encrypted PDFs are rejected with a clear message. |
| PDF rendering | `pdfjs-dist` 6.x (Apache-2.0) | Lazy-loaded only on PDF pages. Worker file served from our own origin (`public/vendor/pdfjs/`, copied by `scripts/copy-pdf-worker.mjs`). |
| ZIP | `fflate` (MIT, ~8 kB for zip) | Used for "download all". |
| Schema validation | `zod` 4 | Validates the limits entered in the photo & signature maker. |
| Image processing | Browser Canvas / `OffscreenCanvas` in a Web Worker | No third-party image library. Falls back to the main thread when workers or `OffscreenCanvas` are unavailable. |
| Person cut-out (photo background) | `@mediapipe/tasks-vision` 1.1.1 (Apache-2.0) with Google's selfie segmenter and BlazeFace short-range models (Apache-2.0) | Lazy-loaded only on the photo background page. WebAssembly runtime and models served from our own origin (`public/vendor/mediapipe/<version>/`, copied by `scripts/copy-mediapipe.mjs`; models committed in `assets/mediapipe/` with their SHA-256). About 2.7 MB compressed the first time. Runs on the CPU, the same on every device. |
| Tests | Vitest (unit, Node), Playwright + axe-core (E2E, accessibility) | E2E runs against the production build. |

No backend, database, authentication or cloud storage exists. No API routes
exist.

## 3. Directory layout

```
app/                        Routes, layouts, metadata
  page.tsx                  Home: search and every editing tool first, then how it works, privacy, form help
  tools/                    One route per tool (thin wrappers around features/)
  privacy/                  Privacy disclosure generated from the tool registry
components/
  ui/                       Design system: Button, Card, Alert, Dialog, Field, Slider, Tooltip, ...
  illustrations/            Original inline SVG pictures (hero, steps, privacy flow, documents, tools)
  layout/                   Header (with privacy chip), footer, trust strip, tool search
  workspace/                File dropzone, result panel, stats, download controls
features/
  image-tools/              Resize, compress, crop/rotate, convert, photo & signature UIs
  pdf-tools/                Merge, split, organise, compress, images→PDF UIs, thumbnails
  exam-preparation/         Photo & signature maker: requirements form, preparation cards, checklist
lib/
  file-processing/          Framework-independent processing and validation
    detect.ts               Magic-byte format detection
    image-metadata.ts       Header parsing (dimensions, alpha, DPI, EXIF orientation)
    inspect.ts              Validation of user-selected files (size, type, decodability)
    size-limits.ts          Conservative KB → bytes interpretation
    image/                  Geometry, crop interaction, quality search, canvas pipeline,
                            job runner, worker protocol and session (with fallback)
    pdf/                    pdf-lib operations, page ranges, compression, PDF.js loader, rasterise
    errors.ts               Typed ProcessingError with user-facing messages
    limits.ts               File size / pixel limits
    download.ts, zip.ts, filenames.ts, object-urls.ts
  privacy/disclosures.ts    Processing-location labels, browser storage and network lists
  security/csp.ts           Page CSP (nonce) and worker CSP builders
  tools/registry.ts         Tool catalogue (slug, category, keywords, processing location)
data/exam-requirements/
  constants.ts              Status and document-type constants (no zod, safe for client bundles)
  schema.ts                 zod schema for a document requirement
workers/image.worker.ts     CPU-heavy image work (decode, transform, encode, size search)
tests/unit, tests/e2e       Vitest and Playwright suites; fixtures are generated at test time
```

## 4. Processing model

All processing functions live in `lib/file-processing` and take/return plain
data (`Blob`, `Uint8Array`, option objects). React components only gather
options, call these functions, and render results. This keeps logic testable
in Node (PDF operations, maths, parsing, validation) and in the browser via
Playwright (canvas encoding).

### 4.1 Images

```
File ──► detectFormat(bytes)          reject anything not JPEG/PNG/WebP
     ──► readImageMetadata(bytes)     dimensions, alpha, DPI from headers
     ──► ImageJob (ops)               rotate → flip → crop → resize/fit → background → adjust
     ──► worker (OffscreenCanvas)     or main-thread canvas fallback
     ──► encode(format, quality)      convertToBlob / toBlob
     ──► verify output                re-detect format, re-read dimensions, measure bytes
```

- **Target-size compression** (`image/quality-search.ts`) is a pure function
  that receives an `encode(quality, scale)` callback. It binary-searches the
  highest quality whose output fits the maximum, then (if allowed) reduces
  scale. It returns the best result plus a status: `met`, `below-minimum`,
  or `unreachable` with the smallest output produced. Unit tests drive it with
  deterministic fake encoders; E2E tests drive it with real canvas encoders.
- **No stretching.** Geometry helpers only ever scale uniformly. Fixed output
  sizes are achieved by cropping to the target aspect ratio (photos) or
  padding with a background colour (signatures/documents).
- **Large images** above the canvas safety limit (16.7 MP, the iOS Safari
  ceiling) are decoded at a reduced size via `createImageBitmap` resize
  options, and the UI says so.
- **Cancellation and staleness.** Each job has an `AbortSignal`; the worker
  client terminates the worker on abort. `useProcessingJob` tags each run with
  a sequence number and drops results from superseded runs.

### 4.2 Photo background

```
photo or camera frame ──► upright canvas, ≤ ~4 MP
  ──► working copy ≤ 1024 px ──► MediaPipe selfie segmenter ──► person mask (0–1)
                             └─► BlazeFace ──► face boxes (main face; people ≥ ¼ its size)
  ──► guided filter (photo brightness as guide) + sharpen ──► crisp mask on real edges
  ──► photo drawn through the mask = person on transparent canvas   (kept: "Cutout")
  ──► per change of colour / shape / face size: fill colour, draw person, crop, JPEG
```

- `lib/file-processing/background/mask.ts` (box blur, guided filter,
  sharpening, resize, temporal blend) and `framing.ts` (head-and-shoulders
  crop, output size, live tips) are pure and unit-tested; `mediapipe.ts`,
  `cutout.ts` and `live.ts` are the browser parts.
- The models run once per photo. Colour, shape and face size only re-draw
  and re-encode, so they change instantly.
- **Framing**: "Passport size" is the common 3.5 × 4.5 cm print size, output
  at 413 × 531 px with 300 DPI recorded; the face box (roughly forehead to
  chin) starts at 32 % of the height, adjustable 24–50 %. The crop may run
  past the top or sides of the photo (filled with the background colour) but
  zooms in rather than run past the bottom, which would cut the shoulders off.
  No organisation's photo rules are claimed; exact pixel sizes and KB limits
  are made by handing the photo to the photo & signature maker
  (`lib/handoff.ts`, in memory only, during in-app navigation).
- **Live camera** (`live.ts`): each frame is shrunk to 256 px for the model,
  the mask is refined, blended with the previous frame (no flicker) and the
  frame is drawn through it over the colour. Faces are looked for every sixth
  frame for the tips (closer, back, centre, more light, one person). The
  preview of the front camera is mirrored; the saved photo is not. The camera
  stops when the photo is taken or the camera is closed.

### 4.3 PDFs

- pdf-lib performs merge, split, extract, reorder, rotate, delete and
  image→PDF. Pages are copied with `copyPages`, which preserves content,
  annotations and page boxes.
- PDF.js renders thumbnails/previews locally. It is dynamically imported so
  it is not in any initial bundle.
- **Compression** (`pdf/compress.ts`):
  1. *Structural*: re-save with object streams.
  2. *Image recompression*: find `DCTDecode` image XObjects with DeviceRGB or
     DeviceGray colour spaces, re-encode them with a lower JPEG quality and an
     optional maximum pixel size, and replace a stream only when the new one
     is smaller. Text, vectors and links are untouched.
  3. *Rasterise* (opt-in): render each page to JPEG with PDF.js and rebuild.
     Text becomes non-selectable; the UI states this before running.
  The result reports actual sizes. If the output is not smaller, the UI says
  so and recommends keeping the original.
- **PDF to JPG/PNG** (`pdf/to-images.ts`): PDF.js opens the file (with a
  password when the user types one; `pdfPasswordProblem` tells "needs a
  password" from "wrong password"), renders each chosen page at 72, 150 or
  300 DPI (scaled down uniformly if the canvas limit would be exceeded),
  encodes JPEG or PNG, verifies the bytes, and writes the DPI into the file
  header (`dpi.ts`: JFIF density or a PNG `pHYs` chunk) so images print at
  the page's real size. An optional per-image size limit (JPEG) reuses the
  quality search with a 50% quality floor, then reduces pixels, so text stays
  readable; unreachable limits are reported, not hidden.
- **Sign PDF** (`pdf/sign-layout.ts`, `signature/ink.ts`, `features/sign-pdf/`):
  the signature becomes a PNG with a transparent background, cropped to the
  ink — from pad strokes (kept as points, redrawn as smooth curves), from a
  typed name in a handwriting font already on the device (nothing is
  downloaded), or from a photo, where `extractInk` measures the paper's
  brightness per 48 px block (so shadows do not count as ink), turns
  darkness into alpha and recolours the ink. People place it on the page as
  PDF.js shows it; a spot is stored as fractions of that shown page and
  `imagePlacement` maps it into user space for the crop box and any /Rotate,
  turning the image so it reads upright. `signPdf` draws one shared image on
  the chosen pages of the loaded document itself (pdf-lib wraps the existing
  content in q/Q), so text, forms and bookmarks are kept. A `/ByteRange` in
  the bytes means an existing digital signature, which any change
  invalidates; the page warns first. The signature is never stored.
- **ID card front & back** (`pdf/id-card-layout.ts`, `features/id-card/`):
  each side is cropped and turned in the shared `CropEditor`, then rendered
  by `processImage` as an upright JPEG of at most 300 DPI at its printed size
  (never enlarged; optionally grayscale). `layoutCardSides` places the sides
  one above the other on A4 inside 15 mm margins: "real card size" makes the
  longer side 85.6 mm (ISO/IEC 7810 ID-1), "large" uses the page width. The
  PDF is one page drawn with `imagesOnOnePage`; the JPG (and the preview of
  either) is drawn on a 200 DPI canvas (1654 × 2339 px), verified and given
  its DPI, so it prints at A4. Re-encoding removes the photos' EXIF data.
- **Watermark ID copies** (`watermark/layout.ts`, `features/watermark/`):
  the label (the words, then an optional dd-mm-yyyy date line) is measured in
  ems with the device's own bold system font, so Hindi works and nothing is
  downloaded. `layoutWatermark` works on the page as shown (y down): the font
  size is a share of √(width × height), so the result looks the same at any
  resolution, shrunk until the 30°-tilted label fits; "across the page" tiles
  copies in staggered rows from the page centre (at most `MAX_COPIES`),
  "once" puts one large copy in the middle. The same layout drives the
  canvas preview, photos (drawn into the pixels at full size, or the
  largest a phone canvas allows; JPEG unless the photo has transparency;
  verified; DPI kept; no EXIF) and PDFs. `watermarkPdf` embeds the label once
  as a PNG with its strength baked into the alpha and draws it on every page
  of the loaded document, mapping centres through `toUserSpace` and adding
  the page's /Rotate to the tilt. "Burn it into the pages" instead renders
  each page with `rasterizePdf` (150 DPI) and draws the label on the canvas
  through its `drawOver` hook. Locked PDFs are refused by `loadPdf`; the page
  points to PDF to JPG, which can open them with a password. The words are
  never stored.

### 4.4 Photo & signature maker

The government application section (organisation → exam → notification, with
sourced requirement records under `/exam`) was removed in December 2026;
`next.config.ts` redirects its old URLs to `/tools/photo-signature`. Its
preparation engine remains and powers the photo & signature maker.

- `data/exam-requirements/schema.ts` defines `ApplicationSpec` and
  `DocumentRequirement`. The photo & signature maker builds one spec in memory
  from the limits the user enters, with status `user-entered`. The schema
  still supports what the removed records used: `live-capture` items,
  "preferred" pixel sizes, exclusive limits ("less than"), physical sizes, A4
  page size and `specificationGaps`.
- `features/exam-preparation/prepare-image.ts` and `prepare-pdf.ts`
  orchestrate preparation: crop/fit plan → target-size job (enlarging
  proportionally for "preferred" sizes that miss a minimum) or images → A4
  PDF → compression ladder (image recompression, then rasterising), then
  measurement of the produced bytes.
- `features/exam-preparation/validate.ts` compares a produced file's measured
  metadata to a `DocumentRequirement` and returns findings with status `pass`,
  `fail`, or `manual` (cannot be verified automatically).
- `features/exam-preparation/spec-status.ts` derives the warning shown above
  the prepared files (for user-entered limits: check them against your form).

## 5. Rendering and security headers

`proxy.ts` (Next 16's replacement for middleware) generates a per-request CSP
nonce. This makes pages dynamically rendered, which is an accepted trade-off
for a strict `script-src`. Static scripts (`/_next/static`, `/vendor`) get a
fixed worker policy from `next.config.ts`, because a Web Worker is governed
by the CSP sent with its own script. Static headers also add
`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (camera
allowed for this origin on the photo background page only),
`Cross-Origin-Opener-Policy`, `X-Frame-Options`, and HSTS in production. See
`SECURITY.md`.

### 5.1 Languages (English and Hindi)

- English is served at the existing URLs, Hindi under `/hi/…`. The language
  comes only from the URL: `proxy.ts` sets an `x-locale` request header from
  the path so the root layout can render `<html lang="hi-IN">`, and the client
  `I18nProvider` (`lib/i18n/client.tsx`) derives it from `usePathname()`.
  The language is never stored. The header's language switch is a plain link to the same
  page in the other language (presets in the query string are kept).
- Text lives in typed dictionaries: `lib/i18n/en.ts` defines the shape and
  `lib/i18n/hi.ts` must match it (TypeScript, plus `tests/unit/i18n.test.ts`).
  `enUi`/`hiUi` hold text client components need (shipped to the browser);
  `enPages`/`hiPages` hold page text, titles and descriptions (server only).
  Strings may contain `[label](/path)`, `**bold**` and `` `code` ``, rendered
  by `components/ui/RichText.tsx` with links pointing to the same language.
- Pages are written once in `app/_views/` (a private folder) and take a
  `locale`; `app/…/page.tsx` and `app/hi/…/page.tsx` only choose the language.
- Errors carry a message key (`detail("pageMissing", { page })` in
  `lib/file-processing/errors.ts`), so messages from the worker can be shown
  in either language with `errorText(error, t.errors)`. English text for the
  processing layer stays next to its code (`ERROR_TEXT`, `FORMAT_TEXT`,
  `TARGET_TEXT`) so the image worker imports no dictionaries.
- `lib/seo.ts` adds `hreflang` alternates (`en-IN`, `hi-IN`, `x-default`) and
  `app/sitemap.ts` lists both languages.
- Fonts are system fonts; `globals.css` lists the Devanagari faces that ship
  with Windows, macOS/iOS and Android, so no font is downloaded.

## 6. State and storage

- Files live only in memory (`File`/`Blob` objects and object URLs). Object
  URLs are revoked when replaced or unmounted (`useObjectUrl`).
- Files are never written to browser storage. The only stored value is
  "Your tools" (`lib/tools/my-tools.ts`): local storage key
  `docprep.my-tools` holding the slugs of starred and recently opened tools
  (at most 4 recent), checked against the registry on every read and write.
  The privacy page discloses it (from `BROWSER_STORAGE` in
  `lib/privacy/disclosures.ts`) and has a button to clear it. A unit test fails
  if any other file uses browser storage. React reads it with
  `useSyncExternalStore` and an empty server snapshot, so the server HTML
  never depends on it.
- Files can move from one page to a tool in memory during in-app navigation
  (`lib/handoff.ts`): the home page's drop zone (`components/layout/QuickStart.tsx`)
  detects the files' formats from their bytes, suggests tools
  (`lib/tools/suggest.ts`), and hands the files to the one picked; each tool
  picks them up with `useHandOff(slug, …)`. A reload drops them.
- The header's tool search (`components/layout/SearchDialog.tsx`) opens with
  Ctrl+K, ⌘K or "/" on every page: a native `<dialog>` with a combobox and
  listbox, listing "Your tools" first.
- No cookies, analytics, or third-party requests.

## 7. Illustrations and motion

Pictures are inline SVG components (`components/illustrations`), so they add
no network requests and work under the strict CSP. Scroll-linked motion uses
CSS scroll-driven animations (`.scroll-rise`, `.float-*`, `.scroll-spin`,
`.slide-x` in `globals.css`): only transforms are animated (text is never
faded), everything is inside `prefers-reduced-motion: no-preference`, and
browsers without scroll-driven animations simply show still pictures.

## 8. Performance

- Heavy libraries (`pdf-lib`, `pdfjs-dist`, `fflate`) are imported dynamically
  inside the functions that need them. Measured on the production build, no
  page loads pdf-lib or PDF.js until a PDF is processed; zod loads only on the
  custom-preset pages that validate user input (see `TEST_REPORT.md`).
- Image work runs in a module worker to keep the UI responsive.
- Home and tool pages ship only their own client components.

## 9. Extension points

- **New tool**: add processing in `lib/file-processing`, UI in `features/`, a
  view in `app/_views/tools.tsx` with routes in `app/tools/` and
  `app/hi/tools/`, its text in both dictionaries (`tools`, `notes`,
  `seo.toolTitles`), and a registry entry (which also updates search, the
  home page and the privacy disclosure).
- **New language**: add a dictionary typed like `lib/i18n/hi.ts`, register it
  in `lib/i18n/config.ts`, `index.ts` and `client.tsx`, and add route files
  under its prefix.
- **Server-side processing (future)**: must declare `processing: "server"` in
  the registry so the privacy page and the tool page disclose it, and must
  follow `SECURITY.md` §4.
