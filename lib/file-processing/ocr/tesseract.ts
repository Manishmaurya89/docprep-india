import { ProcessingError, throwIfAborted } from "../errors";

/**
 * Tesseract (tesseract.js, WebAssembly) reads printed text in pictures, on
 * this device. Its worker, core and the English and Hindi language data are
 * served from our own origin, copied there unmodified by
 * scripts/copy-tesseract.mjs, and fetched only when Image to text runs. The
 * versions must match the installed packages (a unit test checks this).
 *
 * The worker is loaded from its own URL rather than a blob, so the /vendor
 * Content-Security-Policy governs it, and nothing is kept in the browser's
 * storage (cacheMethod "none"): the HTTP cache serves the files next time.
 */
export const TESSERACT_VERSION = "7.0.0";
export const TESSERACT_CORE_VERSION = "7.0.0";
export const TESSDATA_VERSION = "1.0.0";

const BASE = "/vendor/tesseract";
export const TESSERACT_PATHS = {
  workerPath: `${BASE}/${TESSERACT_VERSION}/worker.min.js`,
  corePath: `${BASE}/core/${TESSERACT_CORE_VERSION}/`,
  langPath: `${BASE}/lang/${TESSDATA_VERSION}`,
} as const;

export type OcrLanguage = "eng" | "hin" | "eng+hin";
export const OCR_LANGUAGES: readonly OcrLanguage[] = ["eng", "hin", "eng+hin"];

/** Text found in one picture, with Tesseract's mean confidence (0–100). */
export interface ReadText {
  text: string;
  confidence: number;
}

export interface OcrReader {
  read(image: HTMLCanvasElement, signal?: AbortSignal): Promise<ReadText>;
  /** Ends the worker; safe to call more than once. */
  close(): void;
}

/** Waits for `promise`, but stops waiting (with "cancelled") as soon as `signal` aborts. */
function untilAborted<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  throwIfAborted(signal);
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new ProcessingError("cancelled"));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

/**
 * Starts a Tesseract worker for `language`. `onLoading` gets the share (0–1)
 * of the loading step done. Close the reader when finished or cancelled.
 */
export async function createOcrReader(language: OcrLanguage, options: { signal?: AbortSignal; onLoading?: (share: number) => void } = {}): Promise<OcrReader> {
  const { signal, onLoading } = options;
  throwIfAborted(signal);
  const { createWorker, OEM } = await import("tesseract.js");
  const starting = createWorker(language.split("+"), OEM.LSTM_ONLY, {
    ...TESSERACT_PATHS,
    workerBlobURL: false,
    cacheMethod: "none",
    gzip: true,
    logger: (message) => {
      if (message.status !== "recognizing text") onLoading?.(Math.max(0, Math.min(1, message.progress)));
    },
    errorHandler: () => undefined,
  });
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    void starting.then((worker) => worker.terminate()).catch(() => undefined);
  };
  try {
    const worker = await untilAborted(starting, signal);
    return {
      read: async (image, readSignal) => {
        const result = await untilAborted(worker.recognize(image), readSignal);
        return { text: tidyText(result.data.text ?? ""), confidence: result.data.confidence ?? 0 };
      },
      close: end,
    };
  } catch (error) {
    end();
    if (error instanceof ProcessingError && error.code === "cancelled") throw error;
    throw new ProcessingError("reader-failed", undefined, { cause: error });
  }
}

/** Tesseract's text without trailing spaces and runs of blank lines. */
export function tidyText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/u, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Pixels Tesseract reads well: small pictures are enlarged (up to 2×), huge ones made smaller. */
export const OCR_MIN_SIDE = 1800;
export const OCR_MAX_PIXELS = 12_000_000;

/** Factor to scale a `width` × `height` picture by before reading it. */
export function ocrScale(width: number, height: number): number {
  if (!(width > 0 && height > 0)) return 1;
  const shrink = Math.min(1, Math.sqrt(OCR_MAX_PIXELS / (width * height)));
  if (shrink < 1) return shrink;
  const long = Math.max(width, height);
  return long >= OCR_MIN_SIDE ? 1 : Math.min(2, OCR_MIN_SIDE / long);
}
