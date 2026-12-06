import { type InkColor, signatureFromPhoto } from "@/features/sign-pdf/signature-image";
import { detectFormat } from "@/lib/file-processing/detect";
import { ProcessingError, detail, throwIfAborted } from "@/lib/file-processing/errors";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import { type SearchStatus, searchForTargetSize } from "@/lib/file-processing/image/quality-search";
import { createScaledBitmap } from "@/lib/file-processing/image/render";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import { type JoinArrangement, layoutJoin } from "@/lib/file-processing/join-layout";

/** Width of the photo in the result: sharp on screen and on paper, small enough for upload forms. */
const PHOTO_WIDTH = 600;
const SIGNATURE_MAX_SIDE = 1600;
const QUALITY = 0.92;
/** Fonts already on the device, with Devanagari for Hindi names. Nothing is downloaded. */
const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Devanagari", "Nirmala UI", "Kohinoor Devanagari", "Mangal", sans-serif';

export interface JoinOptions {
  arrangement: JoinArrangement;
  /** Lines under the photo (name, date); empty lines are left out. */
  lines: string[];
  /** Turn the signature photo into clean ink on white, in this colour; null keeps it as it is. */
  cleanInk: InkColor | null;
  /** Keep the JPG at or under this many bytes, by lowering quality and then size. */
  maxBytes: number | null;
}

export interface JoinedImage {
  blob: Blob;
  width: number;
  height: number;
  /** Whether the size limit was met; null when there was none. */
  status: SearchStatus | null;
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new ProcessingError("out-of-memory", detail("encodeOutOfMemory")))), "image/jpeg", quality),
  );
}

function scaled(source: HTMLCanvasElement, scale: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** The photo and signature on one white JPG, with a thin frame around each. */
export async function joinPhotoSignature(photo: InspectedImage, signature: InspectedImage, options: JoinOptions, signal?: AbortSignal): Promise<JoinedImage> {
  const lines = options.lines.map((line) => line.trim()).filter(Boolean);
  const width = Math.min(PHOTO_WIDTH, photo.width);
  const photoBitmap = await createScaledBitmap(photo.file, { width, height: Math.max(1, Math.round((width * photo.height) / photo.width)) });
  let signatureBitmap: ImageBitmap | null = null;
  const canvas = document.createElement("canvas");
  try {
    if (options.cleanInk) {
      const clean = await signatureFromPhoto(signature, options.cleanInk);
      signatureBitmap = await createImageBitmap(clean.blob);
    } else {
      const fit = Math.min(1, SIGNATURE_MAX_SIDE / Math.max(signature.width, signature.height));
      signatureBitmap = await createScaledBitmap(signature.file, { width: signature.width * fit, height: signature.height * fit });
    }
    throwIfAborted(signal);
    const layout = layoutJoin(photoBitmap, signatureBitmap, { arrangement: options.arrangement, lines: lines.length, width });
    canvas.width = layout.width;
    canvas.height = layout.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const { photo: p, signatureBox: box, signature: s } = layout;
    ctx.drawImage(photoBitmap, p.x, p.y, p.width, p.height);
    ctx.drawImage(signatureBitmap, s.x, s.y, s.width, s.height);
    ctx.strokeStyle = "#9ca3af";
    ctx.lineWidth = 1;
    ctx.strokeRect(p.x - 0.5, p.y - 0.5, p.width + 1, p.height + 1);
    ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1);
    ctx.fillStyle = "#111827";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    lines.forEach((line, index) => {
      const place = layout.lines[index]!;
      ctx.font = `600 ${place.size}px ${FONT_FAMILY}`;
      // Long names are made smaller to fit under the photo.
      const measured = ctx.measureText(line).width;
      if (measured > p.width) ctx.font = `600 ${Math.max(6, Math.floor((place.size * p.width) / measured))}px ${FONT_FAMILY}`;
      ctx.fillText(line, place.x, place.y);
    });
    throwIfAborted(signal);

    let blob: Blob;
    let status: SearchStatus | null = null;
    if (options.maxBytes) {
      const search = await searchForTargetSize<Blob>(
        async (quality, scale) => {
          const source = scale < 1 ? scaled(canvas, scale) : canvas;
          try {
            const out = await toJpeg(source, quality);
            return { size: out.size, data: out };
          } finally {
            if (source !== canvas) {
              source.width = 0;
              source.height = 0;
            }
          }
        },
        { target: { maxBytes: options.maxBytes }, allowResize: true, minScale: 0.3, maxQuality: QUALITY, signal },
      );
      blob = search.best.data;
      status = search.status;
    } else {
      blob = await toJpeg(canvas, QUALITY);
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const meta = readImageMetadata(bytes);
    if (detectFormat(bytes) !== "jpeg" || !meta) throw new ProcessingError("encode-unsupported", detail("outputUnverifiable"));
    return { blob: new Blob([bytes], { type: "image/jpeg" }), width: meta.width, height: meta.height, status };
  } finally {
    photoBitmap.close();
    signatureBitmap?.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}
