/**
 * A photo and a signature on one picture, as some forms ask for: the
 * signature under the photo or beside it, with optional lines of text (name,
 * date) under the photo. Sizes in pixels. Pure: no browser needed.
 */
import { type Rect, type Size, fitContain } from "./image/geometry";

export type JoinArrangement = "below" | "beside";

export interface JoinLayout {
  width: number;
  height: number;
  photo: Rect;
  /** The box the signature sits in (with a thin frame), and the signature inside it. */
  signatureBox: Rect;
  signature: Rect;
  /** Centre of each line of text, and its font size. */
  lines: { x: number; y: number; size: number }[];
}

/** The signature box under the photo is this share of the photo's width tall. */
const SIGNATURE_BOX_SHARE = 0.4;

/** `width` is the photo's width in the result; everything else follows from it. */
export function layoutJoin(photo: Size, signature: Size, options: { arrangement: JoinArrangement; lines: number; width: number }): JoinLayout {
  const w = Math.max(1, Math.round(options.width));
  const pad = Math.max(4, Math.round(w * 0.04));
  const photoHeight = Math.max(1, Math.round((w * photo.height) / photo.width));
  const size = Math.max(8, Math.round(w * 0.075));
  const step = Math.round(size * 1.35);
  const textHeight = options.lines > 0 ? Math.round(pad / 2) + options.lines * step : 0;
  const photoRect = { x: pad, y: pad, width: w, height: photoHeight };
  const lines = Array.from({ length: options.lines }, (_, i) => ({ x: pad + w / 2, y: pad + photoHeight + Math.round(pad / 2) + i * step + step / 2, size }));
  const box =
    options.arrangement === "below"
      ? { x: pad, y: pad + photoHeight + textHeight + pad, width: w, height: Math.round(w * SIGNATURE_BOX_SHARE) }
      : { x: pad + w + pad, y: pad, width: w, height: photoHeight + textHeight };
  const inner = Math.round(Math.min(box.width, box.height) * 0.08);
  const fitted = fitContain(signature, { width: box.width - 2 * inner, height: box.height - 2 * inner });
  const signatureRect = { x: box.x + inner + fitted.x, y: box.y + inner + fitted.y, width: fitted.width, height: fitted.height };
  const width = options.arrangement === "below" ? w + 2 * pad : 2 * w + 3 * pad;
  const height = options.arrangement === "below" ? box.y + box.height + pad : pad + photoHeight + textHeight + pad;
  return { width, height, photo: photoRect, signatureBox: box, signature: signatureRect, lines };
}
