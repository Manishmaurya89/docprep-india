import { detectFormat } from "@/lib/file-processing/detect";
import { ProcessingError, detail } from "@/lib/file-processing/errors";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import { type InkColor, signatureFromPhoto } from "@/features/sign-pdf/signature-image";

export type SignatureBackground = "white" | "transparent";
export type QuarterTurn = 0 | 90 | 180 | 270;

export interface CleanSignature {
  blob: Blob;
  format: "jpeg" | "png";
  width: number;
  height: number;
}

/**
 * A photo of a signature on paper, made into just the ink: the paper,
 * shadows and ruled lines are removed (see extractInk), the ink is recoloured
 * and the picture is cropped to it. White backgrounds are saved as JPEG, the
 * format most forms ask for; transparent ones as PNG. Runs on this device.
 */
export async function cleanSignature(image: InspectedImage, ink: InkColor, background: SignatureBackground, turn: QuarterTurn): Promise<CleanSignature> {
  const found = await signatureFromPhoto(image, ink);
  const bitmap = await createImageBitmap(found.blob);
  const sideways = turn % 180 !== 0;
  const width = sideways ? bitmap.height : bitmap.width;
  const height = sideways ? bitmap.width : bitmap.height;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ProcessingError("out-of-memory", detail("noDrawingSurface"));
  try {
    if (background === "white") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
    }
    ctx.translate(width / 2, height / 2);
    ctx.rotate((turn * Math.PI) / 180);
    ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
    const format = background === "white" ? "jpeg" : "png";
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, `image/${format}`, format === "jpeg" ? 0.95 : undefined));
    if (!blob) throw new ProcessingError("out-of-memory", detail("encodeOutOfMemory"));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const meta = readImageMetadata(bytes);
    if (detectFormat(bytes) !== format || meta?.width !== width || meta.height !== height) {
      throw new ProcessingError("encode-unsupported", detail("outputUnverifiable"));
    }
    return { blob, format, width, height };
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}
