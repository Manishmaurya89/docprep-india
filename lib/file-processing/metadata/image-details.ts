import type { ImageFormat } from "../detect";
import { stripJpegMetadata } from "../strip-metadata";

/**
 * Finds and removes the details files carry besides the picture: EXIF
 * (location, camera, serial number, dates, owner), XMP, IPTC, comments, PNG
 * text notes and data appended after the image. Removal never re-encodes:
 * the picture's bytes stay exactly as they were. Pure functions over bytes,
 * so they run the same in the browser and in unit tests.
 */

export type DetailKind =
  | "location"
  | "camera"
  | "lens"
  | "serial"
  | "taken"
  | "software"
  | "person"
  | "description"
  | "xmp"
  | "iptc"
  | "comment"
  | "text"
  | "appended"
  | "other"
  | "title"
  | "author"
  | "subject"
  | "keywords"
  | "creator"
  | "producer"
  | "created"
  | "modified";

export interface FoundDetail {
  kind: DetailKind;
  /** What it says, when it is short text worth showing (shortened). */
  value?: string;
}

const MAX_VALUE = 80;

function shorten(text: string): string | undefined {
  const tidy = text.replace(/\0+$/g, "").replace(/\s+/g, " ").trim();
  if (!tidy) return undefined;
  return tidy.length > MAX_VALUE ? `${tidy.slice(0, MAX_VALUE - 1)}…` : tidy;
}

/** Text from bytes, at most 4 KB of it (enough to show; keeps the argument list small). */
const ascii = (b: Uint8Array, start: number, end: number) => String.fromCharCode(...b.subarray(start, Math.min(end, b.length, start + 4096)));
const startsWith = (b: Uint8Array, at: number, text: string) => at + text.length <= b.length && ascii(b, at, at + text.length) === text;

// ---------------------------------------------------------------- EXIF (TIFF)

/** "2026:11:30 14:22:01" → "2026-11-30 14:22". */
function exifDate(text: string): string | undefined {
  const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2})/.exec(text);
  return match ? `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}` : shorten(text);
}

/** Details in a TIFF structure (EXIF's layout), from `start` (its "II"/"MM") to `end`. */
export function readTiffDetails(b: Uint8Array, start: number, end: number): FoundDetail[] {
  if (end - start < 8) return [{ kind: "other" }];
  const little = b[start] === 0x49 && b[start + 1] === 0x49;
  if (!little && !(b[start] === 0x4d && b[start + 1] === 0x4d)) return [{ kind: "other" }];
  const u16 = (o: number) => (o + 2 > end ? 0 : little ? b[o]! | (b[o + 1]! << 8) : (b[o]! << 8) | b[o + 1]!);
  const u32 = (o: number) => (o + 4 > end ? 0 : little ? (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0 : ((b[o]! << 24) | (b[o + 1]! << 16) | (b[o + 2]! << 8) | b[o + 3]!) >>> 0);
  const SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

  interface Entry {
    type: number;
    count: number;
    at: number;
  }
  const seen = new Set<number>();
  const readIfd = (offset: number): Map<number, Entry> => {
    const entries = new Map<number, Entry>();
    const at = start + offset;
    if (offset < 8 || at + 2 > end || seen.has(offset)) return entries;
    seen.add(offset);
    const count = Math.min(u16(at), 512);
    for (let i = 0; i < count; i++) {
      const entry = at + 2 + i * 12;
      if (entry + 12 > end) break;
      const type = u16(entry + 2);
      const n = u32(entry + 4);
      const size = (SIZES[type] ?? 1) * n;
      entries.set(u16(entry), { type, count: n, at: size <= 4 ? entry + 8 : start + u32(entry + 8) });
    }
    return entries;
  };
  const text = (entry: Entry | undefined) => (entry && entry.type === 2 && entry.at + entry.count <= end ? ascii(b, entry.at, entry.at + entry.count) : undefined);
  const rationals = (entry: Entry | undefined) => {
    if (!entry || entry.type !== 5 || entry.at + entry.count * 8 > end) return undefined;
    return Array.from({ length: entry.count }, (_, i) => {
      const denominator = u32(entry.at + i * 8 + 4);
      return denominator ? u32(entry.at + i * 8) / denominator : 0;
    });
  };

  const found: FoundDetail[] = [];
  const ifd0 = readIfd(u32(start + 4));
  const exif = ifd0.has(0x8769) ? readIfd(u32(ifd0.get(0x8769)!.at)) : new Map<number, Entry>();
  const gps = ifd0.has(0x8825) ? readIfd(u32(ifd0.get(0x8825)!.at)) : new Map<number, Entry>();

  if (gps.size) {
    const degreesOf = (tag: number, refTag: number, negative: string) => {
      const parts = rationals(gps.get(tag));
      if (!parts || parts.length < 3) return undefined;
      const value = parts[0]! + parts[1]! / 60 + parts[2]! / 3600;
      return (text(gps.get(refTag))?.startsWith(negative) ? -value : value).toFixed(5);
    };
    const lat = degreesOf(2, 1, "S");
    const lon = degreesOf(4, 3, "W");
    found.push({ kind: "location", value: lat && lon && (Number(lat) !== 0 || Number(lon) !== 0) ? `${lat}, ${lon}` : undefined });
  }
  const make = shorten(text(ifd0.get(0x010f)) ?? "");
  const model = shorten(text(ifd0.get(0x0110)) ?? "");
  if (make || model) found.push({ kind: "camera", value: model && make && model.toLowerCase().startsWith(make.toLowerCase()) ? model : [make, model].filter(Boolean).join(" ") });
  const lens = shorten(text(exif.get(0xa434)) ?? "");
  if (lens) found.push({ kind: "lens", value: lens });
  const serial = shorten(text(exif.get(0xa431)) ?? "");
  if (serial) found.push({ kind: "serial", value: serial });
  const taken = text(exif.get(0x9003)) ?? text(exif.get(0x9004)) ?? text(ifd0.get(0x0132));
  if (taken && taken.replace(/[\0 :]/g, "")) found.push({ kind: "taken", value: exifDate(taken) });
  const software = shorten(text(ifd0.get(0x0131)) ?? "");
  if (software) found.push({ kind: "software", value: software });
  const people = [text(ifd0.get(0x013b)), text(exif.get(0xa430)), text(ifd0.get(0x8298))].map((value) => shorten(value ?? "")).filter(Boolean);
  if (people.length) found.push({ kind: "person", value: [...new Set(people)].join(", ") });
  const description = shorten(text(ifd0.get(0x010e)) ?? "");
  if (description || exif.has(0x9286)) found.push({ kind: "description", value: description });
  return found;
}

// ---------------------------------------------------------------- JPEG

// ---------------------------------------------------------------- Photoshop block (JPEG APP13)

const IPTC_RESOURCE = 0x0404;
/** Resources that say nothing about anyone: the IPTC record's checksum, and print resolution. */
const HARMLESS_RESOURCES = new Set([0x0425, 0x03ed]);

/** Whether an IPTC record says anything. Its version and character set alone do not. */
function iptcSaysSomething(b: Uint8Array, start: number, end: number): boolean {
  let at = start;
  while (at + 5 <= end) {
    const length = (b[at + 3]! << 8) | b[at + 4]!;
    if (b[at] !== 0x1c || length & 0x8000) return true;
    const record = b[at + 1]!;
    const dataset = b[at + 2]!;
    if (!((record === 2 && dataset === 0) || (record === 1 && dataset === 90))) return true;
    at += 5 + length;
  }
  return b.subarray(at, end).some((byte) => byte !== 0);
}

/**
 * What a Photoshop block holds. Apple's encoder (Safari, macOS) writes one
 * into many JPEGs with an empty IPTC record and its checksum: that says
 * nothing, so it is not reported. A block that cannot be read is.
 */
function photoshopDetails(b: Uint8Array, start: number, end: number): FoundDetail[] {
  const header = "Photoshop 3.0\0";
  const unreadable = [{ kind: "iptc" as const }];
  if (!startsWith(b, start, header)) return unreadable;
  const found = new Set<"iptc" | "other">();
  let at = start + header.length;
  while (at < end && b.subarray(at, end).some((byte) => byte !== 0)) {
    if (at + 12 > end || !startsWith(b, at, "8BIM")) return unreadable;
    const id = (b[at + 4]! << 8) | b[at + 5]!;
    // The name is a Pascal string, padded to an even length.
    const sizeAt = at + 6 + ((b[at + 6]! + 2) & ~1);
    if (sizeAt + 4 > end) return unreadable;
    const size = ((b[sizeAt]! << 24) | (b[sizeAt + 1]! << 16) | (b[sizeAt + 2]! << 8) | b[sizeAt + 3]!) >>> 0;
    const dataStart = sizeAt + 4;
    if (dataStart + size > end) return unreadable;
    if (id === IPTC_RESOURCE) {
      if (iptcSaysSomething(b, dataStart, dataStart + size)) found.add("iptc");
    } else if (size > 0 && !HARMLESS_RESOURCES.has(id)) found.add("other");
    at = dataStart + size + (size & 1);
  }
  return [...found].map((kind) => ({ kind }));
}

function jpegDetails(b: Uint8Array): FoundDetail[] {
  const found: FoundDetail[] = [];
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const marker = b[i + 1]!;
    if (marker === 0xff) {
      i++;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const length = (b[i + 2]! << 8) | b[i + 3]!;
    const start = i + 4;
    const end = i + 2 + length;
    if (length < 2 || end > b.length) break;
    if (marker === 0xda) {
      // Look for the end of the image; anything after it was appended.
      let j = end;
      while (j + 1 < b.length && !(b[j] === 0xff && b[j + 1] === 0xd9)) j++;
      if (j + 2 < b.length && b.subarray(j + 2).some((byte) => byte !== 0)) found.push({ kind: "appended" });
      break;
    }
    if (marker === 0xe1 && startsWith(b, start, "Exif\0")) found.push(...readTiffDetails(b, start + 6, end));
    else if (marker === 0xe1 && (startsWith(b, start, "http://ns.adobe.com/xap/1.0/") || startsWith(b, start, "http://ns.adobe.com/xmp"))) found.push({ kind: "xmp" });
    else if (marker === 0xed) found.push(...photoshopDetails(b, start, end));
    else if (marker === 0xfe) found.push({ kind: "comment", value: shorten(ascii(b, start, end)) });
    else if (marker >= 0xe0 && marker <= 0xef) {
      const kept = (marker === 0xe0 && startsWith(b, start, "JFIF\0")) || (marker === 0xe2 && startsWith(b, start, "ICC_PROFILE\0")) || (marker === 0xee && startsWith(b, start, "Adobe"));
      if (!kept) found.push({ kind: "other" });
    }
    i = end;
  }
  return found;
}

/** A minimal EXIF block holding only the orientation, so a phone photo still shows the right way up. */
function orientationSegment(orientation: number): Uint8Array {
  const tiff = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0];
  const body = [...Array.from("Exif\0\0", (c) => c.charCodeAt(0)), ...tiff];
  const length = body.length + 2;
  return new Uint8Array([0xff, 0xe1, length >> 8, length & 0xff, ...body]);
}

function cleanJpeg(b: Uint8Array, orientation: number | undefined): Uint8Array | null {
  const stripped = stripJpegMetadata(b);
  if (!stripped) return null;
  if (!orientation || orientation === 1 || orientation > 8) return stripped;
  // After the JFIF header if there is one, else straight after the start-of-image marker.
  const at = stripped[2] === 0xff && stripped[3] === 0xe0 ? 4 + ((stripped[4]! << 8) | stripped[5]!) : 2;
  const segment = orientationSegment(orientation);
  const out = new Uint8Array(stripped.length + segment.length);
  out.set(stripped.subarray(0, at));
  out.set(segment, at);
  out.set(stripped.subarray(at), at + segment.length);
  return out;
}

// ---------------------------------------------------------------- PNG

/** Chunks a PNG needs to look the same: the image itself, transparency, colour and print size, and animation. */
const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "bKGD", "pHYs", "cICP", "mDCv", "cLLi", "acTL", "fcTL", "fdAT"]);

function pngChunks(b: Uint8Array): { type: string; start: number; end: number; data: number }[] | null {
  if (!startsWith(b, 1, "PNG")) return null;
  const chunks: { type: string; start: number; end: number; data: number }[] = [];
  let i = 8;
  while (i + 12 <= b.length) {
    const length = ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
    const end = i + 12 + length;
    if (end > b.length) return null;
    const type = ascii(b, i + 4, i + 8);
    chunks.push({ type, start: i, end, data: i + 8 });
    i = end;
    if (type === "IEND") return chunks;
  }
  return null;
}

function pngDetails(b: Uint8Array): FoundDetail[] {
  const chunks = pngChunks(b);
  if (!chunks) return [];
  const found: FoundDetail[] = [];
  const notes: string[] = [];
  for (const chunk of chunks) {
    if (chunk.type === "eXIf") found.push(...readTiffDetails(b, chunk.data, chunk.end - 4));
    else if (chunk.type === "tEXt" || chunk.type === "zTXt" || chunk.type === "iTXt") {
      let k = chunk.data;
      while (k < chunk.end - 4 && b[k] !== 0) k++;
      const keyword = ascii(b, chunk.data, k);
      if (keyword === "XML:com.adobe.xmp") found.push({ kind: "xmp" });
      else notes.push(keyword);
    } else if (chunk.type === "tIME") found.push({ kind: "modified" });
    else if (!PNG_KEEP.has(chunk.type)) found.push({ kind: "other" });
  }
  if (notes.length) found.push({ kind: "text", value: shorten([...new Set(notes)].join(", ")) });
  const last = chunks.at(-1)!;
  if (last.end < b.length && b.subarray(last.end).some((byte) => byte !== 0)) found.push({ kind: "appended" });
  return found;
}

function cleanPng(b: Uint8Array): Uint8Array | null {
  const chunks = pngChunks(b);
  if (!chunks) return null;
  const kept = chunks.filter((chunk) => PNG_KEEP.has(chunk.type));
  const out = new Uint8Array(8 + kept.reduce((sum, chunk) => sum + chunk.end - chunk.start, 0));
  out.set(b.subarray(0, 8));
  let at = 8;
  for (const chunk of kept) {
    out.set(b.subarray(chunk.start, chunk.end), at);
    at += chunk.end - chunk.start;
  }
  return out;
}

// ---------------------------------------------------------------- WebP

const WEBP_KEEP = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP"]);

function webpChunks(b: Uint8Array): { type: string; start: number; end: number; data: number; size: number }[] | null {
  if (!startsWith(b, 0, "RIFF") || !startsWith(b, 8, "WEBP")) return null;
  const riffEnd = Math.min(b.length, 8 + ((b[4]! | (b[5]! << 8) | (b[6]! << 16) | (b[7]! << 24)) >>> 0));
  const chunks: { type: string; start: number; end: number; data: number; size: number }[] = [];
  let i = 12;
  while (i + 8 <= riffEnd) {
    const size = (b[i + 4]! | (b[i + 5]! << 8) | (b[i + 6]! << 16) | (b[i + 7]! << 24)) >>> 0;
    const end = i + 8 + size + (size % 2);
    if (i + 8 + size > b.length) return null;
    chunks.push({ type: ascii(b, i, i + 4), start: i, end: Math.min(end, b.length), data: i + 8, size });
    i = end;
  }
  return chunks;
}

function webpDetails(b: Uint8Array): FoundDetail[] {
  const chunks = webpChunks(b);
  if (!chunks) return [];
  const found: FoundDetail[] = [];
  for (const chunk of chunks) {
    if (chunk.type === "EXIF") {
      const tiff = startsWith(b, chunk.data, "Exif\0\0") ? chunk.data + 6 : chunk.data;
      found.push(...readTiffDetails(b, tiff, chunk.data + chunk.size));
    } else if (chunk.type === "XMP ") found.push({ kind: "xmp" });
    else if (!WEBP_KEEP.has(chunk.type)) found.push({ kind: "other" });
  }
  return found;
}

function cleanWebp(b: Uint8Array): Uint8Array | null {
  const chunks = webpChunks(b);
  if (!chunks) return null;
  const kept = chunks.filter((chunk) => WEBP_KEEP.has(chunk.type));
  const size = kept.reduce((sum, chunk) => sum + chunk.end - chunk.start, 0);
  const out = new Uint8Array(12 + size);
  out.set(b.subarray(0, 12));
  const riff = size + 4;
  out.set([riff & 0xff, (riff >> 8) & 0xff, (riff >> 16) & 0xff, (riff >>> 24) & 0xff], 4);
  let at = 12;
  for (const chunk of kept) {
    out.set(b.subarray(chunk.start, chunk.end), at);
    // The extended header says which extra chunks follow; EXIF (8) and XMP (4) no longer do.
    if (chunk.type === "VP8X") out[at + 8] = out[at + 8]! & ~0x0c;
    at += chunk.end - chunk.start;
  }
  return out;
}

// ---------------------------------------------------------------- public

export function findImageDetails(bytes: Uint8Array, format: ImageFormat): FoundDetail[] {
  if (format === "jpeg") return jpegDetails(bytes);
  if (format === "png") return pngDetails(bytes);
  return webpDetails(bytes);
}

/**
 * The same image without its details, or null if its structure is not
 * understood. A JPEG keeps only its orientation, so it still shows upright.
 */
export function removeImageDetails(bytes: Uint8Array, format: ImageFormat, orientation?: number): Uint8Array | null {
  if (format === "jpeg") return cleanJpeg(bytes, orientation);
  if (format === "png") return cleanPng(bytes);
  return cleanWebp(bytes);
}
