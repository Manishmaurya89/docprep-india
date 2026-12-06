import { type DetectedFormat, isConvertibleFormat, isImageFormat } from "@/lib/file-processing/detect";
import type { ToolSlug } from "./registry";

/**
 * Which tools to offer for files dropped on the home page. Formats come from
 * the files' bytes (lib/file-processing/detect.ts), never from their names.
 */
export type Suggestion =
  | { kind: "image" | "pdf"; count: number; tools: ToolSlug[]; oneAtATime: boolean }
  | { problem: "unsupported"; index: number; format: DetectedFormat }
  | { problem: "mixed" }
  | { problem: "empty" };

/** Most common jobs first. */
const ONE_IMAGE: ToolSlug[] = ["compress-image", "resize-image", "photo-background", "photo-signature", "clean-signature", "crop-rotate-image", "convert-image", "remove-metadata", "images-to-pdf", "id-card-front-back", "watermark", "batch-compress-images", "change-dpi", "black-and-white", "passport-photo-sheet", "join-photo-signature", "mask-aadhaar", "scan-to-pdf", "image-to-text"];
const ONE_PDF: ToolSlug[] = ["compress-pdf", "unlock-pdf", "sign-pdf", "watermark", "pdf-to-image", "pdf-to-text", "organize-pdf", "pdf-page-numbers", "remove-metadata", "protect-pdf", "split-pdf", "extract-pdf-pages", "merge-pdf", "split-pdf-by-size", "resize-pdf", "black-and-white", "mask-aadhaar", "fill-pdf", "image-to-text"];
/** Tools that take several files at once. Two photos are often the two sides of a card. */
const TWO_IMAGES: ToolSlug[] = ["id-card-front-back", "join-photo-signature", "images-to-pdf", "batch-compress-images"];
const MANY_IMAGES: ToolSlug[] = ["images-to-pdf", "batch-compress-images"];
const MANY_PDFS: ToolSlug[] = ["merge-pdf"];

/**
 * HEIC, TIFF and the like are opened as a JPEG or PNG, so every photo tool takes them, with Convert image
 * first. Remove hidden details needs the original file, so it is left out.
 */
function forOpenedFormats(tools: ToolSlug[]): ToolSlug[] {
  const rest = tools.filter((tool) => tool !== "remove-metadata" && tool !== "convert-image");
  return tools.includes("convert-image") ? ["convert-image", ...rest] : rest;
}

export function suggestTools(formats: readonly DetectedFormat[]): Suggestion {
  if (formats.length === 0) return { problem: "empty" };
  const unsupported = formats.findIndex((format) => format !== "pdf" && !isImageFormat(format) && !isConvertibleFormat(format));
  if (unsupported !== -1) return { problem: "unsupported", index: unsupported, format: formats[unsupported]! };
  const pdfs = formats.filter((format) => format === "pdf").length;
  if (pdfs > 0 && pdfs < formats.length) return { problem: "mixed" };
  const count = formats.length;
  if (pdfs) return { kind: "pdf", count, tools: count === 1 ? ONE_PDF : MANY_PDFS, oneAtATime: count > 1 };
  const tools = count === 1 ? ONE_IMAGE : count === 2 ? TWO_IMAGES : MANY_IMAGES;
  return { kind: "image", count, tools: formats.some(isConvertibleFormat) ? forOpenedFormats(tools) : tools, oneAtATime: count > 1 };
}
