# Test fixtures

| File | What it is | Source and licence |
| --- | --- | --- |
| `portrait-astronaut.jpg` | 512 × 512 portrait with a busy background, for the photo background tool | NASA's official portrait of astronaut Eileen Collins, as shipped with scikit-image (`skimage/data/astronaut.png`, v0.25.2, SHA-256 `88431cd9…6cb5`), re-saved as JPEG. scikit-image describes it as "No known copyright restrictions, released into the public domain"; NASA photos are not copyrighted in the US. |
| `encrypted-pdf.ts` | A genuinely encrypted PDF made with Ghostscript | Generated for these tests |
| `locked-pdfs.ts` | PDFs locked by pypdf 6.21.1: a 40-bit RC4 password, and restrictions with no password to open | Generated for these tests (synthetic pages and a made-up name) |
| `jpeg.ts` | Small JPEG byte arrays | Generated for these tests |
| `pictures.ts` | 96 × 64 gradient as HEIC and AVIF (macOS `sips`), a two-page TIFF, a 24-bit BMP and a GIF (ImageMagick 7, `-strip`) | Generated for these tests from a synthetic gradient; no camera data |
