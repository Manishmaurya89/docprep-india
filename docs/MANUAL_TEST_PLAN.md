# Manual Test Plan

Hands-on checks to complement the automated suites. Every "Expected" below was
observed with the generated sample files in Chrome on 2026-10-29 (and is
re-checked automatically by `tests/e2e/sample-files.spec.ts`).

## 0. Set up

```bash
npm install
npm run samples            # writes synthetic test files to sample-files/
npm run build && npm start # http://localhost:3000
```

The sample files are drawn by a script — none contain real people or
documents. Use them instead of your own ID documents while testing.

**Test on your phone (same Wi-Fi):** run
`npm run build && npm start -- --hostname 0.0.0.0 --port 3000`, find your
computer's address (`ipconfig getifaddr en0` on macOS), and open
`http://<that address>:3000` on the phone. macOS may ask to allow incoming
connections. Stop the server afterwards — it is visible to your local network
while it runs.

Record failures with: page URL, file used, browser and device, what you saw.

---

## 1. Privacy — verify nothing is uploaded

- [ ] Open DevTools → **Network**, tick "Preserve log", clear it. Process any
  file in any tool. **Expected:** no request contains your file; there are no
  `POST`/`PUT` requests and no requests to other domains. (You may see
  same-site `.js` files or `/vendor/pdfjs/...` the first time a tool loads.)
- [ ] After processing one file, set DevTools Network to **Offline** and
  process another file in the same tool. **Expected:** it still works —
  processing happens on your device.
- [ ] DevTools → **Application** → Cookies and Local Storage. **Expected:**
  no cookies. Local Storage has at most two keys: `docprep.my-tools`, listing
  tool names only (for example `{"starred":[],"recent":["compress-image"]}`),
  and, only after picking Light or Dark, `docprep.theme` holding that one
  word. The two buttons under "Saved in your browser" on `/privacy` remove
  them.
- [ ] In Add password to PDF and Unlock PDF, type a password and finish.
  **Expected:** the password appears in no request in the Network panel, in
  no URL and nowhere in Local Storage, and the browser does not offer to save
  it.
- [ ] On the home page, drop (or choose, or paste with Ctrl+V) a photo.
  **Expected:** the tools that work on photos are listed; picking one opens it
  with the photo already chosen. Two PDFs offer Merge PDFs; a `.txt` file
  renamed to `.jpg` is refused with an explanation.
- [ ] Press Ctrl+K (⌘K on a Mac) or "/" on any page. **Expected:** the tool
  search opens; arrow keys and Enter open a tool; Esc closes it.
- [ ] DevTools → Network → select the page document → Headers.
  **Expected:** `Content-Security-Policy` includes `connect-src 'self'`.
- [ ] Read `/privacy`. **Expected:** says all tools process files on your
  device, and the table shows "Runs on this device" for every tool.

## 2. Image tools

| ✓ | Tool and file | Steps | Expected |
| --- | --- | --- | --- |
| [ ] | Resize · `photo-portrait.jpg` | Width 600 with lock on | Height becomes 800; download is 600 × 800 |
| [ ] | Resize · same | Width 3000 (enlarging off) | Warning that it was reduced to avoid enlarging; result 1200 × 1600 |
| [ ] | Resize · same | Lock off, 600 × 600 | Warning that the image will be stretched |
| [ ] | Resize · `photo-phone-rotated.jpg` | Just select it | Shown upright as 1200 × 1600 (stored sideways with an EXIF tag) |
| [ ] | Compress · `large-photo-12mp.jpg` | 200 KB | "… within your 200 KB limit" (≈179,000 bytes, checked as at most 200,000 bytes); reported size equals the downloaded file's size |
| [ ] | Compress · same | 5 KB, reduce dimensions off | Clear warning that 5 KB could not be reached; result labelled as not meeting the limit |
| [ ] | Compress · same | Start 5 KB, press **Cancel** | "Cancelled. Your original file is unchanged." |
| [ ] | Crop & rotate · `photo-portrait.jpg` | Ratio 3.5:4.5, drag the box and a corner | Box keeps the ratio; output matches the box |
| [ ] | Crop & rotate · same | Tab to the crop box, use arrow keys, then Shift+arrows | Box moves, then resizes |
| [ ] | Crop & rotate · same | Rotate right, flip, Reset | Preview rotates/flips; Reset restores the original |
| [ ] | Convert · `logo-transparent.png` → JPEG | Pick a fill colour | Warning "Transparency will be lost"; transparent areas use the colour |
| [ ] | Convert · `webp-image.webp` → PNG | — | PNG download, same dimensions |
| [ ] | Convert · a photo taken on an iPhone (HEIC: Settings → Camera → Formats → High Efficiency; AirDrop or email it as the original), in Chrome on a computer and in Safari on the iPhone | Choose it, **Convert to JPEG** | "HEIC · … · opened as JPEG"; the JPG is upright, colours as in Photos, no location in its info; in Chrome the Network panel shows `libheif.js` and `libheif.wasm` from this site only, nothing else |
| [ ] | Convert · a multi-page TIFF from a scanner (or Preview → Export as TIFF of a PDF) | Choose page 2 | Caption says "page 2 of N"; the download is that page |
| [ ] | Convert · an SVG logo (e.g. saved from a company's website) | **Convert to PNG** | A sharp PNG at least 2048 px on its longer side, see-through where the logo is |
| [ ] | Convert · a GIF sticker from WhatsApp, a BMP from Paint, an AVIF saved from a website | Convert each to JPG | Each converts; the GIF gives its first frame |
| [ ] | Conversion pages · open `/tools/convert-image/heic-to-jpg` and `/hi/tools/convert-image/webp-to-png` | Choose a file | Heading names the conversion; the target is already chosen; "Other conversions" marks the current one |
| [ ] | Compress many photos · `large-photo-12mp.jpg`, `photo-portrait.jpg`, `certificate-scan-a4.jpg`, `webp-image.webp` | 100 KB, JPEG, **Compress 4 photos** | Each row shows its size before and after; every JPEG is at most 100 KB; a photo that was already a small JPEG says "Already under the limit: kept as it is"; **Download all (ZIP)** holds 4 files ending `-compressed.jpg` |
| [ ] | Compress many photos · two photos picked on an iPhone (both may be called `image.jpg`) | 50 KB, **Download all (ZIP)** | Both are in the ZIP, under different names |
| [ ] | Clean signature photo · `signature-scan.jpg`, then a phone photo of a real signature with a shadow over part of it | **Blue**, **White**, then **Transparent** | Only the ink is left, blue, cropped close; no grey patch from the shadow or ruled lines; JPG on white, PNG with a see-through background (check by placing it on a coloured slide) |
| [ ] | Clean signature photo · same | **Turn** once, then **Set the size and KB for a form** | The signature turns a quarter; the photo & signature maker opens with it already chosen |
| [ ] | Remove hidden details · a photo taken with your phone with location on | Choose it | "Location (GPS)", "Camera or phone" and "Date taken" listed with their values, and the warning that the photo records where it was taken |
| [ ] | Remove hidden details · same | **Remove hidden details**, download, then open the copy in the tool again | "No hidden details found"; the picture looks identical, is not rotated, and its file size is a little smaller. On a computer, the file's info (macOS Preview → Tools → Show Inspector) shows no GPS or camera |
| [ ] | Remove hidden details · a PDF saved from Word with your name as author | Choose it, then remove | "Author", "Made with" and dates listed; the clean copy opens with the same pages and its document properties are empty |

### 2.1 Photo background (needs a real camera — test on an Android phone and an iPhone)

| ✓ | Steps | Expected |
| --- | --- | --- |
| [ ] | Open **Change photo background** on the phone and tap **Take a live photo** | The browser asks for the camera. After allowing it, "Getting the background tool ready" shows once (about 3 MB the first time), then the live picture appears with the background already white and a dashed oval |
| [ ] | Stand in front of a busy background (shelves, a door) and move far, close, to the side | Tips change: "Move a little closer", "Move back a little", "Move your face into the oval", then "Looks good. Hold still." The front-camera preview is mirrored like a mirror |
| [ ] | Turn off the room light | "Find more light: face a window or a lamp." |
| [ ] | Change the colour to **Red** while the camera is on | The live background turns red at once |
| [ ] | Tick **3-second timer**, tap **Take photo** | Countdown 3, 2, 1, then the result: passport size, head and shoulders, red background, the photo the right way round (not mirrored). The camera light goes off |
| [ ] | Check the hair and shoulder edges at full size | No left-over patches of the old background; edges look natural |
| [ ] | Drag **Face size**, switch **Square** and **Whole photo**, change colours | Each change shows immediately |
| [ ] | **Download JPG** and open it in the phone's gallery | 413 × 531 px; no location in the photo details |
| [ ] | **Make it the exact size and KB** → enter 200 × 230 px, 20–50 KB → **Use these requirements** | The photo is already loaded in the photo card; preparing it passes every check |
| [ ] | **Switch camera** (phone) | The back camera opens; its preview is not mirrored |
| [ ] | Deny the camera permission, then reload and tap **Take a live photo** | "Camera access is blocked…" with a way forward (choose a photo) |
| [ ] | Choose a group photo | Warning that several people were found |
| [ ] | DevTools → Network during all of the above | Only `/vendor/mediapipe/…` files from this site; no requests to any other site |

## 3. PDF tools

| ✓ | Tool and file | Steps | Expected |
| --- | --- | --- | --- |
| [ ] | Merge · `document-5-pages.pdf` + `appendix-2-pages-letter.pdf` | Move the appendix up, merge | 7 pages, appendix first |
| [ ] | Split · `document-5-pages.pdf` | Ranges `1-2, 4-` | Two files (pages 1–2, 4–5) plus a ZIP of both |
| [ ] | Split · same | Range `9` | Message that 9 is beyond the last page; Split disabled |
| [ ] | Extract · same | Tick pages 2 and 5 | 2-page PDF: pages 2 and 5 |
| [ ] | Reorder/rotate/delete · same | Move page 3 earlier, rotate page 1, delete page 2 | Previews update; output has 4 pages in the new order |
| [ ] | Compress · `photos-album-large.pdf` | Recommended | ≈5.0 MB → ≈279 KB; "Images recompressed" shown |
| [ ] | Compress · `document-5-pages.pdf` | Recommended | Either a small reduction or "No reduction achieved" — never a false claim |
| [ ] | Compress · `scanned-certificate.pdf` | Maximum | Warning that text stops being selectable; much smaller file |
| [ ] | Images → PDF · `photo-portrait.jpg`, `photo-phone-rotated.jpg`, `webp-image.webp` | A4, Auto | Each image is shown on its page as it will print; the PDF has 3 pages; the phone photo is upright |
| [ ] | Sign PDF · `document-5-pages.pdf`, on a phone | Draw a signature with a finger, drag it onto a line, resize it from its corner, **Sign PDF** | The page scrolls when touched outside the signature; the downloaded PDF shows the signature where it was placed, in Adobe Reader and the phone's PDF viewer |
| [ ] | Sign PDF · a photo of a real signature on paper (in shade on one side) | **Photo**, then **Blue** | Only the ink remains, blue, cropped tightly; no grey patches from the shadow |
| [ ] | Sign PDF · a PDF with rotated pages (rotate one in Reorder pages first) | Put the signature on the rotated page | Upright on the rotated page, in the place it was put |
| [ ] | Sign PDF · a digitally signed PDF (e.g. from DigiLocker) | Open it | Warning that its digital signature will show as invalid |
| [ ] | ID card front & back · phone photos of both sides of a real card | Drag the crop corners to the card's edges on each side, **Real card size**, PDF | One A4 page, front above back; printed on A4 at 100% scale, each side measures 85.6 × 54 mm with a ruler |
| [ ] | ID card front & back · same | **Large**, JPG, **Black and white** | 1654 × 2339 px grey JPG; both sides as wide as the page margins |
| [ ] | Watermark · a phone photo of a real card | Type "Only for KYC at SBI", keep the date, **Download JPG** | Words and today's date tilted across the whole card, readable on both light and dark parts; the card's own details still readable; photo not turned sideways |
| [ ] | Watermark · a Hindi page with a Devanagari phrase, on a phone | Choose a Hindi quick phrase | The stamp shows proper Devanagari (joined letters, matras in place) |
| [ ] | Watermark · `document-5-pages.pdf` with one rotated page | **Burn it into the pages**, **Once, in the middle** | Every page has one stamp in the middle, rising to the right as seen, also on the rotated page; text can no longer be selected |
| [ ] | Watermark · a password-protected e-Aadhaar PDF | Open it | A note links to PDF to JPG; after converting there, watermarking the JPG works |
| [ ] | Page numbers · `document-5-pages.pdf` with one page rotated in Reorder pages | Bottom, Centre, "Page 1 of 5", **Add page numbers** | Every page has its number upright at the bottom centre as you see the page, also the rotated one; the numbers can be selected and searched in a PDF reader |
| [ ] | Page numbers · same | **Leave the first page without a number**, first number 1, Top, Right | Page 1 has none; page 2 says "Page 1 of 4" at the top right |
| [ ] | Unlock PDF · `password-protected.pdf` | Type `Test1234`, then `test1234` | "That password does not open …" first; then an unlocked copy that opens without a password in Adobe Reader and the phone's PDF viewer, with the same pages |
| [ ] | Unlock PDF · your own e-Aadhaar (optional) | Password as for PDF to JPG | The unlocked copy opens with no password; nothing in the Network panel. (The UIDAI digital signature on it shows as no longer valid, as the warning said.) |
| [ ] | Unlock PDF · a PDF that opens without a password but blocks printing or copying (many bank statements and e-tickets do) | Choose it | "Locked against printing, copying or editing", no password asked; **Remove restrictions** gives a copy that prints |
| [ ] | Add password to PDF · `document-5-pages.pdf` | Password `Sunrise#2026` twice, untick **Print it**, **Add password** | "Locked with AES-256". Adobe Reader, Chrome and the phone's viewer all ask for the password and open the file with it; Adobe Reader's Document Properties → Security shows printing not allowed |
| [ ] | Add password to PDF · same file, already protected | Choose the protected copy | A note says it is already locked and points to Unlock PDF |
| [ ] | ID card front & back · drop both photos on the home page | Choose **ID card front & back on one page** | The first photo is the front, the second the back |
| [ ] | Images → PDF · `certificate-scan-a4.jpg` + `large-photo-12mp.jpg` | Drag the second page onto the first (mouse, or the ⠿ grip with a finger); then rotate a page | Previews swap and show "Page 1 / Page 2"; rotation shows immediately; the PDF follows exactly what you see |
| [ ] | PDF → JPG/PNG · `document-5-pages.pdf` | Defaults (JPG, Standard) | 5 images of 1240 × 1754 px at 150 DPI, each downloadable, plus a ZIP named `document-5-pages-jpg.zip` |
| [ ] | PDF → JPG/PNG · `password-protected.pdf` | Type a wrong password, then `test1234` | "That password is not correct", then "opened with its password"; the image shows the page content |
| [ ] | PDF to text · `document-5-pages.pdf`, then a typed bank statement or e-ticket | **Get the text**, **Copy text**, paste in Notes; **Download .txt** | The words in reading order, one line per line of the page, "Page 1"… headings when the box is ticked; the .txt opens with the same text |
| [ ] | PDF to text · `scanned-certificate.pdf` | **Get the text** | "Little or no text found", with a link to Image to text (OCR) |
| [ ] | PDF to text · `password-protected.pdf` | Password `test1234` | Opens, and its text comes out |
| [ ] | PDF → JPG/PNG · `scanned-certificate.pdf` | JPG, size limit 200 KB | Image ≤ 200 KB, or a clear message that the limit could not be reached |
| [ ] | PDF → JPG/PNG · your own e-Aadhaar (optional) | Password = first 4 letters of your name in capitals + year of birth | Both pages of the card become images; nothing appears in the browser's network panel |

### Tools added in December 2026

These rows were written with the tools; their expected results are checked
automatically by `tests/e2e/new-image-tools.spec.ts`, `new-pdf-tools.spec.ts`,
`scan.spec.ts` and `ocr.spec.ts` with generated files. Confirm them by hand,
on a phone as well.

| ✓ | Tool · file | Do | Expected |
| --- | --- | --- | --- |
| [ ] | Change DPI · `photo-portrait.jpg` | **200**, **Set to 200 DPI** | "The pixels are exactly the same"; the download's properties (Preview → Inspector) show 200 DPI |
| [ ] | Black & white · `certificate-scan-a4.jpg`, then `scanned-certificate.pdf` | **Black and white**, **Darker** | Paper and shadows white, writing black; the PDF keeps its pages and is small |
| [ ] | Passport photo sheet · `photo-portrait.jpg` | Defaults (3.5 × 4.5 cm, 4 × 6 in), then A4 and **PDF** | 8 photos on a 1800 × 1200 px JPG at 300 DPI; the A4 PDF prints each photo at 35 × 45 mm at 100% |
| [ ] | Photo + signature · `photo-portrait.jpg` + `signature-scan.jpg` | Name, date, **Keep under a file size** 50 KB | One JPG under 50 KB, signature below the photo, name and date readable |
| [ ] | Split PDF by size · a large scanned PDF | **1 MB** | Parts in page order, each under 1 MB; a page bigger than the limit on its own is flagged with a link to Compress PDF |
| [ ] | Resize PDF · a PDF with mixed page sizes | **A4**, **1 cm**, **Cut off white edges first** | Every page A4, content centred and as large as fits |
| [ ] | Fill PDF form · a government form with fillable boxes, then a scanned form | Type in the boxes; add text, a tick and the date on the scan | Answers show in any PDF reader; **Lock the answers** makes them part of the page |
| [ ] | Mask Aadhaar · your own e-Aadhaar (optional) or `certificate-scan-a4.jpg` | Draw a box over the first 8 digits, **Hide and save** | The digits are covered; in the PDF they cannot be selected or found with search |
| [ ] | Scan to PDF · on a phone, 3 pages of a real document | **Take photo** for each, check the corners, **Clean** | Straight, white pages in order in one PDF; Chrome and Safari open the phone's camera app |
| [ ] | Image to text · a phone photo of a printed English page, then an Aadhaar card (English + Hindi) | **Read text** | Text close to the original; the first run downloads about 7–8.5 MB from this site only (Network panel) |

## 4. Photo & signature maker

Open `/tools/photo-signature`, enter the limits below, select **Use these
requirements**, then prepare the file.

| Limits entered | File | Expected result |
| --- | --- | --- |
| Photograph, exact 200 × 230 px, 20–50 KB | `photo-portrait.jpg` | 200 × 230 px, ≈24 KB, measurable checks pass |
| Signature, exact 140 × 60 px, max 20 KB | `signature-scan.jpg` | 140 × 60 px, ≈3 KB, pass |
| Signature, **minimum** 140 × 60 px, 30–49 KB | `signature-scan.jpg` | ≈45 KB, at least 140 × 60 px, pass |
| Left thumb impression, exact 240 × 240 px, 20–50 KB | `thumb-impression.jpg` | 240 × 240 px, ≈38 KB, pass |
| Handwritten declaration, exact 800 × 400 px, 50–100 KB | `handwritten-declaration.jpg` | 800 × 400 px, ≈86 KB, pass |
| Name "Certificate", file type **PDF**, max 500 KB | `scanned-certificate.pdf` (or `certificate-scan-a4.jpg`) | ≈227 KB PDF, pass, note that images were recompressed |

- [ ] **Download all as ZIP.** **Expected:** a ZIP holding the prepared file.
- [ ] Photograph: choose **Fit with border** and a grey colour.
  **Expected:** whole selection kept with a grey border, still 200 × 230.
- [ ] Signature: **Clean up scan**. **Expected:** greyscale, higher contrast.
- [ ] Certificate (PDF): choose two photos of pages. **Expected:** both
  appear as A4 page previews; reorder or rotate them before **Prepare PDF**;
  the PDF pages come out in that order.
- [ ] Replace a prepared file with another. **Expected:** the old result
  disappears; checklist returns to "Not prepared" until you prepare again.
- [ ] Enter min 60, max 50. **Expected:** "The minimum size is larger than
  the maximum." Fix it, **Use these requirements**, prepare a file.
- [ ] Signature 140 × 60 exact, 10–20 KB with `signature-plain-small.png`.
  **Expected:** "1 not met" — minimum size fails honestly (no padding, no
  enlarging for an exact size).
- [ ] Open an old link such as `/exam/ibps-crp-po-mt-xvi`. **Expected:** it
  lands on the photo & signature maker.

## 5. Error handling

| ✓ | File | Where | Expected message |
| --- | --- | --- | --- |
| [ ] | `not-really-an-image.jpg` | Any image tool | Not a JPEG, PNG or WebP image; renaming does not change format |
| [ ] | `iphone-photo.heic` | Any image tool | HEIC not supported, with the iPhone "Most Compatible" tip |
| [ ] | `empty-file.png` | Any image tool | File is empty (0 bytes) |
| [ ] | `damaged.png` | Any image tool | Could not be decoded / damaged |
| [ ] | `not-really-a.pdf` | Any PDF tool | Not a PDF |
| [ ] | `broken.pdf` | Any PDF tool | Damaged, with the "Print to PDF" tip |
| [ ] | `password-protected.pdf` (password `test1234`) | Any PDF tool except PDF → JPG/PNG | Password-protected or locked, with how to make an unlocked copy (PDF → JPG/PNG asks for the password instead) |
| [ ] | `photo-portrait.jpg` | Merge PDF | Rejected as not a PDF |

## 6. Accessibility and layout

- [ ] Keyboard only (Tab / Shift+Tab / Enter / Space / arrows): the skip
  link appears first; every control is reachable with a visible focus ring;
  the file picker opens with Enter or Space.
- [ ] Open the home page on a phone. **Expected:** the search box and the
  first tool tiles are on the first screen; the group chips (Compress,
  Convert, …) scroll sideways in one row and each shows only its tools.
- [ ] On a computer, click **Tools** in the header. **Expected:** a panel
  with six groups and every tool, Quick convert, Popular and (after opening
  a tool or two) Your recent tools. Escape closes it and puts focus back on
  the button; so does a click outside. Quick convert HEIC → JPG opens the
  HEIC to JPG page. Check it in dark too.
- [ ] Phone menu: each group folds open; Quick convert works; the menu
  scrolls when all groups are open, and the page does not scroll sideways.
- [ ] `/tools`: the group links jump to their sections, below the sticky
  header; the footer's group links do the same from any page.
- [ ] Press `/` on the home page. **Expected:** search box focused.
- [ ] Zoom the browser to 200%. **Expected:** nothing overlaps or is cut off.
- [ ] Scroll the home page slowly. **Expected:** the shield, cloud and
  signature in the picture beside "Made for every online form" drift a little; cards slide up as they
  appear. Turn on "Reduce motion" (macOS: Accessibility → Display; iPhone:
  Accessibility → Motion) and reload. **Expected:** everything stays still.
- [ ] Every tool page shows the green "Your file stays on this device"
  banner above the upload area.
- [ ] Phone: menu opens/closes; no sideways scrolling; crop box can be
  dragged with a finger.
- [ ] With a screen reader (VoiceOver: Cmd+F5 on macOS), prepare one
  document. **Expected:** progress, results and errors are announced.

### 6.1 Light and dark

- [ ] Set the device to dark (macOS: System Settings → Appearance; iPhone:
  Settings → Display & Brightness) and open the site. **Expected:** dark
  pages from the first moment, with **Auto** selected in the switch (header
  on a computer, menu and footer on a phone). Nothing is in Local Storage.
- [ ] Pick **Light** while the device is dark, then open another tool and
  reload. **Expected:** light on every page with no dark flash while
  loading. Pick **Dark** on a light device: same, the other way round.
- [ ] With Dark chosen, open a tool in a second tab and pick Light there.
  **Expected:** the first tab turns light too.
- [ ] In dark, look at: the home page pictures, a tool page's coloured
  header, a result with before/after previews, a PDF page preview (pages stay
  white), the Sign PDF signature pad, error and warning boxes.
  **Expected:** everything readable; no white boxes with white text; focus
  rings visible.
- [ ] On `/privacy`, **Forget theme choice**. **Expected:** "Forgotten. The
  site now follows your device."; the switch shows Auto.
- [ ] Hindi pages (`/hi`) in dark on a 360 px phone. **Expected:** the switch
  in the menu reads अपने-आप / हल्की / गहरी and fits.
