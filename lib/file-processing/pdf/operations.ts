import {
  LineCapStyle,
  PDFArray,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFName,
  type PDFObject,
  PDFOptionList,
  PDFRadioGroup,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFTextField,
  StandardFonts,
  degrees,
  rgb,
} from "pdf-lib";
import { detectFormat } from "../detect";
import { ProcessingError, detail, throwIfAborted, toProcessingError } from "../errors";
import { LIMITS } from "../limits";
import { type FoundDetail, findImageDetails, removeImageDetails } from "../metadata/image-details";
import { declaresEncryption } from "./encryption";
import { type PageLayoutOptions, layoutImagePage } from "./page-layout";
import { FILL_COLORS, type FillItem, MARK_PATHS, MARK_PEN, fieldLabel, isWinAnsi, markOrigin, picturePlacement, rectOnShownPage, textLineOrigin } from "./fill-layout";
import { type PageNumberOptions, numberFontSize, numberOrigin, numberPages } from "./page-numbers";
import { type PageRange, formatRange, rangePageCount } from "./page-ranges";
import { type LabelBox, type WatermarkOptions, layoutWatermark } from "../watermark/layout";
import { type PageFrame, type SignatureSpot, imagePlacement, normalizeRotation, shownSize, toUserSpace } from "./sign-layout";

/**
 * PDF operations built on pdf-lib. All functions take and return bytes so they
 * run identically in the browser and in Node unit tests. Every output is
 * re-parsed and its page count checked before it is returned.
 */

export interface PdfOutput {
  bytes: Uint8Array;
  pageCount: number;
}

export type PageRotation = 0 | 90 | 180 | 270;

const SAVE_OPTIONS = { useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false } as const;

/** `name` is the file name shown in messages; without it they say "This file". */
export function assertPdfBytes(bytes: Uint8Array, name?: string): void {
  if (bytes.length === 0) throw new ProcessingError("corrupted", detail("pdfBytesEmpty", { name }));
  if (bytes.length > LIMITS.pdfMaxBytes) throw new ProcessingError("file-too-large");
  if (detectFormat(bytes.subarray(0, 1024)) !== "pdf") {
    throw new ProcessingError("unsupported-format", detail("notAPdf", { name }), { hint: detail("hintNoPdfHeader") });
  }
}

export async function loadPdf(bytes: Uint8Array, name?: string): Promise<PDFDocument> {
  assertPdfBytes(bytes, name);
  if (declaresEncryption(bytes)) {
    throw new ProcessingError("pdf-encrypted", detail("pdfLocked", { name }));
  }
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: false });
  } catch (error) {
    const mapped = toProcessingError(error);
    if (mapped.code === "pdf-encrypted" || mapped.code === "out-of-memory") throw mapped;
    throw new ProcessingError("pdf-malformed", detail("pdfUnreadable", { name }), { cause: error });
  }
  let count: number;
  try {
    count = doc.getPageCount();
  } catch (error) {
    throw new ProcessingError("pdf-malformed", detail("pdfDamagedPages", { name }), { cause: error });
  }
  if (count === 0) throw new ProcessingError("pdf-malformed", detail("pdfNoPages", { name }));
  return doc;
}

export async function getPdfPageCount(bytes: Uint8Array): Promise<number> {
  return (await loadPdf(bytes)).getPageCount();
}

async function saveVerified(doc: PDFDocument, expectedPages: number): Promise<PdfOutput> {
  if (expectedPages === 0) throw new ProcessingError("pdf-empty");
  const bytes = await doc.save(SAVE_OPTIONS);
  const check = await PDFDocument.load(bytes, { updateMetadata: false });
  const pageCount = check.getPageCount();
  if (pageCount !== expectedPages) {
    throw new ProcessingError("unknown", detail("outputPageMismatch", { actual: pageCount, expected: expectedPages }));
  }
  return { bytes, pageCount };
}

function newDocument(): Promise<PDFDocument> {
  // updateMetadata:false avoids stamping creation dates or a producer string.
  return PDFDocument.create({ updateMetadata: false });
}

export interface ProgressOptions {
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

export async function mergePdfs(
  inputs: { name: string; bytes: Uint8Array }[],
  options: ProgressOptions = {},
): Promise<PdfOutput> {
  if (inputs.length < 2) throw new ProcessingError("no-file", detail("mergeNeedsTwo"));
  if (inputs.length > LIMITS.maxBatchFiles) throw new ProcessingError("too-many-files");
  const total = inputs.reduce((sum, input) => sum + input.bytes.length, 0);
  if (total > LIMITS.pdfBatchMaxBytes) {
    throw new ProcessingError("file-too-large", detail("mergeTooLarge"));
  }
  const output = await newDocument();
  let pages = 0;
  for (let i = 0; i < inputs.length; i++) {
    throwIfAborted(options.signal);
    const input = inputs[i]!;
    const source = await loadPdf(input.bytes, input.name);
    const copied = await output.copyPages(source, source.getPageIndices());
    for (const page of copied) output.addPage(page);
    pages += copied.length;
    options.onProgress?.(i + 1, inputs.length);
  }
  return saveVerified(output, pages);
}

export async function extractPages(bytes: Uint8Array, indices: number[]): Promise<PdfOutput> {
  const source = await loadPdf(bytes);
  const count = source.getPageCount();
  if (indices.length === 0) throw new ProcessingError("pdf-empty", detail("selectOnePage"));
  for (const index of indices) {
    if (!Number.isInteger(index) || index < 0 || index >= count) {
      throw new ProcessingError("page-range", detail("pageMissingOfCount", { page: index + 1, count }));
    }
  }
  const output = await newDocument();
  const copied = await output.copyPages(source, indices);
  for (const page of copied) output.addPage(page);
  return saveVerified(output, indices.length);
}

export interface SplitPart extends PdfOutput {
  range: PageRange;
  label: string;
}

export async function splitPdf(bytes: Uint8Array, ranges: PageRange[], options: ProgressOptions = {}): Promise<SplitPart[]> {
  const source = await loadPdf(bytes);
  const count = source.getPageCount();
  if (ranges.length === 0) throw new ProcessingError("page-range", detail("enterOneRange"));
  if (ranges.length > 500) throw new ProcessingError("too-many-files", detail("tooManyParts"));
  const parts: SplitPart[] = [];
  for (let i = 0; i < ranges.length; i++) {
    throwIfAborted(options.signal);
    const range = ranges[i]!;
    if (range.start < 1 || range.end > count || range.start > range.end) {
      throw new ProcessingError("page-range", detail("rangeOutside", { range: formatRange(range), count }));
    }
    const output = await newDocument();
    const indices = Array.from({ length: rangePageCount(range) }, (_, k) => range.start - 1 + k);
    const copied = await output.copyPages(source, indices);
    for (const page of copied) output.addPage(page);
    parts.push({ ...(await saveVerified(output, indices.length)), range, label: formatRange(range) });
    options.onProgress?.(i + 1, ranges.length);
  }
  return parts;
}

export interface SizedPart extends SplitPart {
  /** One page on its own is already bigger than the limit. */
  overLimit: boolean;
}

/**
 * Cuts a PDF, in page order, into as few parts as it can, each at most
 * `maxBytes` (for upload forms with a size limit). Each part is made as long as
 * it can be: lengths are tried by doubling, then narrowed by halving. A page
 * that is too big on its own becomes a part by itself, marked `overLimit`.
 */
export async function splitPdfBySize(bytes: Uint8Array, maxBytes: number, options: ProgressOptions = {}): Promise<SizedPart[]> {
  if (!(maxBytes >= 1)) throw new ProcessingError("invalid-option", detail("sizeLimitNeeded"));
  const source = await loadPdf(bytes);
  const count = source.getPageCount();
  const build = async (start: number, pages: number) => {
    const output = await newDocument();
    const copied = await output.copyPages(source, Array.from({ length: pages }, (_, k) => start + k));
    for (const page of copied) output.addPage(page);
    return output;
  };
  const fitsIn = async (start: number, pages: number) => {
    throwIfAborted(options.signal);
    return (await (await build(start, pages)).save(SAVE_OPTIONS)).length <= maxBytes;
  };
  const parts: SizedPart[] = [];
  let start = 0;
  while (start < count) {
    const left = count - start;
    let fits = 0;
    let tooMany = left + 1;
    for (let tryPages = 1; tryPages < tooMany; ) {
      if (await fitsIn(start, tryPages)) {
        fits = tryPages;
        if (tryPages === left) break;
        tryPages = Math.min(left, tryPages * 2);
      } else {
        tooMany = tryPages;
      }
    }
    while (tooMany - fits > 1 && fits < left) {
      const middle = Math.floor((fits + tooMany) / 2);
      if (await fitsIn(start, middle)) fits = middle;
      else tooMany = middle;
    }
    const pages = Math.max(1, fits);
    const range = { start: start + 1, end: start + pages };
    parts.push({ ...(await saveVerified(await build(start, pages), pages)), range, label: formatRange(range), overLimit: fits === 0 });
    if (parts.length > 500) throw new ProcessingError("too-many-files", detail("tooManyParts"));
    start += pages;
    options.onProgress?.(start, count);
  }
  return parts;
}

export interface OrganizedPage {
  /** 0-based index in the source document. */
  sourceIndex: number;
  /** Additional clockwise rotation applied on top of the page's existing rotation. */
  rotation: PageRotation;
}

/** Reorders, rotates and drops pages. Pages not listed are deleted. */
export async function organizePdf(bytes: Uint8Array, pages: OrganizedPage[]): Promise<PdfOutput> {
  if (pages.length === 0) throw new ProcessingError("pdf-empty", detail("removedEveryPage"));
  const source = await loadPdf(bytes);
  const count = source.getPageCount();
  for (const { sourceIndex } of pages) {
    if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex >= count) {
      throw new ProcessingError("page-range", detail("pageMissing", { page: sourceIndex + 1 }));
    }
  }
  const output = await newDocument();
  const copied = await output.copyPages(
    source,
    pages.map((page) => page.sourceIndex),
  );
  copied.forEach((page, i) => {
    const extra = pages[i]!.rotation;
    if (extra !== 0) page.setRotation(degrees((page.getRotation().angle + extra) % 360));
    output.addPage(page);
  });
  return saveVerified(output, pages.length);
}

export interface PdfImageInput {
  bytes: Uint8Array;
  format: "jpeg" | "png";
  /** Pixel size (upright). */
  width: number;
  height: number;
}

export type { PdfOrientation, PdfPageSize } from "./page-layout";

export interface ImagesToPdfOptions extends ProgressOptions, PageLayoutOptions {}

/** Images must already be upright JPEG or PNG (the UI normalises EXIF rotation and WebP). */
export async function imagesToPdf(images: PdfImageInput[], options: ImagesToPdfOptions): Promise<PdfOutput> {
  if (images.length === 0) throw new ProcessingError("no-file", detail("addOneImage"));
  if (images.length > LIMITS.maxBatchFiles) throw new ProcessingError("too-many-files");
  const output = await newDocument();
  for (let i = 0; i < images.length; i++) {
    throwIfAborted(options.signal);
    const image = images[i]!;
    const embedded =
      image.format === "jpeg" ? await output.embedJpg(image.bytes) : await output.embedPng(image.bytes);
    const layout = layoutImagePage(image.width, image.height, options);
    const page = output.addPage([layout.pageWidth, layout.pageHeight]);
    page.drawImage(embedded, { x: layout.x, y: layout.y, width: layout.drawWidth, height: layout.drawHeight });
    options.onProgress?.(i + 1, images.length);
  }
  return saveVerified(output, images.length);
}

/**
 * Draws several images on one page at given places (points from the page's
 * top-left corner), e.g. both sides of an ID card. Images must be upright
 * JPEG or PNG.
 */
export async function imagesOnOnePage(
  images: (PdfImageInput & { rect: { x: number; y: number; width: number; height: number } })[],
  page: [number, number],
): Promise<PdfOutput> {
  if (images.length === 0) throw new ProcessingError("no-file", detail("addOneImage"));
  const output = await newDocument();
  const [pageWidth, pageHeight] = page;
  const target = output.addPage([pageWidth, pageHeight]);
  for (const image of images) {
    const embedded = image.format === "jpeg" ? await output.embedJpg(image.bytes) : await output.embedPng(image.bytes);
    const { x, y, width, height } = image.rect;
    target.drawImage(embedded, { x, y: pageHeight - y - height, width, height });
  }
  return saveVerified(output, 1);
}

/**
 * One photo (JPEG) printed many times on a sheet, e.g. passport photos. Sizes
 * are in millimetres from the sheet's top-left corner, so the PDF prints at
 * the real size. The photo is stored once and drawn at each place.
 */
export async function photoSheetPdf(
  jpeg: Uint8Array,
  sheet: { width: number; height: number },
  photos: readonly { x: number; y: number; width: number; height: number }[],
  cutLines: boolean,
): Promise<PdfOutput> {
  if (photos.length === 0) throw new ProcessingError("no-file", detail("addOneImage"));
  const pt = 72 / 25.4;
  const output = await newDocument();
  const page = output.addPage([sheet.width * pt, sheet.height * pt]);
  const image = await output.embedJpg(jpeg);
  for (const photo of photos) {
    const place = { x: photo.x * pt, y: (sheet.height - photo.y - photo.height) * pt, width: photo.width * pt, height: photo.height * pt };
    page.drawImage(image, place);
    if (cutLines) page.drawRectangle({ ...place, borderColor: rgb(0.72, 0.72, 0.72), borderWidth: 0.25 });
  }
  return saveVerified(output, 1);
}

export interface SignaturePlacement {
  /** 0-based page index. */
  pageIndex: number;
  spot: SignatureSpot;
}

/** The part of a page a viewer shows: the crop box, cut to the media box (as PDF.js does), and its rotation. */
function pageFrame(page: ReturnType<PDFDocument["getPage"]>): PageFrame {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  const x = Math.max(media.x, crop.x);
  const y = Math.max(media.y, crop.y);
  const right = Math.min(media.x + media.width, crop.x + crop.width);
  const top = Math.min(media.y + media.height, crop.y + crop.height);
  const visible = right > x && top > y ? { x, y, width: right - x, height: top - y } : media;
  return { ...visible, rotation: normalizeRotation(page.getRotation().angle) };
}

/**
 * Draws a signature image (PNG, usually with a transparent background) on the
 * chosen pages of the PDF itself, so everything else — text, form fields,
 * links, bookmarks — stays as it was. One image is shared by all pages.
 */
export async function signPdf(
  bytes: Uint8Array,
  signature: { png: Uint8Array; width: number; height: number },
  placements: SignaturePlacement[],
): Promise<PdfOutput> {
  if (placements.length === 0) throw new ProcessingError("invalid-option", detail("placeSignature"));
  const doc = await loadPdf(bytes);
  const pages = doc.getPages();
  for (const { pageIndex } of placements) {
    if (!pages[pageIndex]) throw new ProcessingError("page-range", detail("pageMissingOfCount", { page: pageIndex + 1, count: pages.length }));
  }
  const image = await doc.embedPng(signature.png);
  const aspect = signature.width / signature.height;
  for (const { pageIndex, spot } of placements) {
    const page = pages[pageIndex]!;
    const { rotate, ...box } = imagePlacement(pageFrame(page), spot, aspect);
    page.drawImage(image, { ...box, rotate: degrees(rotate) });
  }
  return saveVerified(doc, pages.length);
}

export type FormFieldKind = "text" | "checkbox" | "dropdown" | "radio" | "list";

export interface FormFieldInfo {
  /** The field's full name, used to fill it. */
  name: string;
  /** A shorter name to show. */
  label: string;
  kind: FormFieldKind;
  value: string | boolean;
  options: string[];
  multiline: boolean;
  maxLength: number | null;
  readOnly: boolean;
  /** Where its boxes are drawn, as shares of each shown page. */
  widgets: { page: number; x: number; y: number; width: number; height: number }[];
}

/** The PDF's fillable form fields (text boxes, tick boxes, choices), in the order the file lists them. */
export async function readFormFields(bytes: Uint8Array): Promise<FormFieldInfo[]> {
  const doc = await loadPdf(bytes);
  const pages = doc.getPages();
  const pageOfAnnotation = new Map<string, number>();
  pages.forEach((page, index) => {
    const annots = page.node.Annots();
    for (let i = 0; i < (annots?.size() ?? 0); i++) {
      const ref = annots!.get(i);
      if (ref instanceof PDFRef) pageOfAnnotation.set(ref.toString(), index);
    }
  });
  const pageOfRef = new Map(pages.map((page, index) => [page.ref.toString(), index]));
  const fields: FormFieldInfo[] = [];
  for (const field of doc.getForm().getFields()) {
    const name = field.getName();
    let info: Pick<FormFieldInfo, "kind" | "value" | "options" | "multiline" | "maxLength">;
    if (field instanceof PDFTextField) info = { kind: "text", value: field.getText() ?? "", options: [], multiline: field.isMultiline(), maxLength: field.getMaxLength() ?? null };
    else if (field instanceof PDFCheckBox) info = { kind: "checkbox", value: field.isChecked(), options: [], multiline: false, maxLength: null };
    else if (field instanceof PDFDropdown) info = { kind: "dropdown", value: field.getSelected()[0] ?? "", options: field.getOptions(), multiline: false, maxLength: null };
    else if (field instanceof PDFOptionList) info = { kind: "list", value: field.getSelected()[0] ?? "", options: field.getOptions(), multiline: false, maxLength: null };
    else if (field instanceof PDFRadioGroup) info = { kind: "radio", value: field.getSelected() ?? "", options: field.getOptions(), multiline: false, maxLength: null };
    else continue; // buttons and signature fields
    const widgets: FormFieldInfo["widgets"] = [];
    for (const widget of field.acroField.getWidgets()) {
      const ref = doc.context.getObjectRef(widget.dict);
      const pageIndex = (ref && pageOfAnnotation.get(ref.toString())) ?? (widget.P() ? pageOfRef.get(widget.P()!.toString()) : undefined);
      if (pageIndex === undefined) continue;
      widgets.push({ page: pageIndex, ...rectOnShownPage(pageFrame(pages[pageIndex]!), widget.getRectangle()) });
    }
    fields.push({ name, label: fieldLabel(name), readOnly: field.isReadOnly(), widgets, ...info });
  }
  return fields;
}

/** A text item drawn as a picture, for writing the standard fonts cannot show (Hindi, for example). Size in points. */
export interface FillPicture {
  png: Uint8Array;
  width: number;
  height: number;
}

/**
 * Fills form fields by name and puts text, ticks and crosses on the pages.
 * Text in the standard fonts' letters stays real text; other text comes as a
 * picture made on this device. `flatten` turns the form into plain page
 * content, so answers can no longer be changed.
 */
export async function fillPdf(
  bytes: Uint8Array,
  options: { fields: Record<string, string | boolean>; items: readonly (FillItem & { picture?: FillPicture })[]; flatten: boolean },
): Promise<PdfOutput> {
  const names = Object.keys(options.fields);
  if (!names.length && !options.items.length && !options.flatten) throw new ProcessingError("invalid-option", detail("nothingToFill"));
  const doc = await loadPdf(bytes);
  const pages = doc.getPages();
  const form = doc.getForm();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  let changed = false;
  for (const name of names) {
    const field = form.getFieldMaybe(name);
    if (!field || field.isReadOnly()) continue;
    const value = options.fields[name];
    if (field instanceof PDFTextField) {
      const text = typeof value === "string" ? value : "";
      if (!isWinAnsi(text)) throw new ProcessingError("invalid-option", detail("fieldNeedsEnglish", { name: fieldLabel(name) }));
      field.setText(text || undefined);
    } else if (field instanceof PDFCheckBox) {
      if (value === true) field.check();
      else field.uncheck();
    } else if (field instanceof PDFDropdown || field instanceof PDFOptionList || field instanceof PDFRadioGroup) {
      if (typeof value === "string" && value) field.select(value);
      else field.clear();
    } else continue;
    changed = true;
  }
  if (changed) {
    // Some viewers would show an older copy of the answers kept in XFA data.
    if (form.hasXFA()) form.deleteXFA();
    form.updateFieldAppearances(font);
  }
  if (options.flatten && form.getFields().length) form.flatten({ updateFieldAppearances: false });
  for (const item of options.items) {
    const page = pages[item.page];
    if (!page) throw new ProcessingError("page-range", detail("pageMissingOfCount", { page: item.page + 1, count: pages.length }));
    const frame = pageFrame(page);
    const color = rgb(...FILL_COLORS[item.color]);
    if (item.kind === "text") {
      if (item.picture) {
        const image = await doc.embedPng(item.picture.png);
        const { rotate, ...box } = picturePlacement(frame, item, item.picture.width, item.picture.height);
        page.drawImage(image, { ...box, rotate: degrees(rotate) });
        continue;
      }
      item.text.split(/\r?\n/).forEach((line, index) => {
        if (!line.trim()) return;
        const origin = textLineOrigin(frame, item, index);
        page.drawText(line, { x: origin.x, y: origin.y, size: item.size, font, color, rotate: degrees(origin.rotate) });
      });
    } else {
      const origin = markOrigin(frame, item);
      page.drawSvgPath(MARK_PATHS[item.kind], { x: origin.x, y: origin.y, scale: origin.scale, rotate: degrees(origin.rotate), borderColor: color, borderWidth: MARK_PEN, borderLineCap: LineCapStyle.Round });
    }
  }
  return saveVerified(doc, pages.length);
}

export interface WatermarkStamp {
  /** The label as a PNG: its ink, at the strength chosen, on a transparent background. */
  png: Uint8Array;
  /** The label's size in ems (multiples of its font size). */
  box: LabelBox;
}

/**
 * Stamps a tilted label across every page, on top of what is there, laid out
 * on each page as it is shown (its /Rotate included). The label is one image
 * shared by all pages; text, links and form fields stay as they were.
 */
export async function watermarkPdf(bytes: Uint8Array, stamp: WatermarkStamp, options: WatermarkOptions): Promise<PdfOutput> {
  const doc = await loadPdf(bytes);
  const image = await doc.embedPng(stamp.png);
  const pages = doc.getPages();
  for (const page of pages) {
    const frame = pageFrame(page);
    const shown = shownSize(frame);
    const layout = layoutWatermark(shown, stamp.box, options);
    // Tilted as seen, so the page's clockwise /Rotate is added to the counter-clockwise tilt.
    const turn = layout.angle + frame.rotation;
    const cos = Math.cos((turn * Math.PI) / 180);
    const sin = Math.sin((turn * Math.PI) / 180);
    const halfW = layout.width / 2;
    const halfH = layout.height / 2;
    for (const centre of layout.centres) {
      const at = toUserSpace(frame, centre.x / shown.width, centre.y / shown.height);
      // drawImage turns the image about its bottom-left corner, so start from where that corner lands.
      page.drawImage(image, {
        x: at.x - (halfW * cos - halfH * sin),
        y: at.y - (halfW * sin + halfH * cos),
        width: layout.width,
        height: layout.height,
        rotate: degrees(turn),
      });
    }
  }
  return saveVerified(doc, pages.length);
}

/**
 * Writes a page number on each chosen page, upright as the page is shown, in
 * Helvetica (one of the fonts every PDF reader has, so nothing is embedded).
 * The text is real text: it can be selected and searched.
 */
export async function addPageNumbers(bytes: Uint8Array, options: PageNumberOptions): Promise<PdfOutput> {
  const doc = await loadPdf(bytes);
  const pages = doc.getPages();
  const numbered = numberPages(pages.length, options);
  if (numbered.length === 0) throw new ProcessingError("invalid-option", detail("nothingToNumber"));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const { pageIndex, text } of numbered) {
    const page = pages[pageIndex]!;
    const frame = pageFrame(page);
    const shown = shownSize(frame);
    const size = numberFontSize(shown, options.size);
    const origin = numberOrigin(shown, font.widthOfTextAtSize(text, size), size, options);
    const at = toUserSpace(frame, origin.x / shown.width, origin.y / shown.height);
    page.drawText(text, { x: at.x, y: at.y, size, font, color: rgb(0.1, 0.1, 0.12), rotate: degrees(frame.rotation) });
  }
  return saveVerified(doc, pages.length);
}

/** "2026-11-30 14:22" in the reader's time zone. */
function pdfDate(date: Date | undefined): string | undefined {
  if (!date || Number.isNaN(date.getTime())) return undefined;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const tidy = (text: string | undefined) => {
  const value = text?.replace(/\s+/g, " ").trim();
  return value ? (value.length > 80 ? `${value.slice(0, 79)}…` : value) : undefined;
};

const METADATA = PDFName.of("Metadata");
const PIECE_INFO = PDFName.of("PieceInfo");
/** Where a PDF keeps details besides the document information: XMP metadata and private application data. */
const PRIVATE_KEYS = [METADATA, PIECE_INFO];

/** Every dictionary written out inside `object`, itself included (references are not followed). */
function directDicts(object: PDFObject, out: PDFDict[] = []): PDFDict[] {
  const dict = object instanceof PDFStream ? object.dict : object;
  if (dict instanceof PDFDict) {
    out.push(dict);
    for (const [, value] of dict.entries()) directDicts(value, out);
  } else if (object instanceof PDFArray) {
    for (const value of object.asArray()) directDicts(value, out);
  }
  return out;
}

/** Every dictionary in the file: the catalog and pages, but also images, fonts, forms and anything else. */
function allDicts(doc: PDFDocument): PDFDict[] {
  return doc.context.enumerateIndirectObjects().flatMap(([, object]) => directDicts(object));
}

/** Photos placed in the PDF as JPEG data, which keeps whatever the camera wrote into it (location, phone, dates). */
function embeddedJpegs(doc: PDFDocument): { ref: PDFRef; stream: PDFRawStream }[] {
  const dct = PDFName.of("DCTDecode");
  return doc.context.enumerateIndirectObjects().flatMap(([ref, object]) => {
    if (!(object instanceof PDFRawStream) || object.dict.get(PDFName.of("Subtype")) !== PDFName.of("Image")) return [];
    const filter = object.dict.lookup(PDFName.of("Filter"));
    const jpeg = filter === dct || (filter instanceof PDFArray && filter.size() === 1 && filter.get(0) === dct);
    return jpeg ? [{ ref, stream: object }] : [];
  });
}

/**
 * Deletes every object the document no longer uses. pdf-lib writes out all
 * it parsed, so without this, details that older saves left behind (an
 * earlier author, an old XMP packet) would be copied into the new file.
 */
function dropUnused(doc: PDFDocument): void {
  const used = new Set<string>();
  const stack: (PDFObject | undefined)[] = [doc.context.trailerInfo.Root];
  while (stack.length) {
    const object = stack.pop();
    if (object instanceof PDFRef) {
      if (used.has(object.tag)) continue;
      used.add(object.tag);
      stack.push(doc.context.lookup(object));
    } else if (object instanceof PDFStream) stack.push(object.dict);
    else if (object instanceof PDFDict) for (const [, value] of object.entries()) stack.push(value);
    else if (object instanceof PDFArray) stack.push(...object.asArray());
  }
  for (const [ref] of doc.context.enumerateIndirectObjects()) if (!used.has(ref.tag)) doc.context.delete(ref);
}

function pdfDetailsOf(doc: PDFDocument): FoundDetail[] {
  const found: FoundDetail[] = [];
  const read = <T,>(get: () => T): T | undefined => {
    try {
      return get();
    } catch {
      return undefined;
    }
  };
  const add = (kind: FoundDetail["kind"], value: string | undefined) => value && found.push({ kind, value });
  add("title", tidy(read(() => doc.getTitle())));
  add("author", tidy(read(() => doc.getAuthor())));
  add("subject", tidy(read(() => doc.getSubject())));
  add("keywords", tidy(read(() => doc.getKeywords())));
  add("creator", tidy(read(() => doc.getCreator())));
  add("producer", tidy(read(() => doc.getProducer())));
  add("created", pdfDate(read(() => doc.getCreationDate())));
  add("modified", pdfDate(read(() => doc.getModificationDate())));
  const info = doc.context.lookupMaybe(doc.context.trailerInfo.Info, PDFDict);
  if (info && !found.length && info.keys().length) found.push({ kind: "other" });
  const dicts = allDicts(doc);
  if (dicts.some((dict) => dict.has(METADATA) || dict.get(PDFName.of("Type")) === METADATA)) found.push({ kind: "xmp" });
  if (dicts.some((dict) => dict.has(PIECE_INFO))) found.push({ kind: "other" });
  // What the camera wrote into photos on the pages, each kind and value once.
  const seen = new Set(found.map((item) => `${item.kind}:${item.value ?? ""}`));
  for (const { stream } of embeddedJpegs(doc)) {
    for (const item of findImageDetails(stream.contents, "jpeg")) {
      const key = `${item.kind}:${item.value ?? ""}`;
      if (!seen.has(key)) {
        seen.add(key);
        found.push(item);
      }
    }
  }
  return found;
}

/** The details a PDF carries: title, author, the apps that made it, dates, XMP, and what photos on its pages record. */
export async function readPdfDetails(bytes: Uint8Array): Promise<FoundDetail[]> {
  return pdfDetailsOf(await loadPdf(bytes));
}

/**
 * The same PDF without those details: the document information, XMP and
 * private application data on any object, and the camera details inside
 * photos on its pages (their pixels are not touched). Objects nothing uses
 * any more, such as what older saves left behind, are dropped. Pages, text,
 * links, forms, bookmarks, comments and attachments are kept.
 */
export async function removePdfDetails(bytes: Uint8Array): Promise<PdfOutput & { removed: number }> {
  const doc = await loadPdf(bytes);
  const removed = pdfDetailsOf(doc).length;
  const { context } = doc;
  context.trailerInfo.Info = undefined;
  for (const dict of allDicts(doc)) for (const key of PRIVATE_KEYS) dict.delete(key);
  for (const { ref, stream } of embeddedJpegs(doc)) {
    if (!findImageDetails(stream.contents, "jpeg").length) continue;
    // A PDF ignores a JPEG's orientation tag, so nothing needs to stay.
    const clean = removeImageDetails(stream.contents, "jpeg");
    if (!clean) throw new ProcessingError("unknown", detail("detailsRemain"));
    context.assign(ref, PDFRawStream.of(stream.dict, clean));
  }
  dropUnused(doc);
  const output = await saveVerified(doc, doc.getPageCount());
  if (pdfDetailsOf(await PDFDocument.load(output.bytes, { updateMetadata: false })).length) {
    throw new ProcessingError("unknown", detail("detailsRemain"));
  }
  return { ...output, removed };
}


/** Paper sizes in points (portrait). */
export const PAPER_POINTS = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008] } as const satisfies Record<string, [number, number]>;
export type PaperSize = keyof typeof PAPER_POINTS;

/** Part of a page in PDF user space (as stored, before /Rotate). */
export interface UserBox {
  left: number;
  bottom: number;
  right: number;
  top: number;
}

export interface FitPagesOptions {
  paper: PaperSize;
  /** Space kept clear on every side, in points. */
  margin?: number;
  /** Per page: only this part is placed (white edges cut off), or null for the whole visible page. */
  content?: readonly (UserBox | null)[];
}

/**
 * Places every page, scaled to fit and centred, on a page of the chosen paper
 * in matching orientation. Pages are embedded as vector content, so text stays
 * sharp; page rotation is applied so the result displays the same way. Links,
 * form fields and comments are not carried over (they are not page content).
 */
export async function fitPagesToPaper(bytes: Uint8Array, options: FitPagesOptions): Promise<PdfOutput> {
  const source = await loadPdf(bytes);
  const output = await newDocument();
  const pages = source.getPages();
  const margin = options.margin ?? 0;
  const [paperW, paperH] = PAPER_POINTS[options.paper];
  // The part of each page to place: the chosen content, or what a viewer shows (crop box within media box).
  const boxes = pages.map((page, index): UserBox => {
    const chosen = options.content?.[index];
    if (chosen && chosen.right > chosen.left && chosen.top > chosen.bottom) return chosen;
    const frame = pageFrame(page);
    return { left: frame.x, bottom: frame.y, right: frame.x + frame.width, top: frame.y + frame.height };
  });
  // Blank pages have no content stream and cannot be embedded; they become blank pages.
  const withContent = pages.map((page, index) => ({ page, index })).filter(({ page }) => page.node.Contents() !== undefined);
  const embeddedList = withContent.length
    ? await output.embedPages(
        withContent.map(({ page }) => page),
        withContent.map(({ index }) => boxes[index]!),
      )
    : [];
  const embeddedByIndex = new Map(withContent.map(({ index }, i) => [index, embeddedList[i]!]));
  pages.forEach((page, index) => {
    const box = boxes[index]!;
    const rotation = normalizeRotation(page.getRotation().angle);
    const width = box.right - box.left;
    const height = box.top - box.bottom;
    const sideways = rotation === 90 || rotation === 270;
    const displayW = sideways ? height : width;
    const displayH = sideways ? width : height;
    const [pageW, pageH] = displayW > displayH ? [paperH, paperW] : [paperW, paperH];
    const scale = Math.min((pageW - margin * 2) / displayW, (pageH - margin * 2) / displayH);
    const boxW = displayW * scale;
    const boxH = displayH * scale;
    const left = (pageW - boxW) / 2;
    const bottom = (pageH - boxH) / 2;
    const target = output.addPage([pageW, pageH]);
    const embedded = embeddedByIndex.get(index);
    if (!embedded) return;
    const drawn = { width: width * scale, height: height * scale };
    // PDF rotation is clockwise for display; drawPage rotates counter-clockwise about (x, y).
    if (rotation === 90) target.drawPage(embedded, { ...drawn, x: left, y: bottom + boxH, rotate: degrees(-90) });
    else if (rotation === 180) target.drawPage(embedded, { ...drawn, x: left + boxW, y: bottom + boxH, rotate: degrees(180) });
    else if (rotation === 270) target.drawPage(embedded, { ...drawn, x: left + boxW, y: bottom, rotate: degrees(90) });
    else target.drawPage(embedded, { ...drawn, x: left, y: bottom });
  });
  return saveVerified(output, pages.length);
}

/** Every page on A4, scaled to fit and centred (see fitPagesToPaper). */
export function fitPagesToA4(bytes: Uint8Array, margin = 0): Promise<PdfOutput> {
  return fitPagesToPaper(bytes, { paper: "a4", margin });
}

/** Page sizes in points, as stored (MediaBox). */
export async function getPageSizes(bytes: Uint8Array): Promise<{ width: number; height: number }[]> {
  const doc = await loadPdf(bytes);
  return doc.getPages().map((page) => page.getSize());
}
