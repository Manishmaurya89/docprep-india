import { ProcessingError } from "../errors";

/**
 * libheif (WebAssembly) reads iPhone HEIC photos in browsers that cannot
 * (Chrome, Edge, Firefox). It is served from our own origin, copied there
 * unmodified by scripts/copy-libheif.mjs, and loaded only when a HEIC photo is
 * opened in such a browser. The version must match the installed libheif-js
 * package (a unit test checks this).
 *
 * Its loader also holds code for Node.js, so it cannot go through the bundler:
 * it is added as a script, which defines a global `libheif` factory. That
 * build compiles its WebAssembly in one step, so the .wasm bytes are fetched
 * (from this site) and handed to it.
 */
export const LIBHEIF_VERSION = "1.23.5";
export const LIBHEIF_BASE = `/vendor/libheif/${LIBHEIF_VERSION}/`;

export interface HeifImage {
  is_primary(): boolean;
  get_width(): number;
  get_height(): number;
  has_alpha_channel(): boolean;
  display(target: ImageData, done: (result: ImageData | null) => void): void;
  free(): void;
}

export interface Libheif {
  HeifDecoder: new () => { decoder: unknown; decode(bytes: Uint8Array): HeifImage[] };
  heif_context_free?: (context: unknown) => void;
}

type LibheifFactory = (options: { wasmBinary: ArrayBuffer; locateFile: (name: string) => string }) => Promise<Libheif>;

declare global {
  interface Window {
    libheif?: LibheifFactory;
  }
}

let loading: Promise<Libheif> | null = null;

function addScript(): Promise<LibheifFactory> {
  return new Promise((resolve, reject) => {
    if (window.libheif) return resolve(window.libheif);
    const script = document.createElement("script");
    script.src = `${LIBHEIF_BASE}libheif.js`;
    script.async = true;
    script.onload = () => (window.libheif ? resolve(window.libheif) : reject(new Error("libheif did not load")));
    script.onerror = () => {
      script.remove();
      reject(new Error("libheif could not be downloaded"));
    };
    document.head.append(script);
  });
}

async function fetchWasm(): Promise<ArrayBuffer> {
  const response = await fetch(`${LIBHEIF_BASE}libheif.wasm`, { credentials: "same-origin" });
  if (!response.ok) throw new Error(`libheif.wasm: HTTP ${response.status}`);
  return response.arrayBuffer();
}

/** Loads libheif once per page. A failed load can be retried. */
export function loadLibheif(): Promise<Libheif> {
  loading ??= Promise.all([addScript(), fetchWasm()])
    .then(([factory, wasmBinary]) => factory({ wasmBinary, locateFile: (name) => `${LIBHEIF_BASE}${name}` }))
    .catch((error: unknown) => {
      loading = null;
      throw new ProcessingError("decoder-failed", undefined, { cause: error });
    });
  return loading;
}

/** Decodes the main picture of a HEIC file to RGBA pixels. Returns null when libheif cannot read it. */
export async function decodeHeic(bytes: Uint8Array, maxPixels: number): Promise<{ data: ImageData; hasAlpha: boolean } | null> {
  const lib = await loadLibheif();
  const decoder = new lib.HeifDecoder();
  const images = decoder.decode(bytes);
  try {
    const image = images.find((candidate) => candidate.is_primary()) ?? images[0];
    if (!image) return null;
    const width = image.get_width();
    const height = image.get_height();
    if (!(width > 0 && height > 0)) return null;
    if (width * height > maxPixels) throw new ProcessingError("too-many-pixels");
    const target = new ImageData(width, height);
    const result = await new Promise<ImageData | null>((resolve) => image.display(target, resolve));
    return result ? { data: result, hasAlpha: image.has_alpha_channel() } : null;
  } finally {
    for (const image of images) image.free();
    if (decoder.decoder) lib.heif_context_free?.(decoder.decoder);
  }
}
