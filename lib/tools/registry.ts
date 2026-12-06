/**
 * The catalogue of tools. Navigation, search, the home page and the privacy
 * page are all generated from this list, so adding a tool here — including
 * where it processes files — keeps every disclosure consistent.
 */
import { enUi } from "@/lib/i18n/en";

export type ToolCategory = "image" | "pdf";
/** What a tool is for, as shown in the menu, on the home page and on the tools page. */
export type ToolGroup = "compress" | "convert" | "edit-photos" | "forms-id" | "organize-pdf" | "sign-secure";
export const TOOL_GROUPS: readonly ToolGroup[] = ["compress", "convert", "edit-photos", "forms-id", "organize-pdf", "sign-secure"];
/** The icon shown for each group. */
export const GROUP_ICONS: Record<ToolGroup, ToolIcon> = {
  compress: "compress",
  convert: "convert",
  "edit-photos": "crop",
  "forms-id": "id-photo",
  "organize-pdf": "organize",
  "sign-secure": "protect-pdf",
};
export type ProcessingLocation = "local" | "server";
export type ToolIcon =
  | "resize"
  | "compress"
  | "crop"
  | "convert"
  | "id-photo"
  | "merge"
  | "split"
  | "extract"
  | "organize"
  | "images-pdf"
  | "pdf-image"
  | "photo-bg"
  | "pdf-compress"
  | "id-card"
  | "sign"
  | "clean-sign"
  | "page-numbers"
  | "remove-details"
  | "batch-compress"
  | "unlock-pdf"
  | "protect-pdf"
  | "pdf-text"
  | "dpi"
  | "split-size"
  | "resize-pdf"
  | "black-white"
  | "photo-sheet"
  | "photo-plus-sign"
  | "mask"
  | "fill-pdf"
  | "scan"
  | "ocr"
  | "watermark";

export interface ToolDefinition {
  slug: string;
  href: string;
  category: ToolCategory;
  group: ToolGroup;
  title: string;
  summary: string;
  keywords: string[];
  accepts: string[];
  /** Where file contents are processed. Shown on the tool page and the privacy page. */
  processing: ProcessingLocation;
  icon: ToolIcon;
}

export const CATEGORY_LABELS: Record<ToolCategory, string> = enUi.categories;

export type ToolSlug = keyof typeof enUi.tools;

/** Names and summaries come from the English dictionary (lib/i18n/en.ts), the single source for that text. */
const tool = (definition: Omit<ToolDefinition, "href" | "title" | "summary" | "slug"> & { slug: ToolSlug; href?: string }): ToolDefinition => ({
  href: `/tools/${definition.slug}`,
  title: enUi.tools[definition.slug].title,
  summary: enUi.tools[definition.slug].summary,
  ...definition,
});

/** Picture formats the image tools open: JPEG, PNG and WebP directly, the rest after turning them into one (lib/file-processing/import). */
const PICTURES = ["JPEG", "PNG", "WebP", "HEIC", "AVIF", "GIF", "BMP", "TIFF", "SVG"];

export const TOOLS: readonly ToolDefinition[] = [
  tool({
    slug: "photo-signature",
    group: "forms-id",
    category: "image",
    keywords: ["passport photo", "passport size", "signature", "thumb impression", "application photo", "kyc photo", "bank photo", "visa photo", "pan card photo", "custom preset", "200x230", "140x60", "kb range"],
    accepts: PICTURES,
    processing: "local",
    icon: "id-photo",
  }),
  tool({
    slug: "photo-background",
    group: "edit-photos",
    category: "image",
    keywords: [
      "photo background",
      "change background",
      "background change",
      "white background",
      "passport photo background",
      "passport size photo",
      "remove background",
      "red background",
      "blue background",
      "live photo",
      "camera",
      "selfie",
      "webcam",
      "kyc photo",
      "exam photo",
    ],
    accepts: [...PICTURES, "Camera"],
    processing: "local",
    icon: "photo-bg",
  }),
  tool({
    slug: "resize-image",
    group: "edit-photos",
    category: "image",
    keywords: ["resize", "dimensions", "pixels", "px", "width", "height", "scale", "photo size", "reduce resolution", "passport size", "visa"],
    accepts: PICTURES,
    processing: "local",
    icon: "resize",
  }),
  tool({
    slug: "compress-image",
    group: "compress",
    category: "image",
    keywords: ["compress", "reduce size", "kb", "mb", "20kb", "50kb", "100kb", "200kb", "file size", "smaller", "kyc", "upload limit"],
    accepts: PICTURES,
    processing: "local",
    icon: "compress",
  }),
  tool({
    slug: "crop-rotate-image",
    group: "edit-photos",
    category: "image",
    keywords: ["crop", "rotate", "flip", "trim", "aspect ratio", "square", "straighten", "id card", "sideways"],
    accepts: PICTURES,
    processing: "local",
    icon: "crop",
  }),
  tool({
    slug: "convert-image",
    group: "convert",
    category: "image",
    keywords: [
      "convert",
      "jpg to png",
      "png to jpg",
      "webp to jpg",
      "webp to png",
      "heic to jpg",
      "heic",
      "iphone photo",
      "avif to jpg",
      "gif to png",
      "bmp to jpg",
      "tiff to jpg",
      "tif",
      "svg to png",
      "jpeg",
      "format",
      "change type",
    ],
    accepts: PICTURES,
    processing: "local",
    icon: "convert",
  }),
  tool({
    slug: "compress-pdf",
    group: "compress",
    category: "pdf",
    keywords: ["compress pdf", "reduce pdf size", "pdf kb", "shrink pdf", "pdf under 200kb", "pdf under 1mb", "bank statement", "kyc", "admission", "upload limit"],
    accepts: ["PDF"],
    processing: "local",
    icon: "pdf-compress",
  }),
  tool({
    slug: "merge-pdf",
    group: "organize-pdf",
    category: "pdf",
    keywords: ["merge", "combine", "join pdf", "append", "certificates", "mark sheets", "admission", "scholarship", "claim documents"],
    accepts: ["PDF"],
    processing: "local",
    icon: "merge",
  }),
  tool({
    slug: "split-pdf",
    group: "organize-pdf",
    category: "pdf",
    keywords: ["split", "separate", "page range", "divide pdf"],
    accepts: ["PDF"],
    processing: "local",
    icon: "split",
  }),
  tool({
    slug: "extract-pdf-pages",
    group: "organize-pdf",
    category: "pdf",
    keywords: ["extract", "select pages", "save pages", "pick pages"],
    accepts: ["PDF"],
    processing: "local",
    icon: "extract",
  }),
  tool({
    slug: "organize-pdf",
    group: "organize-pdf",
    category: "pdf",
    keywords: ["reorder", "rotate pdf", "delete pages", "remove pages", "organize", "arrange", "preview pdf"],
    accepts: ["PDF"],
    processing: "local",
    icon: "organize",
  }),
  tool({
    slug: "images-to-pdf",
    group: "convert",
    category: "pdf",
    keywords: ["jpg to pdf", "image to pdf", "photo to pdf", "scan to pdf", "png to pdf", "kyc documents", "aadhaar", "pan card", "id card", "bills", "insurance claim", "front and back"],
    accepts: PICTURES,
    processing: "local",
    icon: "images-pdf",
  }),
  tool({
    slug: "id-card-front-back",
    group: "forms-id",
    category: "pdf",
    keywords: [
      "aadhaar front and back",
      "aadhaar both sides",
      "aadhaar print",
      "front and back on one page",
      "both sides",
      "id card",
      "pan card",
      "voter id",
      "driving licence",
      "ration card",
      "kyc",
      "photocopy",
      "xerox",
    ],
    accepts: PICTURES,
    processing: "local",
    icon: "id-card",
  }),
  tool({
    slug: "sign-pdf",
    group: "sign-secure",
    category: "pdf",
    keywords: [
      "sign pdf",
      "add signature to pdf",
      "signature on pdf",
      "put signature",
      "e-sign",
      "esign",
      "electronic signature",
      "fill and sign",
      "draw signature",
      "type signature",
      "sign document",
      "sign form",
      "self attested",
      "self attest",
    ],
    accepts: ["PDF"],
    processing: "local",
    icon: "sign",
  }),
  tool({
    slug: "watermark",
    group: "forms-id",
    category: "image",
    keywords: [
      "watermark",
      "add watermark",
      "watermark aadhaar",
      "watermark pdf",
      "watermark photo",
      "aadhaar copy",
      "only for kyc",
      "for kyc purpose only",
      "kyc",
      "pan card copy",
      "id proof copy",
      "self attested copy",
      "misuse",
      "stamp text",
    ],
    accepts: [...PICTURES, "PDF"],
    processing: "local",
    icon: "watermark",
  }),
  tool({
    slug: "clean-signature",
    group: "forms-id",
    category: "image",
    keywords: [
      "signature",
      "clean signature",
      "signature background",
      "remove signature background",
      "signature white background",
      "transparent signature",
      "signature png",
      "signature scan",
      "signature photo",
      "sign on paper",
    ],
    accepts: PICTURES,
    processing: "local",
    icon: "clean-sign",
  }),
  tool({
    slug: "pdf-page-numbers",
    group: "organize-pdf",
    category: "pdf",
    keywords: [
      "page numbers",
      "add page numbers",
      "number pages",
      "pdf page number",
      "page 1 of",
      "bates",
      "paginate",
      "footer",
      "header",
      "numbering",
    ],
    accepts: ["PDF"],
    processing: "local",
    icon: "page-numbers",
  }),
  tool({
    slug: "remove-metadata",
    group: "sign-secure",
    category: "image",
    keywords: [
      "remove metadata",
      "metadata",
      "exif",
      "remove exif",
      "exif remover",
      "strip exif",
      "remove location",
      "gps location photo",
      "photo location",
      "pdf metadata",
      "pdf author",
      "hidden details",
      "privacy",
    ],
    accepts: ["JPEG", "PNG", "WebP", "PDF"],
    processing: "local",
    icon: "remove-details",
  }),
  tool({
    slug: "batch-compress-images",
    group: "compress",
    category: "image",
    keywords: [
      "compress multiple images",
      "batch compress",
      "bulk compress",
      "compress many photos",
      "compress all photos",
      "multiple photos kb",
      "reduce size of many images",
      "documents upload",
      "zip",
      "50kb each",
    ],
    accepts: PICTURES,
    processing: "local",
    icon: "batch-compress",
  }),
  tool({
    slug: "unlock-pdf",
    group: "sign-secure",
    category: "pdf",
    keywords: [
      "unlock pdf",
      "remove pdf password",
      "pdf password remover",
      "decrypt pdf",
      "remove restrictions",
      "aadhaar pdf password",
      "e-aadhaar password",
      "bank statement password",
      "unprotect pdf",
      "unsecure pdf",
    ],
    accepts: ["PDF"],
    processing: "local",
    icon: "unlock-pdf",
  }),
  tool({
    slug: "protect-pdf",
    group: "sign-secure",
    category: "pdf",
    keywords: [
      "protect pdf",
      "add password to pdf",
      "lock pdf",
      "encrypt pdf",
      "password protect",
      "secure pdf",
      "aes 256",
      "restrict printing",
      "restrict copying",
    ],
    accepts: ["PDF"],
    processing: "local",
    icon: "protect-pdf",
  }),
  tool({
    slug: "pdf-to-text",
    group: "convert",
    category: "pdf",
    keywords: [
      "pdf to text",
      "pdf to txt",
      "copy text from pdf",
      "extract text",
      "pdf text",
      "get text from pdf",
      "convert pdf to text",
      "pdf to word text",
      "select text pdf",
      "bank statement text",
    ],
    accepts: ["PDF"],
    processing: "local",
    icon: "pdf-text",
  }),
  tool({
    slug: "change-dpi",
    group: "edit-photos",
    category: "image",
    keywords: [
      "change dpi",
      "dpi converter",
      "300 dpi",
      "200 dpi",
      "72 dpi",
      "set dpi",
      "image dpi",
      "photo dpi",
      "increase dpi",
      "dpi change online",
      "print size",
    ],
    accepts: PICTURES,
    processing: "local",
    icon: "dpi",
  }),
  tool({
    slug: "split-pdf-by-size",
    group: "organize-pdf",
    category: "pdf",
    keywords: [
      "split pdf by size",
      "pdf size limit",
      "split pdf into 2mb",
      "split large pdf",
      "pdf parts",
      "divide pdf by mb",
      "pdf under 2 mb",
      "upload limit",
      "reduce pdf size by splitting",
    ],
    accepts: ["PDF"],
    processing: "local",
    icon: "split-size",
  }),
  tool({
    slug: "resize-pdf",
    group: "organize-pdf",
    category: "pdf",
    keywords: [
      "resize pdf",
      "pdf to a4",
      "change pdf page size",
      "fit pdf to a4",
      "letter to a4",
      "a4 size pdf",
      "trim pdf margins",
      "crop pdf white space",
      "scale pdf pages",
      "pdf page size",
    ],
    accepts: ["PDF"],
    processing: "local",
    icon: "resize-pdf",
  }),
  tool({
    slug: "black-and-white",
    group: "edit-photos",
    category: "image",
    keywords: [
      "black and white",
      "black and white pdf",
      "grayscale",
      "greyscale",
      "convert to grayscale",
      "b&w",
      "photocopy look",
      "scan to black and white",
      "monochrome",
      "remove colour",
      "make document clear",
    ],
    accepts: [...PICTURES, "PDF"],
    processing: "local",
    icon: "black-white",
  }),
  tool({
    slug: "passport-photo-sheet",
    group: "forms-id",
    category: "image",
    keywords: [
      "passport photo",
      "passport size photo",
      "passport photo print",
      "4x6 passport photos",
      "8 passport photos",
      "photo sheet",
      "print passport photos",
      "35x45",
      "visa photo",
      "2x2 photo",
      "stamp size photo",
      "a4 passport photos",
    ],
    accepts: PICTURES,
    processing: "local",
    icon: "photo-sheet",
  }),
  tool({
    slug: "join-photo-signature",
    group: "forms-id",
    category: "image",
    keywords: [
      "photo and signature together",
      "join photo and signature",
      "photo with signature",
      "combine photo and signature",
      "photo signature in one image",
      "name and date on photo",
      "photo with name and date",
      "ssc photo",
      "single image photo signature",
    ],
    accepts: PICTURES,
    processing: "local",
    icon: "photo-plus-sign",
  }),
  tool({
    slug: "mask-aadhaar",
    group: "sign-secure",
    category: "image",
    keywords: [
      "mask aadhaar",
      "masked aadhaar",
      "hide aadhaar number",
      "black out",
      "redact",
      "redact pdf",
      "hide account number",
      "cover details",
      "blur aadhaar",
      "hide part of photo",
      "censor document",
      "e-aadhaar",
    ],
    accepts: [...PICTURES, "PDF"],
    processing: "local",
    icon: "mask",
  }),
  tool({
    slug: "fill-pdf",
    group: "forms-id",
    category: "pdf",
    keywords: [
      "fill pdf",
      "fill pdf form",
      "type on pdf",
      "add text to pdf",
      "write on pdf",
      "pdf form filler",
      "tick on pdf",
      "add date to pdf",
      "edit pdf text",
      "fillable pdf",
      "fill application form",
    ],
    accepts: ["PDF"],
    processing: "local",
    icon: "fill-pdf",
  }),
  tool({
    slug: "scan-to-pdf",
    group: "convert",
    category: "pdf",
    keywords: [
      "scan to pdf",
      "scanner",
      "document scanner",
      "scan document",
      "camera to pdf",
      "photo to pdf",
      "mobile scanner",
      "scan with phone",
      "straighten document",
      "cam scanner",
      "scan aadhaar",
      "scan certificate",
      "scan form",
    ],
    accepts: PICTURES,
    processing: "local",
    icon: "scan",
  }),
  tool({
    slug: "image-to-text",
    group: "convert",
    category: "image",
    keywords: [
      "ocr",
      "image to text",
      "photo to text",
      "picture to text",
      "jpg to text",
      "scanned pdf to text",
      "read text from image",
      "copy text from photo",
      "extract text",
      "hindi ocr",
      "text recognition",
      "scan to text",
    ],
    accepts: [...PICTURES, "PDF"],
    processing: "local",
    icon: "ocr",
  }),
  tool({
    slug: "pdf-to-image",
    group: "convert",
    category: "pdf",
    keywords: [
      "pdf to jpg",
      "pdf to jpeg",
      "pdf to png",
      "pdf to image",
      "pdf to photo",
      "convert pdf",
      "aadhaar pdf to jpg",
      "e-aadhaar",
      "password protected pdf",
      "certificate",
      "mark sheet",
      "pan card",
    ],
    accepts: ["PDF"],
    processing: "local",
    icon: "pdf-image",
  }),
];

export function getTool(slug: string): ToolDefinition {
  const found = TOOLS.find((t) => t.slug === slug);
  if (!found) throw new Error(`Unknown tool: ${slug}`);
  return found;
}

export function toolsByCategory(category: ToolCategory): ToolDefinition[] {
  return TOOLS.filter((t) => t.category === category);
}

/** A group's tools, in home-tile order (the most-used first). */
export function toolsByGroup(group: ToolGroup, tools: readonly ToolDefinition[] = homeTiles()): ToolDefinition[] {
  return tools.filter((t) => t.group === group);
}

/** Simple ranked search over titles, summaries and keywords. */
export function searchTools(query: string, tools: readonly ToolDefinition[] = TOOLS): ToolDefinition[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...tools];
  const scored = tools
    .map((t) => {
      const title = t.title.toLowerCase();
      const keywords = t.keywords.join(" ").toLowerCase();
      const summary = t.summary.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (title.includes(term)) score += 3;
        else if (keywords.includes(term)) score += 2;
        else if (summary.includes(term)) score += 1;
        else return { t, score: 0 };
      }
      return { t, score };
    })
    .filter((entry) => entry.score > 0);
  return scored.sort((a, b) => b.score - a.score).map((entry) => entry.t);
}

/** Order of the home-page tiles: the most-used jobs first. Tools missing from this list follow in registry order, so a new tool always appears. */
const TILE_ORDER: ToolSlug[] = [
  "compress-image",
  "batch-compress-images",
  "photo-background",
  "resize-image",
  "photo-signature",
  "clean-signature",
  "crop-rotate-image",
  "change-dpi",
  "black-and-white",
  "convert-image",
  "remove-metadata",
  "images-to-pdf",
  "scan-to-pdf",
  "id-card-front-back",
  "passport-photo-sheet",
  "join-photo-signature",
  "watermark",
  "mask-aadhaar",
  "pdf-to-image",
  "pdf-to-text",
  "image-to-text",
  "compress-pdf",
  "unlock-pdf",
  "protect-pdf",
  "sign-pdf",
  "fill-pdf",
  "merge-pdf",
  "split-pdf",
  "split-pdf-by-size",
  "resize-pdf",
  "organize-pdf",
  "pdf-page-numbers",
  "extract-pdf-pages",
];

/** Every editing tool (everything under /tools/), in tile order. */
export function homeTiles(): ToolDefinition[] {
  const rank = (tool: ToolDefinition) => {
    const index = TILE_ORDER.indexOf(tool.slug as ToolSlug);
    return index === -1 ? TILE_ORDER.length : index;
  };
  return TOOLS.filter((tool) => tool.href.startsWith("/tools/")).sort((a, b) => rank(a) - rank(b));
}
