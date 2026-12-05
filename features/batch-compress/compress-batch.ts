import type { ImageFormat } from "@/lib/file-processing/detect";
import { type ProcessingError, throwIfAborted, toProcessingError } from "@/lib/file-processing/errors";
import { outputName } from "@/lib/file-processing/filenames";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import { ImageWorkerSession } from "@/lib/file-processing/image/processor";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import { removeImageDetails } from "@/lib/file-processing/metadata/image-details";

export const EXTENSIONS: Record<ImageFormat, string> = { jpeg: "jpg", png: "png", webp: "webp" };
const MIME: Record<ImageFormat, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/**
 * - met: compressed to the limit
 * - kept: already under the limit in the chosen format, so the picture is kept
 *   as it is (only its hidden details are removed)
 * - missed: the smallest result is still over the limit
 * - error: this photo could not be compressed; the others still were
 */
export type BatchStatus = "met" | "kept" | "missed" | "error";

export interface BatchItem {
  id: string;
  name: string;
  before: number;
  status: BatchStatus;
  blob?: Blob;
  outputName?: string;
  size?: number;
  width?: number;
  height?: number;
  /** Dimension scale used to reach the limit (1 = none). */
  scale?: number;
  error?: ProcessingError;
}

export interface BatchOptions {
  format: ImageFormat;
  maxBytes: number;
  allowResize: boolean;
}

/**
 * A photo already under the limit and in the chosen format is not saved again
 * (that could only lose quality); its location, camera and other details are
 * removed without touching the picture. Returns null when that is not possible.
 */
export async function keepAsItIs(image: InspectedImage, options: BatchOptions): Promise<Blob | null> {
  // A HEIC or TIFF opened as a JPEG or PNG is never sent as it is: forms do not take the original.
  if (image.source || image.format !== options.format || image.size > options.maxBytes) return null;
  const bytes = new Uint8Array(await image.file.arrayBuffer());
  const clean = removeImageDetails(bytes, image.format, image.orientation);
  if (!clean || clean.length > options.maxBytes) return null;
  const before = readImageMetadata(bytes);
  const after = readImageMetadata(clean);
  if (!after || after.width !== before?.width || after.height !== before.height) return null;
  return new Blob([clean as Uint8Array<ArrayBuffer>], { type: MIME[image.format] });
}

/**
 * Compresses each photo in turn with one image worker. A photo that fails is
 * reported and the rest carry on; cancelling stops the whole batch.
 */
export async function compressBatch(
  photos: readonly { id: string; image: InspectedImage }[],
  options: BatchOptions,
  { signal, onStart }: { signal?: AbortSignal; onStart?: (index: number, name: string) => void } = {},
): Promise<BatchItem[]> {
  const session = new ImageWorkerSession();
  const items: BatchItem[] = [];
  try {
    for (const [index, { id, image }] of photos.entries()) {
      throwIfAborted(signal);
      onStart?.(index, image.source?.name ?? image.file.name);
      const base = { id, name: image.source?.name ?? image.file.name, before: image.size, outputName: outputName(image.file.name, "compressed", EXTENSIONS[options.format]) };
      try {
        const kept = await keepAsItIs(image, options);
        if (kept) {
          items.push({ ...base, status: "kept", blob: kept, size: kept.size, width: image.width, height: image.height, scale: 1 });
          continue;
        }
        const result = await session.run(
          image.file,
          {
            kind: "target-size",
            transform: { rotation: 0, output: { width: image.width, height: image.height } },
            format: options.format,
            target: { maxBytes: options.maxBytes },
            allowResize: options.allowResize,
          },
          { signal },
        );
        items.push({
          ...base,
          status: result.status === "met" && result.size <= options.maxBytes ? "met" : "missed",
          blob: result.blob,
          size: result.size,
          width: result.width,
          height: result.height,
          scale: result.scale,
        });
      } catch (caught) {
        const error = toProcessingError(caught);
        if (error.code === "cancelled" || signal?.aborted) throw error;
        items.push({ ...base, outputName: undefined, status: "error", error });
      }
    }
    return items;
  } finally {
    session.dispose();
  }
}

/** Every file made, ready for one ZIP. */
export async function zipEntries(items: readonly BatchItem[]): Promise<{ name: string; data: Uint8Array }[]> {
  const made = items.filter((item) => item.blob && item.outputName);
  return Promise.all(made.map(async (item) => ({ name: item.outputName!, data: new Uint8Array(await item.blob!.arrayBuffer()) })));
}
