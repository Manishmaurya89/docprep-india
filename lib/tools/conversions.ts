import { getMessages } from "@/lib/i18n";
import { type Locale, localizePath } from "@/lib/i18n/config";

/**
 * Every format change the site can make, for the converter picker in the
 * header menu and the "HEIC to JPG"-style landing pages (each opens Convert
 * image with the target preset). Everything runs on the device.
 */
export type ConvertFrom = "jpg" | "png" | "webp" | "heic" | "avif" | "gif" | "bmp" | "tiff" | "svg" | "pdf";
export type ConvertTo = "jpg" | "png" | "webp" | "pdf" | "text";
type ImageTarget = "jpg" | "png" | "webp";

export const CONVERT_FROM: readonly ConvertFrom[] = ["heic", "jpg", "png", "webp", "avif", "gif", "bmp", "tiff", "svg", "pdf"];

export const FORMAT_NAMES: Record<Exclude<ConvertFrom | ConvertTo, "text">, string> = {
  jpg: "JPG",
  png: "PNG",
  webp: "WebP",
  heic: "HEIC",
  avif: "AVIF",
  gif: "GIF",
  bmp: "BMP",
  tiff: "TIFF",
  svg: "SVG",
  pdf: "PDF",
};

/** What `from` can become. */
export function targetsFor(from: ConvertFrom): ConvertTo[] {
  if (from === "pdf") return ["jpg", "png", "text"];
  // An SVG's text is already text; other pictures can be read with Image to text.
  const targets: ConvertTo[] = (["jpg", "png", "webp", "pdf"] as const).filter((to) => to !== from);
  return from === "svg" ? targets : [...targets, "text"];
}

/** Convert image's own name for a target. */
const IMAGE_FORMAT = { jpg: "jpeg", png: "png", webp: "webp" } as const;

export interface ConvertLandingPage {
  slug: string;
  from: Exclude<ConvertFrom, "pdf">;
  to: ImageTarget;
  /** The target as Convert image names it. */
  format: (typeof IMAGE_FORMAT)[ImageTarget];
  /** English path; see localizePath for other languages. */
  path: string;
}

/** The conversions people search for most, each with its own page. */
const PAIRS: [Exclude<ConvertFrom, "pdf">, ImageTarget][] = [
  ["heic", "jpg"],
  ["heic", "png"],
  ["webp", "jpg"],
  ["webp", "png"],
  ["png", "jpg"],
  ["jpg", "png"],
  ["jpg", "webp"],
  ["png", "webp"],
  ["avif", "jpg"],
  ["avif", "png"],
  ["gif", "jpg"],
  ["gif", "png"],
  ["bmp", "jpg"],
  ["bmp", "png"],
  ["tiff", "jpg"],
  ["tiff", "png"],
  ["svg", "png"],
  ["svg", "jpg"],
];

export const CONVERT_LANDING_PAGES: readonly ConvertLandingPage[] = PAIRS.map(([from, to]) => ({
  slug: `${from}-to-${to}`,
  from,
  to,
  format: IMAGE_FORMAT[to],
  path: `/tools/convert-image/${from}-to-${to}`,
}));

export function findConvertLanding(slug: string): ConvertLandingPage | undefined {
  return CONVERT_LANDING_PAGES.find((page) => page.slug === slug);
}

/** The English path of the page that makes `from` into `to`. */
export function conversionPath(from: ConvertFrom, to: ConvertTo): string {
  if (from === "pdf") return to === "text" ? "/tools/pdf-to-text" : "/tools/pdf-to-image";
  if (to === "pdf") return "/tools/images-to-pdf";
  if (to === "text") return "/tools/image-to-text";
  return findConvertLanding(`${from}-to-${to}`)?.path ?? `/tools/convert-image?to=${IMAGE_FORMAT[to]}`;
}

/** Shown as quick links in the menu: the jobs people come for most. */
export const POPULAR_CONVERSIONS: readonly [ConvertFrom, ConvertTo][] = [
  ["heic", "jpg"],
  ["jpg", "pdf"],
  ["pdf", "jpg"],
  ["webp", "jpg"],
  ["png", "jpg"],
  ["pdf", "text"],
];

/** Title, heading, intro and description of a conversion page in `locale`. */
export function convertLandingText(landing: ConvertLandingPage, locale: Locale) {
  const t = getMessages(locale).conversions;
  const from = FORMAT_NAMES[landing.from];
  const to = FORMAT_NAMES[landing.to];
  const heading = t.heading(from, to);
  const intro = `${t.aboutFrom[landing.from]} ${t.aboutTo[landing.to]} ${t.onDevice}`;
  return {
    title: t.title(from, to),
    heading,
    intro,
    description: t.description(from, to),
    path: localizePath(landing.path, locale),
  };
}
