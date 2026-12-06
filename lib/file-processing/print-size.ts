/** Printed sizes: pixels and DPI to millimetres and inches, and back. */

export const MM_PER_INCH = 25.4;

/** How long `pixels` prints at `dpi`, in millimetres. */
export function printedMm(pixels: number, dpi: number): number {
  return (pixels / dpi) * MM_PER_INCH;
}

/** How many pixels cover `mm` millimetres at `dpi`. */
export function pixelsForMm(mm: number, dpi: number): number {
  return Math.round((mm / MM_PER_INCH) * dpi);
}

/** "3.5 × 4.5 cm (1.38 × 1.77 in)" for a picture of `width` × `height` pixels at `dpi`. */
export function formatPrintedSize(width: number, height: number, dpi: number): string {
  const cm = (pixels: number) => trim((printedMm(pixels, dpi) / 10).toFixed(1));
  const inches = (pixels: number) => trim((pixels / dpi).toFixed(2));
  return `${cm(width)} × ${cm(height)} cm (${inches(width)} × ${inches(height)} in)`;
}

const trim = (value: string) => value.replace(/\.?0+$/, "");

/** The DPI a person may choose. */
export const MIN_DPI = 1;
export const MAX_DPI = 2400;
export const isValidDpi = (dpi: number) => Number.isInteger(dpi) && dpi >= MIN_DPI && dpi <= MAX_DPI;
