import { type ConvertibleFormat, type ImageFormat, detectFormat, isConvertibleFormat, isImageFormat, readBytes, unsupportedFormatHintDetail, FORMAT_LABELS } from "./detect";
import { ProcessingError, detail } from "./errors";
import { formatBytes } from "./format";
import { orientedSize, readImageMetadata } from "./image-metadata";
import { LIMITS } from "./limits";

/** The file the person chose, when it was a HEIC, AVIF, GIF, BMP, TIFF or SVG turned into a JPEG or PNG on this device. */
export interface ImageSource {
  /** The chosen file itself (to open another page of a TIFF). */
  file: File;
  format: ConvertibleFormat;
  name: string;
  /** Pages in the file (TIFF scans can have several), and the one used, counted from 0. */
  pages: number;
  page: number;
  /** The picture's own size. */
  width: number;
  height: number;
  /** True when it was made smaller to fit what a phone can hold. */
  scaled: boolean;
}

export interface InspectedImage {
  /** The file the tools work on: the chosen file, or the JPEG/PNG made from it (see `source`). */
  file: File;
  format: ImageFormat;
  /** Size as displayed (after EXIF orientation). */
  width: number;
  height: number;
  hasAlpha: boolean;
  orientation?: number;
  dpi?: { x: number; y: number };
  /** Size in bytes of the file the person chose. */
  size: number;
  source?: ImageSource;
}

export interface InspectOptions {
  verifyDecode?: boolean;
  /** Set to false where the original file itself is needed: other formats are then refused instead of converted. */
  convert?: boolean;
  /** For TIFF scans with several pages: which page to open, counted from 0. */
  page?: number;
}

/**
 * Validates a user-selected image before any processing: size limit, actual
 * format from bytes, header sanity, pixel limits and (in browsers) that it
 * can really be decoded.
 */
export async function inspectImageFile(file: File | null | undefined, options: InspectOptions = {}): Promise<InspectedImage> {
  if (!file) throw new ProcessingError("no-file");
  if (file.size === 0) throw new ProcessingError("corrupted", detail("fileEmpty", { name: file.name }));
  if (file.size > LIMITS.imageMaxBytes) {
    throw new ProcessingError("file-too-large", detail("imageTooLarge", { name: file.name, size: formatBytes(file.size), limit: formatBytes(LIMITS.imageMaxBytes) }));
  }
  const header = await readBytes(file, 512 * 1024);
  const format = detectFormat(header);
  if (isConvertibleFormat(format) && options.convert !== false) {
    // Loaded only when needed: it holds the TIFF reader and the drawing code.
    const { importImage } = await import("./import");
    const imported = await importImage(file, format, { page: options.page });
    const inner = await inspectImageFile(imported.file, { verifyDecode: false, convert: false });
    return {
      ...inner,
      hasAlpha: imported.hasAlpha,
      size: file.size,
      source: { file, format, name: file.name, pages: imported.pages, page: imported.page, width: imported.sourceWidth, height: imported.sourceHeight, scaled: imported.scaled },
    };
  }
  if (!isImageFormat(format)) {
    throw new ProcessingError(
      "unsupported-format",
      format === "unknown" ? detail("notAnImage", { name: file.name }) : detail("wrongImageFormat", { name: file.name, format: FORMAT_LABELS[format] }),
      { hint: unsupportedFormatHintDetail(format) },
    );
  }
  const meta = readImageMetadata(header) ?? readImageMetadata(await readBytes(file));
  if (!meta) throw new ProcessingError("corrupted", detail("imageHeaderDamaged", { name: file.name, format: FORMAT_LABELS[format] }));
  const { width, height } = orientedSize(meta);
  if (width * height > LIMITS.maxSourcePixels) throw new ProcessingError("too-many-pixels");

  if (options.verifyDecode !== false && typeof createImageBitmap === "function") {
    try {
      const probe = await createImageBitmap(file, { resizeWidth: 32, resizeHeight: 32, resizeQuality: "low" });
      probe.close();
    } catch (error) {
      throw new ProcessingError("corrupted", detail("imageUndecodable", { name: file.name }), { cause: error });
    }
  }
  return { file, format, width, height, hasAlpha: meta.hasAlpha, orientation: meta.orientation, dpi: meta.dpi, size: file.size };
}

export async function assertPdfFile(file: File | null | undefined): Promise<void> {
  if (!file) throw new ProcessingError("no-file");
  if (file.size === 0) throw new ProcessingError("corrupted", detail("fileEmpty", { name: file.name }));
  if (file.size > LIMITS.pdfMaxBytes) {
    throw new ProcessingError("file-too-large", detail("pdfTooLarge", { name: file.name, size: formatBytes(file.size), limit: formatBytes(LIMITS.pdfMaxBytes) }));
  }
  const format = detectFormat(await readBytes(file, 1024));
  if (format !== "pdf") {
    throw new ProcessingError("unsupported-format", detail("notAPdfFile", { name: file.name }), { hint: unsupportedFormatHintDetail(format) });
  }
}
