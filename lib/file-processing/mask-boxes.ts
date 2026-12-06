/**
 * Boxes that hide parts of a page or photo. Positions are shares (0–1) of
 * the page as it is shown, so the same box fits the small preview and the
 * full-size picture. Pure: no browser needed.
 */

export interface MaskBox {
  id: number;
  /** 0-based page; always 0 for a photo. */
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Smallest box side, as a share of the page. */
export const MIN_BOX = 0.01;
/** How far an arrow key moves or grows a box; Shift moves ten times as far. */
export const KEY_STEP = 0.0025;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The box kept on the page and no smaller than MIN_BOX. */
export function clampBox(box: MaskBox): MaskBox {
  const width = clamp(box.width, MIN_BOX, 1);
  const height = clamp(box.height, MIN_BOX, 1);
  return { ...box, width, height, x: clamp(box.x, 0, 1 - width), y: clamp(box.y, 0, 1 - height) };
}

/** The box between two corners, as when dragging across the page. */
export function boxBetween(id: number, page: number, a: Point, b: Point): MaskBox {
  const left = clamp(Math.min(a.x, b.x), 0, 1);
  const top = clamp(Math.min(a.y, b.y), 0, 1);
  const right = clamp(Math.max(a.x, b.x), 0, 1);
  const bottom = clamp(Math.max(a.y, b.y), 0, 1);
  return clampBox({ id, page, x: left, y: top, width: right - left, height: bottom - top });
}

export function moveBox(box: MaskBox, dx: number, dy: number): MaskBox {
  return clampBox({ ...box, x: box.x + dx, y: box.y + dy });
}

/** Grows or shrinks from the bottom-right corner, staying on the page. */
export function resizeBox(box: MaskBox, dw: number, dh: number): MaskBox {
  return clampBox({ ...box, width: Math.min(1 - box.x, box.width + dw), height: Math.min(1 - box.y, box.height + dh) });
}

/** Arrow keys move the box; with Alt they change its size. Shift takes bigger steps. Other keys give null. */
export function boxFromKey(box: MaskBox, key: string, options: { shift: boolean; alt: boolean }): MaskBox | null {
  const step = options.shift ? KEY_STEP * 10 : KEY_STEP;
  const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  const move = delta[key];
  if (!move) return null;
  return options.alt ? resizeBox(box, move[0], move[1]) : moveBox(box, move[0], move[1]);
}

/** The box in pixels on a picture of `width` × `height`, rounded outwards so nothing at its edge shows. */
export function boxPixels(box: MaskBox, width: number, height: number): { x: number; y: number; width: number; height: number } {
  const left = Math.max(0, Math.floor(box.x * width));
  const top = Math.max(0, Math.floor(box.y * height));
  const right = Math.min(width, Math.ceil((box.x + box.width) * width));
  const bottom = Math.min(height, Math.ceil((box.y + box.height) * height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}
