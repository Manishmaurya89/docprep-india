// Copies the Tesseract text reader (tesseract.js worker, its WebAssembly core
// and the English and Hindi language data) into /public, so Image to text
// reads pictures with files from our own origin, fetched only when that tool
// runs. The files are copied unmodified, with their licences (Apache-2.0 for
// tesseract.js and its core; the language data packages are MIT, holding
// Tesseract's own Apache-2.0 models), under versioned paths so they can be
// cached for a year. Only the LSTM cores are copied: the app never asks for
// the legacy engine.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const modules = join(root, "node_modules");
const packages = {
  js: join(modules, "tesseract.js"),
  core: join(modules, "tesseract.js-core"),
  eng: join(modules, "@tesseract.js-data", "eng"),
  hin: join(modules, "@tesseract.js-data", "hin"),
};

if (Object.values(packages).some((dir) => !existsSync(join(dir, "package.json")))) {
  console.warn("[copy-tesseract] tesseract.js or its language data is not installed yet; skipping.");
  process.exit(0);
}

const version = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).version;
const versions = { js: version(packages.js), core: version(packages.core), eng: version(packages.eng), hin: version(packages.hin) };
if (versions.eng !== versions.hin) throw new Error(`[copy-tesseract] English (${versions.eng}) and Hindi (${versions.hin}) data must be the same version.`);

const vendorDir = join(root, "public", "vendor", "tesseract");
rmSync(vendorDir, { recursive: true, force: true });
const copy = (from, toDir, name = from.split(/[\\/]/).pop()) => {
  mkdirSync(toDir, { recursive: true });
  copyFileSync(from, join(toDir, name));
};

const workerDir = join(vendorDir, versions.js);
copy(join(packages.js, "dist", "worker.min.js"), workerDir);
copy(join(packages.js, "dist", "worker.min.js.LICENSE.txt"), workerDir);
copy(join(packages.js, "LICENSE.md"), workerDir, "LICENSE.txt");

const coreDir = join(vendorDir, "core", versions.core);
for (const name of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"]) copy(join(packages.core, name), coreDir);
copy(join(packages.core, "LICENSE"), coreDir, "LICENSE.txt");

const langDir = join(vendorDir, "lang", versions.eng);
for (const lang of ["eng", "hin"]) {
  copy(join(packages[lang], "4.0.0_best_int", `${lang}.traineddata.gz`), langDir);
}
writeFileSync(
  join(langDir, "README.txt"),
  `eng.traineddata.gz and hin.traineddata.gz, unmodified, from the npm packages @tesseract.js-data/eng and @tesseract.js-data/hin ${versions.eng} (MIT licence, https://github.com/naptha/tessdata).\n` +
    "They are the 4.0.0 best (integer) models of Tesseract OCR, https://github.com/tesseract-ocr/tessdata_best, Apache License 2.0.\n",
);

console.log(`[copy-tesseract] Copied tesseract.js ${versions.js}, core ${versions.core} and language data ${versions.eng} to public/vendor/tesseract/`);
