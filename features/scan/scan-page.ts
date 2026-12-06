import { detectFormat } from "@/lib/file-processing/detect";
import { ProcessingError, detail, throwIfAborted } from "@/lib/file-processing/errors";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import type { Rotation } from "@/lib/file-processing/image/geometry";
import { createScaledBitmap } from "@/lib/file-processing/image/render";
import { brightness, toBlackAndWhite, whitenPaper } from "@/lib/file-processing/image/tone";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import type { PdfImageInput } from "@/lib/file-processing/pdf/operations";
import { DEFAULT_QUAD, type Quad, findPaper, straighten, straightenedSize } from "@/lib/file-processing/scan/quad";

export type ScanLook = "photo" | "clean" | "grey" | "bw";

/** The paper is looked for in a small copy: quick, and enough to find its corners. */
const FIND_SIDE = 480;
/** The photo is read at most this big, and the straight page made at most this big (about 240 DPI on A4). */
const FULL_SIZE = { source: 2800, page: 2400, quality: 0.85 };
/** Small and quick: for the page thumbnails, redrawn as corners move. */
const PREVIEW_SIZE = { source: 1000, page: 480, quality: 0.8 };

function pixelsOf(bitmap: ImageBitmap): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  try {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new ProcessingError("out-of-memory", detail("noDrawingSurface"));
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** Where the sheet of paper is in the photo, or corners just inside its edges when none stands out. */
export async function findPageCorners(image: InspectedImage): Promise<{ quad: Quad; found: boolean }> {
  const fit = Math.min(1, FIND_SIDE / Math.max(image.width, image.height));
  const bitmap = await createScaledBitmap(image.file, { width: image.width * fit, height: image.height * fit });
  try {
    const pixels = pixelsOf(bitmap);
    const quad = findPaper(brightness(pixels.data, pixels.width, pixels.height), pixels.width, pixels.height);
    return quad ? { quad, found: true } : { quad: DEFAULT_QUAD, found: false };
  } finally {
    bitmap.close();
  }
}

/** The page inside the corners, straightened, turned and given the chosen look, as a JPEG for the PDF. */
export async function scanPage(image: InspectedImage, quad: Quad, rotation: Rotation, look: ScanLook, signal?: AbortSignal, sizes = FULL_SIZE): Promise<PdfImageInput> {
  const fit = Math.min(1, sizes.source / Math.max(image.width, image.height));
  const bitmap = await createScaledBitmap(image.file, { width: image.width * fit, height: image.height * fit });
  let source: ImageData;
  try {
    source = pixelsOf(bitmap);
  } finally {
    bitmap.close();
  }
  throwIfAborted(signal);
  const size = straightenedSize(quad, source.width, source.height, sizes.page);
  const page = straighten(source.data, source.width, source.height, quad, size.width, size.height);
  if (look === "clean") whitenPaper(page, size.width, size.height, false);
  else if (look === "grey") whitenPaper(page, size.width, size.height, true);
  else if (look === "bw") toBlackAndWhite(page, size.width, size.height);
  throwIfAborted(signal);

  const flat = document.createElement("canvas");
  flat.width = size.width;
  flat.height = size.height;
  const turned = rotation % 180 === 0 ? size : { width: size.height, height: size.width };
  const canvas = document.createElement("canvas");
  canvas.width = turned.width;
  canvas.height = turned.height;
  try {
    const flatCtx = flat.getContext("2d");
    const ctx = canvas.getContext("2d");
    if (!flatCtx || !ctx) throw new ProcessingError("out-of-memory", detail("noDrawingSurface"));
    flatCtx.putImageData(new ImageData(page, size.width, size.height), 0, 0);
    ctx.translate(turned.width / 2, turned.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(flat, -size.width / 2, -size.height / 2);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", look === "bw" ? 0.8 : sizes.quality));
    if (!blob) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const meta = readImageMetadata(bytes);
    if (detectFormat(bytes) !== "jpeg" || meta?.width !== turned.width || meta.height !== turned.height) {
      throw new ProcessingError("encode-unsupported", detail("outputUnverifiable"));
    }
    return { bytes, format: "jpeg", width: turned.width, height: turned.height };
  } finally {
    flat.width = 0;
    flat.height = 0;
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** A small copy of the scanned page, upright (the page list turns it): what the PDF page will look like. */
export async function previewScan(image: InspectedImage, quad: Quad, look: ScanLook, signal?: AbortSignal): Promise<{ blob: Blob; width: number; height: number }> {
  const page = await scanPage(image, quad, 0, look, signal, PREVIEW_SIZE);
  return { blob: new Blob([page.bytes as BlobPart], { type: "image/jpeg" }), width: page.width, height: page.height };
}

/** Changes whenever the preview of a page would. */
export function previewKey(quad: Quad, look: ScanLook): string {
  return `${quad.map((point) => `${point.x.toFixed(4)},${point.y.toFixed(4)}`).join(";")}|${look}`;
}
