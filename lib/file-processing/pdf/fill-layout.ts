/**
 * Text, ticks and crosses placed on PDF pages, and form fields read from
 * them. Places are stored as shares of the page as it is shown (after its
 * /Rotate), from the top-left, like signatures. Pure: no browser needed.
 */
import { type PageFrame, shownSize, toUserSpace } from "./sign-layout";

export type FillKind = "text" | "tick" | "cross";
export type FillColor = "black" | "blue";

export interface FillItem {
  id: number;
  /** 0-based page. */
  page: number;
  kind: FillKind;
  /** Top-left corner, as shares of the shown page. */
  x: number;
  y: number;
  /** Font size in points; a tick or cross is this many points tall. */
  size: number;
  /** For text: one or more lines. */
  text: string;
  color: FillColor;
}

export const FILL_COLORS: Record<FillColor, [number, number, number]> = { black: [0.07, 0.07, 0.09], blue: [0.09, 0.2, 0.62] };
export const MIN_FILL_SIZE = 6;
export const MAX_FILL_SIZE = 48;
/**
 * Where the first baseline sits below the item's top, and the gap from one
 * line to the next, in ems: as a browser lays out Helvetica or Arial with a
 * line height of 1.2, so the file matches the preview.
 */
export const ASCENT = 0.93;
export const LINE_HEIGHT = 1.2;

/** Ticks and crosses as SVG paths in a 1 × 1 box, drawn with a pen. */
export const MARK_PATHS: Record<Exclude<FillKind, "text">, string> = {
  tick: "M 0.12 0.55 L 0.4 0.84 L 0.9 0.14",
  cross: "M 0.18 0.18 L 0.82 0.82 M 0.82 0.18 L 0.18 0.82",
};
/** Pen width as a share of the mark's size. */
export const MARK_PEN = 0.12;

/** Characters PDF's standard fonts can write (Windows-1252), so text can stay real, selectable text. */
const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
export function isWinAnsi(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0)!;
    if (char === "\n" || char === "\r" || char === "\t") continue;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.has(char)) continue;
    return false;
  }
  return true;
}

/** A point in PDF user space as a share of the shown page (the reverse of toUserSpace). */
export function fromUserSpace(frame: PageFrame, px: number, py: number): { u: number; v: number } {
  const a = (px - frame.x) / frame.width;
  const b = (py - frame.y) / frame.height;
  switch (frame.rotation) {
    case 0:
      return { u: a, v: 1 - b };
    case 90:
      return { u: b, v: a };
    case 180:
      return { u: 1 - a, v: b };
    case 270:
      return { u: 1 - b, v: 1 - a };
  }
}

/** A rectangle in user space as shares of the shown page. */
export function rectOnShownPage(frame: PageFrame, rect: { x: number; y: number; width: number; height: number }) {
  const a = fromUserSpace(frame, rect.x, rect.y);
  const b = fromUserSpace(frame, rect.x + rect.width, rect.y + rect.height);
  const x = Math.min(a.u, b.u);
  const y = Math.min(a.v, b.v);
  return { x, y, width: Math.abs(a.u - b.u), height: Math.abs(a.v - b.v) };
}

/**
 * Where pdf-lib draws line `line` of a text item: the start of its baseline
 * in user space, and the counter-clockwise turn that makes it read upright.
 */
export function textLineOrigin(frame: PageFrame, item: Pick<FillItem, "x" | "y" | "size">, line: number) {
  const shown = shownSize(frame);
  const v = item.y + (item.size * (ASCENT + line * LINE_HEIGHT)) / shown.height;
  return { ...toUserSpace(frame, item.x, v), rotate: frame.rotation };
}

/** pdf-lib's drawSvgPath origin (the mark's top-left as shown), scale and turn. */
export function markOrigin(frame: PageFrame, item: Pick<FillItem, "x" | "y" | "size">) {
  return { ...toUserSpace(frame, item.x, item.y), scale: item.size, rotate: frame.rotation };
}

/** The bottom-left corner, size and turn of a picture of text `width` × `height` points placed at the item. */
export function picturePlacement(frame: PageFrame, item: Pick<FillItem, "x" | "y">, width: number, height: number) {
  const shown = shownSize(frame);
  return { ...toUserSpace(frame, item.x, item.y + height / shown.height), width, height, rotate: frame.rotation };
}

/** A short name for a form field: the last part of names like "form1[0].Page1[0].Name[0]". */
export function fieldLabel(name: string): string {
  const last = name.split(".").filter(Boolean).at(-1) ?? name;
  const clean = last.replace(/\[\d+\]$/, "").replace(/[_]+/g, " ").trim();
  return clean || name;
}

export const clampFillPlace = (value: number) => Math.min(0.98, Math.max(0, value));
