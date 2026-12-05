// Copies the libheif WebAssembly decoder (from node_modules/libheif-js) into
// /public so iPhone HEIC photos are decoded from our own origin, only when one
// is opened. The files are copied unmodified, with their licence (LGPL-3.0),
// under a versioned path so they can be cached for a year.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkgDir = join(root, "node_modules", "libheif-js");

if (!existsSync(join(pkgDir, "package.json"))) {
  console.warn("[copy-libheif] libheif-js is not installed yet; skipping.");
  process.exit(0);
}

const { version } = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
const vendorDir = join(root, "public", "vendor", "libheif");
rmSync(vendorDir, { recursive: true, force: true });
const targetDir = join(vendorDir, version);
mkdirSync(targetDir, { recursive: true });
for (const name of ["libheif.js", "libheif.wasm"]) copyFileSync(join(pkgDir, "libheif-wasm", name), join(targetDir, name));
copyFileSync(join(pkgDir, "libheif-wasm", "LICENSE"), join(targetDir, "LICENSE.txt"));
copyFileSync(join(pkgDir, "LICENSE"), join(targetDir, "LICENSE-libheif-js.txt"));
console.log(`[copy-libheif] Copied libheif ${version} to public/vendor/libheif/${version}/`);
