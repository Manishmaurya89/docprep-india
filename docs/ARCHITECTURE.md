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
| PDF editing | `pdf-lib` 1.17.1 (MIT) | Stable but unmaintained upstream since 2021; acceptable because it is pure JS with no network or eval. Does not support encryption — encrypted PDFs are rejected with a clear message that points to Unlock PDF. |
| PDF passwords | `@cantoo/pdf-lib` 2.11.1 (MIT), pinned exactly | A maintained pdf-lib fork that can encrypt and decrypt (RC4 and AES). Imported only by `pdf/password.ts`, so it loads (≈580 kB, one lazy chunk) only on Unlock PDF and Add password to PDF. Every file it writes is re-checked with the regular `pdf-lib`; see §4.3 for the two bugs worked around. |
| PDF rendering | `pdfjs-dist` 6.x (Apache-2.0) | Lazy-loaded only on PDF pages. Worker file served from our own origin (`public/vendor/pdfjs/`, copied by `scripts/copy-pdf-worker.mjs`). |
| ZIP | `fflate` (MIT, ~8 kB for zip) | Used for "download all". |
| Schema validation | `zod` 4 | Validates the limits entered in the photo & signature maker. |
| Image processing | Browser Canvas / `OffscreenCanvas` in a Web Worker | No third-party image library. Falls back to the main thread when workers or `OffscreenCanvas` are unavailable. |
| Person cut-out (photo background) | `@mediapipe/tasks-vision` 1.1.1 (Apache-2.0) with Google's selfie segmenter and BlazeFace short-range models (Apache-2.0) | Lazy-loaded only on the photo background page. WebAssembly runtime and models served from our own origin (`public/vendor/mediapipe/<version>/`, copied by `scripts/copy-mediapipe.mjs`; models committed in `assets/mediapipe/` with their SHA-256). About 2.7 MB compressed the first time. Runs on the CPU, the same on every device. |
| Text recognition (OCR) | `tesseract.js` 7.0.0 and `tesseract.js-core` 7.0.0 (Apache-2.0), English and Hindi `4.0.0_best_int` models from `@tesseract.js-data` | Lazy-loaded only on Image to text. Worker, LSTM cores and models served from our own origin (`public/vendor/tesseract/`, copied by `scripts/copy-tesseract.mjs`); the worker is loaded from its URL, not a blob, and nothing is cached in IndexedDB. |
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
  layout/                   Header (with privacy chip and the Tools menu), footer, trust strip, tool search, tool grid
  workspace/                File dropzone, result panel, stats, download controls
features/
  image-tools/              Resize, compress, crop/rotate, convert, photo & signature UIs
  pdf-tools/                Merge, split, organise, compress, images→PDF UIs, thumbnails
  pdf-text/                 PDF to text
  document-input/           A photo or a (password-protected) PDF in one drop zone; page previews
  change-dpi/, black-and-white/, passport-sheet/, join-photo-signature/   Photo tools added in December 2026
  split-by-size/, resize-pdf/, fill-pdf/, mask/                             PDF tools added in December 2026
  scan/, image-to-text/     Scan to PDF (corner editor, straightening) and Image to text (OCR)
  exam-preparation/         Photo & signature maker: requirements form, preparation cards, checklist
lib/
  file-processing/          Framework-independent processing and validation
    detect.ts               Magic-byte format detection (also HEIC/AVIF brands, GIF, BMP, TIFF, SVG)
    import/                 Opens HEIC, AVIF, GIF, BMP, TIFF and SVG as a JPEG or PNG copy (§4.1.1)
    image-metadata.ts       Header parsing (dimensions, alpha, DPI, EXIF orientation)
    metadata/               Hidden details in photos (EXIF, XMP, IPTC, PNG text): find and remove without re-encoding
    inspect.ts              Validation of user-selected files (size, type, decodability)
    size-limits.ts          Conservative KB → bytes interpretation
    image/                  Geometry, crop interaction, quality search, canvas pipeline,
                            job runner, worker protocol and session (with fallback)
    pdf/                    pdf-lib operations, page ranges, compression, PDF.js loader, rasterise,
                            page numbers, passwords (password.ts, the only user of @cantoo/pdf-lib),
                            to-text.ts (PDF to text), fill-layout.ts, page-fit.ts and trim.ts
    ocr/tesseract.ts        Self-hosted Tesseract: paths, worker start, text tidying, reading scale
    scan/quad.ts            Finds a sheet of paper in a photo and straightens it (pure, unit-tested)
    image/tone.ts           Grey, black and white, paper whitening, 1-bit packing
    photo-sheet.ts, join-layout.ts, mask-boxes.ts, print-size.ts   Layout maths for the new photo tools
    errors.ts               Typed ProcessingError with user-facing messages
    limits.ts               File size / pixel limits
    download.ts, zip.ts, filenames.ts, object-urls.ts
  privacy/disclosures.ts    Processing-location labels, browser storage and network lists
  theme.ts                  Light / dark / Auto choice, its storage key and the <head> script that applies it
  security/csp.ts           Page CSP (nonce) and worker CSP builders
  tools/registry.ts         Tool catalogue (slug, category, group, keywords, processing location)
  tools/conversions.ts      Formats each one can become, the conversion pages and where Quick convert goes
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
- **Compress many photos** (`features/batch-compress/compress-batch.ts`):
  up to `LIMITS.maxBatchFiles` (50) photos, one after another through the
  same worker session and quality search as the single-photo tool, with one
  shared size limit and format. A photo already in that format and under the
  limit is kept as it is, only stripped of its hidden details
  (`removeImageDetails`), so it is never made worse. Each result is marked
  met, kept, missed or failed; one failure does not stop the rest. Files are
  named `<name>-compressed.<ext>`; `createZip` numbers repeated names (phones
  often call every picked photo `image.jpg`).
- **Clean signature photo** (`features/clean-signature/clean.ts`): reuses
  Sign PDF's `signatureFromPhoto` (`extractInk`: paper brightness measured
  per block, so shadows and ruled lines drop out; ink recoloured; cropped to
  the ink), then turns it by quarter turns and saves dark ink on white as
  JPEG, or on transparency as PNG. Its notes point to the photo & signature
  maker for forms that want exact pixels and KB.
- **Remove hidden details, photos** (`metadata/image-details.ts`): pure
  byte parsers list what a JPEG, PNG or WebP carries besides the picture —
  EXIF (GPS, camera, lens, serial number, dates, owner), XMP, IPTC, comments,
  PNG text chunks, data appended after the image — and remove it by copying
  only the picture's own segments or chunks. Nothing is re-encoded, so the
  pixels are byte-for-byte the same; a JPEG keeps only its orientation so it
  still shows upright. The output is parsed again and must list nothing.
  A Photoshop block (APP13) is read resource by resource: Apple's encoder
  (Safari's canvas, macOS) writes one with an empty IPTC record into many
  JPEGs, which is not reported; an IPTC record with real entries, any other
  non-empty resource, or a block that cannot be read is.

#### 4.1.1 Other picture formats

`inspectImageFile` hands HEIC/HEIF, AVIF, GIF, BMP, TIFF and SVG to
`lib/file-processing/import/` (loaded only when one is opened). Each is
decoded, drawn on a canvas no larger than the canvas limits (shrunk with an
alpha-weighted box filter when needed) and saved as a new file: HEIC and AVIF
as a JPEG at quality 0.97 unless a pixel is see-through, the rest as PNG. The
copy has no hidden details. The tools then work on it as on any JPEG or PNG;
`InspectedImage.source` keeps the original's name, format, size and page so
the page can say "HEIC · opened as JPEG" and name downloads after it.

| Format | Decoder |
| --- | --- |
| HEIC/HEIF | The browser's own (Safari), else libheif 1.23.5 compiled to WebAssembly (`libheif-js`, HEVC through libde265), loaded from `/vendor/libheif/<version>/` with a `<script>` tag; its `.wasm` is fetched from the same folder and passed in as `wasmBinary` |
| AVIF, GIF, BMP | `createImageBitmap` (GIF: the first frame). Sizes in GIF and BMP headers are checked before decoding |
| TIFF | UTIF.js (`utif`), every page listed (preview thumbnails skipped); the tool lets you pick the page, Images to PDF adds them all |
| SVG | Parsed with `DOMParser`, given a size (its longer side drawn at 2048 px or more) and drawn from a blob URL in an `<img>`, where the browser fetches nothing it links to and runs no script |

Tools that need the original bytes refuse these formats with
`convert: false` and point to Convert image: Remove hidden details (the
details of a HEIC cannot be shown once it is a JPEG), and Compress many photos
keeps a photo as it is only when it is not a converted one.

`scripts/copy-libheif.mjs` (postinstall, predev, prebuild) copies the
installed `libheif-js` files and both licences into a folder named after its
version, which is cached for a year; a unit test keeps `LIBHEIF_VERSION` equal
to the installed version.

#### 4.1.2 Groups, menu and conversion pages

Every tool has one `group` in the registry (`TOOL_GROUPS`: compress, convert,
edit-photos, forms-id, organize-pdf, sign-secure), with a title and summary in
both dictionaries. The home page filters by group, `/tools` has a section per
group (`/tools#convert`), the footer links to them, and a tool page's
breadcrumb names its group.

The header's Tools button (`components/layout/ToolsMenu.tsx`) opens a panel
with every tool by group, Quick convert (from/to selects; `conversionPath`
picks the page), popular conversions and the tools in "Your tools". It closes
on Escape (focus returns to the button), a click or tab outside, and
navigation. Phones get one folding `<details>` per group in the menu.

`lib/tools/conversions.ts` lists 18 conversion pages
(`/tools/convert-image/heic-to-jpg` and so on, English and Hindi, in the
sitemap). Each is Convert image with its target chosen, its own title, heading
and introduction, and links to the others.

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
- **PDF to text** (`pdf/to-text.ts`, `features/pdf-text/`): PDF.js's
  `getTextContent` for each page (also with a password); pieces are joined
  into lines by where they sit on the page (a new line on an end-of-line mark
  or when the baseline moves by more than half the text height), blank runs
  are collapsed, and pages are joined with optional "Page N" headings. Fewer
  than 10 characters a page is reported as scanned pages, pointing to Image
  to text. The text is shown read-only, copied with the Clipboard API, or saved
  as UTF-8 `.txt`.
- **Image to text** (`ocr/tesseract.ts`, `features/image-to-text/`): a
  Tesseract worker (LSTM only) is started for English, Hindi or both. Photos
  are drawn upright on white and enlarged to at least 1800 px on the long side
  (at most 2×) or reduced to 12 megapixels; PDF pages (also password-protected
  ones, any page range) are rendered at 300 DPI. The worker is ended when the
  job finishes or is cancelled. The text is tidied (trailing spaces, blank
  runs), shown in an editable box with a warning below 60% mean confidence,
  and can be copied or saved as `.txt`.
- **Scan to PDF** (`scan/quad.ts`, `features/scan/`): a 480 px copy of each
  photo is split into paper and background (Otsu threshold, with a minimum
  contrast), the largest bright region is taken as the page if it covers at
  least 12% of the photo, and its corners are the extremes along the two
  diagonals. The corners can be dragged or moved with the keyboard. The page
  is straightened with a perspective transform (bilinear sampling) from a copy
  of at most 2800 px into a page of at most 2400 px, then given a look: Clean
  (paper brightness evened out and its colour cast removed), Grey, Black &
  white, or Photo. Thumbnails in the page list are the same pipeline at 480 px.
- **Change DPI**, **Black & white**, **Passport photo sheet**, **Photo +
  signature**, **Split PDF by size**, **Resize PDF**, **Fill PDF form** and
  **Mask Aadhaar**: layout and pixel maths live in `lib/file-processing`
  (`print-size.ts`, `image/tone.ts`, `photo-sheet.ts`, `join-layout.ts`,
  `pdf/page-fit.ts`, `pdf/trim.ts`, `pdf/fill-layout.ts`, `mask-boxes.ts`)
  with unit tests; masked PDFs are rasterised page by page (`pdf/rasterize.ts`)
  so covered text does not survive, and black-and-white PDF pages are 1-bit
  Flate images.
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
- **Add page numbers** (`pdf/page-numbers.ts`, `addPageNumbers` in
  `pdf/operations.ts`, `features/page-numbers/`): `numberPages` decides which
  pages get a number and what it says ("Page 3 of 10", "3 / 10", "Page 3",
  "3"; any start; optionally not on a cover). `numberOrigin` places it on the
  page as shown (y down) at a size scaled from A4 by the page's shorter side,
  and `toUserSpace` maps it through the crop box and /Rotate, so numbers sit
  upright on rotated pages too. The text is Helvetica (a standard font, so
  nothing is embedded) and stays selectable and searchable.
- **Remove hidden details, PDFs** (`readPdfDetails` / `removePdfDetails` in
  `pdf/operations.ts`, `features/remove-details/`): shows the document
  information (title, author, subject, keywords, the apps that made it,
  dates), XMP, and what the camera wrote into JPEG photos on the pages. It
  then drops the Info dictionary, deletes /Metadata and /PieceInfo from
  every dictionary in the file (images, fonts and forms too, not only the
  catalog and pages), strips EXIF, XMP and IPTC from DCT-only image streams
  without touching their pixels, and deletes every object no longer
  reachable from the catalog: pdf-lib writes out everything it parsed, so
  details older saves left behind would otherwise be copied. Pages, text,
  links, forms, bookmarks, comments (with their authors' names) and attached
  files are kept, and the page says so; the output is read again and must
  list nothing.
- **Unlock PDF and Add password to PDF** (`pdf/password.ts`,
  `features/pdf-password/`), with `@cantoo/pdf-lib`:
  - `readPdfLock` tells a plain file, one that opens without a password but
    limits printing or copying (unlocked without asking anything), and one
    that needs a password. A wrong password is shown on the password field.
  - `unlockPdf` opens the file with the password and saves it unencrypted.
    The fork decrypts the cross-reference stream as if it were encrypted, so
    it survives as an unreadable object still naming /Encrypt and the
    document information is lost; it also keeps the object streams it already
    unpacked. `openWithPassword` deletes those objects and the /Encrypt
    entry, restores /Info from a second, undecrypted parse, and the file is
    saved with fresh object streams. The result must load strictly in the
    regular pdf-lib (which refuses anything encrypted) with the same page
    count. A digitally signed file gets a warning, since any change breaks
    the signature.
  - `protectPdf` encrypts with AES-256. Turning off printing, copying or
    changes adds a random owner password nobody is told, so a PDF app cannot
    lift the limits; screen-reader access stays allowed. It always saves with
    object streams: written one object at a time, the fork encrypts the
    document information's strings twice. The output must be refused by the
    regular pdf-lib, read as "needs a password", and reopen with the password
    with the same page count, title and author.
  - Passwords are 1–127 printable ASCII characters (`password-rules.ts`), so
    they can be typed the same way in any PDF app. They are kept only in
    component state: never
    stored, logged or put in a URL. The password fields ask browsers and
    password managers not to save or suggest them. Other PDF tools refuse a
    locked file with a note pointing to Unlock PDF.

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
- Files are never written to browser storage. Two values may be stored, both
  listed on the privacy page with a button to clear each. One is
  "Your tools" (`lib/tools/my-tools.ts`): local storage key
  `docprep.my-tools` holding the slugs of starred and recently opened tools
  (at most 4 recent), checked against the registry on every read and write.
  The privacy page discloses it (from `BROWSER_STORAGE` in
  `lib/privacy/disclosures.ts`) and has a button to clear it. A unit test fails
  if any file other than this one and `lib/theme.ts` uses browser storage. React reads it with
  `useSyncExternalStore` and an empty server snapshot, so the server HTML
  never depends on it.
- The other is the colour theme (`lib/theme.ts`): key `docprep.theme`,
  holding `light` or `dark` and nothing else; Auto (the default) removes it.
  Colours are CSS custom properties in `app/globals.css`. Auto needs no
  script: a `prefers-color-scheme: dark` block applies the dark tokens unless
  `<html data-theme="light">`, and an identical `[data-theme="dark"]` block
  applies them on request (`tests/unit/theme.test.ts` keeps the two equal
  and checks they cover every light token). A saved choice is applied by a
  one-line inline script in `<head>` (`THEME_SCRIPT`, carrying the CSP nonce
  from the `x-nonce` request header) before anything is drawn, so the other
  theme never flashes; it accepts only the two known words. `<html>` has
  `suppressHydrationWarning` because that attribute is set before React
  hydrates. The switch (`components/layout/ThemeSwitch.tsx`: header, phone
  menu, footer) reads the attribute with `useSyncExternalStore` and follows
  changes made in other tabs. Every dark text and accent pair meets WCAG AA,
  and the e2e suite runs axe on dark pages.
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
