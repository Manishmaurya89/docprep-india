# Security and Privacy

This document describes what the application does with files, the controls in
place, and what is **not** claimed. It is not a certification, audit or legal
compliance statement.

## 1. Data flow

| Data | Where it goes | Retention |
| --- | --- | --- |
| Selected files (images, PDFs) | Read into browser memory (`File`, `ArrayBuffer`, `ImageBitmap`, canvas). Processed in the page or a same-origin Web Worker. | Until the tab is closed, the file is replaced, or the user clears it. Object URLs are revoked on replace/unmount. |
| Processed outputs | Browser memory; saved to disk only when the user clicks Download. | Same as above. |
| "Your tools" (names of starred and recently opened tools, e.g. `merge-pdf`) | This browser's local storage, key `docprep.my-tools`. Never sent anywhere; never contains files, file names or typed text. | Until the user clears it (button on `/privacy`) or clears site data. |
| Light or dark choice (the word `light` or `dark`) | This browser's local storage, key `docprep.theme`, only if the person picks Light or Dark (Auto, the default, stores nothing). Never sent anywhere. | Until the person picks Auto, clears it on `/privacy`, or clears site data. |
| Passwords typed into Unlock PDF, Add password to PDF, PDF to JPG/PNG or PDF to text | Component state in the open tab, used only to decrypt or encrypt the file on the device. Never stored, logged or put in a URL; the fields ask browsers and password managers not to save them. | Until the page is left or the file is removed. |
| Anything else | Nothing is collected. No analytics, no cookies, no error reporting service. | — |

**No file upload endpoint exists.** The app has no API routes or server
actions (a unit test fails if one is added). Every tool in
`lib/tools/registry.ts` declares `processing: "local"`, and the privacy page
is generated from that list. Unit tests also fail if application code calls
`fetch` (other than the HEIC reader's own `.wasm`, from this site),
`XMLHttpRequest`, `sendBeacon`, `WebSocket` or `EventSource`, or uses
any browser storage outside `lib/tools/my-tools.ts` (which only ever writes known tool
slugs; `tests/unit/my-tools.test.ts` checks what it writes) and `lib/theme.ts`
(only `light` or `dark`; `tests/unit/theme.test.ts`). E2E tests record network
traffic during the main journeys and fail if any request leaves the origin or
carries a body, and check that no cookies are set.

## 2. Browser-side controls

### Content Security Policy (`proxy.ts`)

```
default-src 'self';
script-src 'self' 'nonce-<random>' 'strict-dynamic' 'wasm-unsafe-eval';
style-src 'self' 'unsafe-inline';
img-src 'self' blob: data:;
font-src 'self';
connect-src 'self';
worker-src 'self' blob:;
object-src 'none';
base-uri 'self';
form-action 'self';
frame-ancestors 'none';
upgrade-insecure-requests   (production only)
```

- `connect-src 'self'` is the most important privacy control: even if a
  dependency misbehaved, the page cannot send data to another origin with
  `fetch`/XHR/WebSocket/beacon.
- `'wasm-unsafe-eval'` is needed for PDF.js WebAssembly image decoders
  (JPEG 2000, JBIG2). It does not allow JavaScript `eval`.
- `'unsafe-eval'` is added **only in development**, as required by React's
  dev tooling.
- The only inline script is the theme script in `<head>` (`THEME_SCRIPT` in
  `lib/theme.ts`): a fixed string, rendered with the request's nonce, that
  reads `docprep.theme` and sets `data-theme` on `<html>` if the value is
  exactly `light` or `dark`. No stored or user text reaches it.
- `style-src 'unsafe-inline'` is required for server-rendered `style`
  attributes; style injection is a lower-risk vector and no user content is
  rendered as HTML.

### Worker policy (`next.config.ts`)

A Web Worker is governed by the CSP sent with its own script, not the page's.
Static scripts under `/_next/static/` and `/vendor/` (which include the image
worker and the PDF.js worker) are served with:

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self';
img-src 'self' blob: data:; object-src 'none'; base-uri 'none'
```

so workers cannot contact other origins either. An E2E test checks both
worker scripts carry this policy.

### Request methods (`proxy.ts`)

Only `GET` and `HEAD` are accepted for pages. `POST`, `PUT`, `PATCH`,
`DELETE` and `TRACE` get `405 Method Not Allowed`, so the server cannot
receive a file even by mistake. Next.js's image-optimisation endpoint is
disabled (`images.unoptimized`), and Next.js build telemetry is turned off
in the Dockerfile and CI.

### Caching

PDF.js assets are served from a versioned path (`/vendor/pdfjs/<version>/`)
with a one-year immutable cache. HTML is `no-store` (it carries a per-request
nonce).

### Other headers (`next.config.ts`)

`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
`Permissions-Policy` (camera, microphone, geolocation, payment, USB, etc.
disabled; the one exception is `camera=(self)` on `/tools/photo-background`
and `/hi/tools/photo-background`, for the live photo — never for frames or
other origins, and the microphone stays off), `Cross-Origin-Opener-Policy: same-origin`,
`X-Frame-Options: DENY`, `Strict-Transport-Security` in production, and
`poweredByHeader: false`.

### File handling

- Input type is determined from **magic bytes**, not the extension or the
  browser-reported MIME type.
- Size limits (`lib/file-processing/limits.ts`) are checked before reading.
- Pixel limits guard against decompression bombs and canvas exhaustion.
- File contents are never inserted into the DOM as HTML. Filenames are
  rendered as text and sanitised before use as download names.
- PDF.js runs with scripting disabled (no `enableScripting`), with its worker
  served from our origin. pdf-lib does not execute PDF JavaScript.
- Encrypted PDFs are rejected by the editing tools rather than partially
  processed, with a note pointing to Unlock PDF. **Unlock PDF** and **Add
  password to PDF** encrypt and decrypt on the device with `@cantoo/pdf-lib`;
  every output is re-checked (the regular pdf-lib must load an unlocked file
  strictly and must refuse a protected one, which must reopen with its
  password). Adding a password uses AES-256; limits on printing or copying
  use a random owner password that is never shown. Unlocking removes
  protection the user is entitled to remove: it needs the open password, and
  a file locked only against printing or copying is a restriction the PDF
  standard leaves to the reader app to honour. **PDF to JPG/PNG** and **PDF
  to text** also open password-protected PDFs: they can open a
  password-protected PDF (for example e-Aadhaar) with a password the user
  types. The password goes only to PDF.js in the same tab (which keeps it
  for the open document), is cleared from the field after each attempt, is
  never stored or put in a URL, and the field has `autocomplete="off"`. An
  E2E test checks that no request contains it.
- **Camera (photo background tool only).** The browser asks the user first.
  Frames are drawn to a canvas, cut out and discarded; nothing is recorded,
  stored or sent (and `connect-src 'self'` would block sending). The camera
  stops as soon as the photo is taken, the camera is closed or the page is
  left (E2E-checked: no `<video>` remains). The saved photo is a fresh JPEG
  with no EXIF, location or camera details.
- **Other picture formats.** HEIC, AVIF, GIF, BMP, TIFF and SVG are
  decoded on the device and become a new JPEG or PNG with no hidden details
  (ARCHITECTURE §4.1.1). Sizes in GIF, BMP and TIFF headers are checked
  against the pixel limits before decoding. SVG files are parsed with
  `DOMParser` and drawn only through an `<img>` from a blob URL, where
  browsers run no script and fetch nothing the drawing links to (an E2E test
  checks that a linked image is not requested); they are never put into the
  page. The HEIC reader's `.wasm` is the one `fetch` in application code, to
  this site's own `/vendor/libheif/` folder with same-origin credentials only;
  the privacy unit test allows exactly that call, and the privacy page lists
  the download.
- **Text reader (OCR).** Image to text runs Tesseract in a Web Worker loaded
  from its own URL, `/vendor/tesseract/<version>/worker.min.js` (not a blob
  worker), so the `/vendor` worker policy governs it: `connect-src 'self'`,
  `script-src 'self' 'wasm-unsafe-eval'`. The worker imports its LSTM core and
  fetches the English or Hindi model from the same folder; those requests are
  made inside tesseract.js, not by application code. Nothing is kept in
  IndexedDB (`cacheMethod: "none"`); the HTTP cache serves the files next
  time. A unit test pins the paths and versions to the installed packages,
  an E2E test checks that every request stays on this site, and the privacy
  page lists the download.
- **Scanner camera.** Scan to PDF uses `<input type="file" capture="environment">`,
  which hands over to the phone's camera app. The page never calls
  `getUserMedia`, so `Permissions-Policy: camera=()` stays in force there.
- **On-device AI.** The person cut-out and face detection run in the page
  with MediaPipe's WebAssembly runtime and two small models, all served from
  our origin and loaded only on that page. The loader inserts its script with
  `createElement("script")`, which the nonce + `'strict-dynamic'` policy
  allows; it needs `'wasm-unsafe-eval'` (already present for PDF.js) and no
  `unsafe-eval`. The models' SHA-256 are pinned in a unit test.

## 3. Supply chain

| Package | Licence | Why |
| --- | --- | --- |
| next, react, react-dom | MIT | Framework |
| pdf-lib | MIT | PDF editing (pure JS) |
| @cantoo/pdf-lib | MIT | PDF encryption and decryption (a maintained pdf-lib fork; pure JS, no network or eval). Loaded only on Unlock PDF and Add password to PDF; its output is re-checked with pdf-lib. Two of its bugs are worked around in `lib/file-processing/pdf/password.ts` (see ARCHITECTURE §4.3). |
| pdfjs-dist | Apache-2.0 | PDF rendering |
| @mediapipe/tasks-vision | Apache-2.0 | Person cut-out and face detection (photo background). Version 1.1.1 chosen over the then-newest 1.2.2 because that was under a week old. Updated by hand (Dependabot skips it): the version constant, copy script and models move together. |
| MediaPipe selfie segmenter and BlazeFace models | Apache-2.0 (model cards) | Committed in `assets/mediapipe/` with source URLs and SHA-256 |
| fflate | MIT | ZIP creation |
| libheif-js 1.23.5 | LGPL-3.0 (libheif; HEVC decoding by libde265, LGPL-3.0) | Opens HEIC photos in browsers that cannot (Chrome, Firefox). Its unmodified `libheif.js` and `libheif.wasm` are served from `/vendor/libheif/<version>/` with both licence files next to them (`scripts/copy-libheif.mjs`), loaded only when such a photo is opened, so it stays a separate, replaceable library. HEVC may be covered by patents in some countries; it is used only to decode a photo the person already has. |
| utif 3.1.0 (with pako) | MIT; pako MIT and Zlib | Reads TIFF scans. Loaded only when a TIFF is opened. |
| tesseract.js 7.0.0, tesseract.js-core 7.0.0 | Apache-2.0 | Image to text (OCR). The worker and the three LSTM cores (plain, SIMD, relaxed SIMD) are copied unmodified to `/vendor/tesseract/` with their licences (`scripts/copy-tesseract.mjs`) and loaded only by that tool. The legacy engine is never asked for. Its `postinstall` (an Open Collective message) does nothing the app depends on. |
| @tesseract.js-data/eng, @tesseract.js-data/hin 1.0.0 | MIT packages holding Tesseract's `tessdata_best` models (Apache-2.0) | English and Hindi models (`4.0.0_best_int`, about 3 MB and 1.4 MB gzipped), served from `/vendor/tesseract/lang/<version>/` with a note of their source and licence. |
| zod | MIT | Schema validation |

Dev-only: typescript, tailwindcss, eslint (+ eslint-config-next), vitest,
@playwright/test, @axe-core/playwright (MPL-2.0, test only).

`npm audit` is run as part of release checks. Versions are pinned exactly in
`package.json`.

## 4. Rules for any future server-side processing

Nothing below is implemented, because no feature currently needs a server.
Any future server feature (for example office-document conversion) must:

1. Declare `processing: "server"` in the tool registry so the tool page and the
   privacy page disclose the upload before the user selects a file.
2. Use HTTPS only; validate magic bytes, MIME type, extension, size and request
   count on the server, independently of the client.
3. Write uploads to a randomised name in a temporary directory outside any
   publicly served path; never use the client filename in a path.
4. Run conversion in an isolated process/container with CPU, memory, time and
   concurrency limits; pass arguments as an array (never through a shell).
5. Delete temporary files in a `finally` block, including on failure and
   timeout.
6. Log only request IDs, sizes and durations — never file content, extracted
   text, personal identifiers or original filenames.
7. Rate-limit the endpoint and add CSRF protection if cookies are ever used.
8. Never fetch user-supplied URLs (SSRF); if unavoidable, use an allow-list.

## 5. Threats considered

| Threat | Mitigation |
| --- | --- |
| Exfiltration of file contents by a script | Strict CSP (`connect-src 'self'`, nonce-based `script-src`), no third-party scripts. |
| XSS via filenames or PDF metadata | Rendered as React text nodes only; no `dangerouslySetInnerHTML` with file data. |
| Malicious/malformed files crashing the tab | Size and pixel limits, header validation, try/catch around decoders, worker isolation. |
| Clickjacking | `frame-ancestors 'none'`, `X-Frame-Options: DENY`. |
| Misleading requirement data causing rejected applications | Verification status on every record, visible warnings, conservative KB interpretation, "manual check" findings for what cannot be measured. |

## 6. Known limitations

- Browser memory is the practical limit for very large PDFs; limits are set
  conservatively but low-memory phones can still fail. Failures are caught and
  reported.
- Processed images are re-encoded by the browser; metadata such as EXIF
  (including GPS location) is **removed** as a side effect. This is a privacy
  benefit but means the output carries no camera metadata. Images to PDF
  embeds upright JPEGs without re-encoding (to keep quality), so their
  metadata segments (EXIF, XMP, IPTC, comments, data after the image) are
  stripped explicitly first (`lib/file-processing/strip-metadata.ts`).
- pdf-lib does not decrypt PDFs, so the editing tools refuse password-protected
  PDFs. Unlock PDF makes an unlocked copy first (with the password); PDF to
  JPG/PNG can also render them after PDF.js decrypts them in the browser.
- Limits on printing and copying set by Add password to PDF are honoured by
  most PDF apps, but an app can ignore them; only the open password keeps a
  file private. The page says so.
- Remove hidden details removes what the file format records (EXIF, XMP,
  IPTC, PNG text, PDF document information and XMP on any object, camera
  details in JPEG photos on PDF pages, and objects older saves left behind).
  It cannot remove what is visible in the picture or written on the page, and
  it keeps comments (with their authors' names) and attached files as they
  are; the page says so.
- PDF to JPG/PNG holds all produced images in memory; the total is capped at
  400 MB (`LIMITS.pdfImagesMaxTotalBytes`) and very large pages are rendered
  at a lower DPI to stay within canvas limits (the UI says so).
- Dynamic rendering (needed for CSP nonces) means pages are rendered per
  request rather than served as static HTML.
- The photo background cut-out comes from a small, fast model: hair against a
  busy background, or a second person, can be cut imperfectly. The tool shows
  before and after, warns when no face or several people are found, and
  suggests a plain wall and even light. The first use downloads about 2.7 MB
  (compressed); older phones may show the live preview at a lower frame rate.
- Some exams take a live photo inside their own portal; a photo made by this
  tool cannot replace that, and the tool says so.

## 7. Reporting a vulnerability

Please report vulnerabilities privately through GitHub:
<https://github.com/Manishmaurya89/docprep-india/security/advisories/new>.
Do not open a public issue for security problems. The same contact is
published at `/.well-known/security.txt`.
