import { type ConvertibleFormat, FORMAT_LABELS, readBytes } from "../detect";
import { type ErrorDetail, ProcessingError, detail } from "../errors";
import { baseName } from "../filenames";
import { context2d, domBackend, releaseCanvas } from "../image/canvas-backend";
import { LIMITS } from "../limits";
import { type Size, type TiffDirectory, downscaleRgba, fitWithin, hasTransparency, headerSize, svgDrawSize, svgNaturalSize, tiffPages } from "./geometry";

/**
 * Opens pictures the tools cannot work on directly (iPhone HEIC photos, AVIF,
 * GIF, BMP, TIFF scans and SVG drawings) by turning them into a JPEG or PNG,
 * here in the browser. Nothing is uploaded. HEIC and AVIF photos become a
 * high-quality JPEG (PNG if they have see-through parts); the others become
 * a PNG, which keeps every pixel.
 *
 * The new file carries no hidden details (camera, location, dates), as it is
 * drawn fresh from the pixels.
 */
export interface ImportedImage {
  file: File;
  /** Pages in the file (TIFF scans can have several); 1 for other formats. */
  pages: number;
  /** The page used, counted from 0. */
  page: number;
  /** The picture's own size (for SVG, the size it asks to be shown at). */
  sourceWidth: number;
  sourceHeight: number;
  /** True when the picture was made smaller to fit what a phone can hold. */
  scaled: boolean;
  /** True when some pixels are see-through (a canvas PNG always has an alpha channel, so its header cannot say). */
  hasAlpha: boolean;
}

/** JPEG quality for photos (HEIC, AVIF): high enough that the tools never work from a visibly worse copy. */
export const IMPORT_JPEG_QUALITY = 0.97;

type Drawable = { kind: "draw"; source: CanvasImageSource; width: number; height: number; close?: () => void } | { kind: "pixels"; data: Uint8Array | Uint8ClampedArray; width: number; height: number };

interface Decoded {
  picture: Drawable;
  /** Size the picture is drawn at (SVG only; others use their own size, shrunk to fit). */
  drawSize?: Size;
  pages?: number;
  page?: number;
}

function failed(file: File, format: ConvertibleFormat, hint: ErrorDetail | undefined, cause?: unknown): ProcessingError {
  if (cause instanceof ProcessingError) return cause;
  return new ProcessingError("corrupted", detail("imageConvertFailed", { name: file.name, format: FORMAT_LABELS[format] }), { hint, cause });
}

const HINTS: Partial<Record<ConvertibleFormat, ErrorDetail>> = {
  heic: detail("hintHeic"),
  avif: detail("hintAvifBrowser"),
  svg: detail("hintSvgDrawing"),
};

function checkPixels(width: number, height: number): void {
  if (width * height > LIMITS.maxSourcePixels) throw new ProcessingError("too-many-pixels");
}

async function nativeBitmap(file: Blob): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== "function") return null;
  try {
    return await createImageBitmap(file);
  } catch {
    return null;
  }
}

function bitmapPicture(bitmap: ImageBitmap): Drawable {
  return { kind: "draw", source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
}

async function decodeNative(file: File, format: "gif" | "bmp" | "avif"): Promise<Decoded> {
  if (format !== "avif") {
    const size = headerSize(format, await readBytes(file, 64));
    if (size) checkPixels(size.width, size.height);
  }
  const bitmap = await nativeBitmap(file);
  if (!bitmap) throw failed(file, format, HINTS[format]);
  checkPixels(bitmap.width, bitmap.height);
  return { picture: bitmapPicture(bitmap) };
}

async function decodeHeicFile(file: File): Promise<Decoded> {
  // Safari reads HEIC itself; everywhere else libheif does.
  const bitmap = await nativeBitmap(file);
  if (bitmap) {
    checkPixels(bitmap.width, bitmap.height);
    return { picture: bitmapPicture(bitmap) };
  }
  const { decodeHeic } = await import("./libheif");
  const result = await decodeHeic(new Uint8Array(await file.arrayBuffer()), LIMITS.maxSourcePixels);
  if (!result) throw failed(file, "heic", HINTS.heic);
  return { picture: { kind: "pixels", data: result.data.data, width: result.data.width, height: result.data.height } };
}

interface Utif {
  decode(buffer: ArrayBuffer): (TiffDirectory & { width?: number; height?: number })[];
  decodeImage(buffer: ArrayBuffer, directory: TiffDirectory, all: TiffDirectory[]): void;
  toRGBA8(directory: TiffDirectory): Uint8Array;
}

async function decodeTiff(file: File, page: number): Promise<Decoded> {
  const mod = (await import("utif")) as unknown as { default?: Utif } & Utif;
  const utif: Utif = mod.default ?? mod;
  const buffer = await file.arrayBuffer();
  const directories = utif.decode(buffer);
  const pages = tiffPages(directories);
  const index = Math.min(Math.max(0, Math.floor(page)), pages.length - 1);
  const directory = pages[index];
  if (!directory) throw failed(file, "tiff", undefined);
  const width = directory.t256![0]!;
  const height = directory.t257![0]!;
  checkPixels(width, height);
  utif.decodeImage(buffer, directory, directories);
  const data = utif.toRGBA8(directory);
  if (data.length < width * height * 4) throw failed(file, "tiff", undefined);
  return { picture: { kind: "pixels", data, width, height }, pages: pages.length, page: index };
}

async function decodeSvg(file: File): Promise<Decoded> {
  const text = await file.text();
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  if (root.localName !== "svg" || doc.getElementsByTagName("parsererror").length > 0) throw failed(file, "svg", HINTS.svg);
  const natural = svgNaturalSize({ width: root.getAttribute("width"), height: root.getAttribute("height"), viewBox: root.getAttribute("viewBox") });
  const drawSize = svgDrawSize(natural, LIMITS.maxCanvasPixels, LIMITS.maxOutputSide);
  // Give the drawing a fixed pixel size (keeping its shape through a viewBox), so every browser draws it sharply at that size.
  if (!root.getAttribute("viewBox")) root.setAttribute("viewBox", `0 0 ${natural.width} ${natural.height}`);
  root.setAttribute("width", String(drawSize.width));
  root.setAttribute("height", String(drawSize.height));
  const blob = new Blob([new XMLSerializer().serializeToString(doc)], { type: "image/svg+xml" });
  // An SVG shown as a picture cannot run scripts or fetch anything; links to other files are simply left blank.
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(drawSize.width, drawSize.height);
    img.src = url;
    await img.decode();
    return { picture: { kind: "draw", source: img, width: natural.width, height: natural.height }, drawSize };
  } catch (error) {
    throw failed(file, "svg", HINTS.svg, error);
  } finally {
    // The decoded picture stays usable for drawing after the address is released.
    URL.revokeObjectURL(url);
  }
}

function decode(file: File, format: ConvertibleFormat, page: number): Promise<Decoded> {
  switch (format) {
    case "heic":
      return decodeHeicFile(file);
    case "tiff":
      return decodeTiff(file, page);
    case "svg":
      return decodeSvg(file);
    default:
      return decodeNative(file, format);
  }
}

export async function importImage(file: File, format: ConvertibleFormat, options: { page?: number } = {}): Promise<ImportedImage> {
  let decoded: Decoded;
  try {
    decoded = await decode(file, format, options.page ?? 0);
  } catch (error) {
    if (error instanceof RangeError) throw new ProcessingError("out-of-memory", undefined, { cause: error });
    throw failed(file, format, HINTS[format], error);
  }
  const { picture } = decoded;
  const target = decoded.drawSize ?? fitWithin(picture.width, picture.height, LIMITS.maxCanvasPixels, LIMITS.maxOutputSide);
  const canvas = domBackend.create(target.width, target.height);
  try {
    const ctx = context2d(canvas);
    let transparent: boolean;
    if (picture.kind === "pixels") {
      const pixels =
        target.width === picture.width && target.height === picture.height
          ? new Uint8ClampedArray(picture.data.buffer as ArrayBuffer, picture.data.byteOffset, picture.width * picture.height * 4)
          : downscaleRgba(picture.data, picture.width, picture.height, target.width, target.height);
      transparent = hasTransparency(pixels);
      ctx.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, target.width, target.height), 0, 0);
    } else {
      ctx.drawImage(picture.source, 0, 0, target.width, target.height);
      transparent = hasTransparency(ctx.getImageData(0, 0, target.width, target.height).data);
    }
    const asJpeg = !transparent && (format === "heic" || format === "avif");
    const type = asJpeg ? "image/jpeg" : "image/png";
    const blob = await domBackend.toBlob(canvas, type, asJpeg ? IMPORT_JPEG_QUALITY : undefined);
    const name = `${baseName(file.name)}.${asJpeg ? "jpg" : "png"}`;
    const scaled = decoded.drawSize ? false : target.width !== picture.width || target.height !== picture.height;
    return {
      file: new File([blob], name, { type, lastModified: file.lastModified }),
      pages: decoded.pages ?? 1,
      page: decoded.page ?? 0,
      sourceWidth: Math.round(picture.width),
      sourceHeight: Math.round(picture.height),
      scaled,
      hasAlpha: transparent,
    };
  } catch (error) {
    if (error instanceof ProcessingError) throw error;
    if (error instanceof RangeError) throw new ProcessingError("out-of-memory", undefined, { cause: error });
    // Safari will not hand back the pixels of some SVG drawings (those with embedded web content).
    throw failed(file, format, HINTS[format], error);
  } finally {
    if (picture.kind === "draw") picture.close?.();
    releaseCanvas(canvas);
  }
}
