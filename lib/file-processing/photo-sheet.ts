/**
 * Many copies of one passport photo on a sheet of photo paper, to print and
 * cut. All sizes are in millimetres, measured from the sheet's top-left
 * corner. Pure: no browser needed.
 */

export interface MmSize {
  width: number;
  height: number;
}

export interface MmRect extends MmSize {
  x: number;
  y: number;
}

export type PhotoSizeId = "35x45" | "51x51" | "20x25" | "custom";
export type SheetId = "4x6" | "5x7" | "a4";

export const PHOTO_SIZES: Record<Exclude<PhotoSizeId, "custom">, MmSize> = {
  "35x45": { width: 35, height: 45 },
  "51x51": { width: 51, height: 51 },
  "20x25": { width: 20, height: 25 },
};

/** Sheets, upright. 4 × 6 in is the usual photo-lab print. */
export const SHEETS: Record<SheetId, MmSize> = {
  "4x6": { width: 101.6, height: 152.4 },
  "5x7": { width: 127, height: 177.8 },
  a4: { width: 210, height: 297 },
};

/** Smallest and largest side of a custom photo. */
export const MIN_PHOTO_MM = 10;
export const MAX_PHOTO_MM = 100;
export const isValidPhotoMm = (mm: number) => Number.isFinite(mm) && mm >= MIN_PHOTO_MM && mm <= MAX_PHOTO_MM;

/** Space between photos, to cut along. */
export const PHOTO_GAP = 2;
/** Space kept clear at the edge of the sheet, which many printers cannot reach. */
export const SHEET_MARGIN = 2;

export interface SheetLayout {
  /** The sheet as it is printed: turned sideways when more photos fit that way. */
  sheet: MmSize;
  /** Where each photo goes, in reading order. */
  photos: MmRect[];
  /** The most that fit. */
  fits: number;
}

function grid(sheet: MmSize, photo: MmSize, gap: number, margin: number) {
  const columns = Math.max(0, Math.floor((sheet.width - 2 * margin + gap) / (photo.width + gap) + 1e-9));
  const rows = Math.max(0, Math.floor((sheet.height - 2 * margin + gap) / (photo.height + gap) + 1e-9));
  return { columns, rows, count: columns * rows };
}

/**
 * Lays out as many photos as fit (or `count`, if fewer) in a grid centred on
 * the sheet, upright or sideways, whichever holds more (upright on a tie).
 * Photos fill the grid row by row, so the cutting lines are the same however
 * many are printed.
 */
export function layoutPhotoSheet(sheet: MmSize, photo: MmSize, options: { count?: number; gap?: number; margin?: number } = {}): SheetLayout {
  const gap = options.gap ?? PHOTO_GAP;
  const margin = options.margin ?? SHEET_MARGIN;
  const upright = { width: Math.min(sheet.width, sheet.height), height: Math.max(sheet.width, sheet.height) };
  const sideways = { width: upright.height, height: upright.width };
  const a = grid(upright, photo, gap, margin);
  const b = grid(sideways, photo, gap, margin);
  const [paper, fit] = b.count > a.count ? [sideways, b] : [upright, a];
  const total = Math.min(fit.count, Math.max(0, Math.floor(options.count ?? fit.count)));
  const gridWidth = fit.columns * photo.width + Math.max(0, fit.columns - 1) * gap;
  const gridHeight = fit.rows * photo.height + Math.max(0, fit.rows - 1) * gap;
  const left = (paper.width - gridWidth) / 2;
  const top = (paper.height - gridHeight) / 2;
  const photos: MmRect[] = [];
  for (let i = 0; i < total; i++) {
    const column = i % fit.columns;
    const row = Math.floor(i / fit.columns);
    photos.push({ x: left + column * (photo.width + gap), y: top + row * (photo.height + gap), width: photo.width, height: photo.height });
  }
  return { sheet: paper, photos, fits: fit.count };
}
