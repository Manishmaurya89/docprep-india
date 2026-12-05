import { PDFDocument as CheckedPdf } from "pdf-lib";
import { ProcessingError, detail, toProcessingError } from "../errors";
import { declaresEncryption } from "./encryption";
import { type PdfOutput, assertPdfBytes } from "./operations";
import { ALL_ALLOWED, PASSWORD_PATTERN, type PdfPermissions } from "./password-rules";

/**
 * Adding and removing PDF passwords. pdf-lib cannot encrypt or decrypt, so
 * this uses @cantoo/pdf-lib, a maintained pdf-lib fork that can. It is loaded
 * only here (on the two password pages). Every file it makes is checked again
 * before it is returned: with the regular pdf-lib, which refuses anything
 * still encrypted, and by opening the result with and without the password.
 */

type Fork = typeof import("@cantoo/pdf-lib");
const fork = (): Promise<Fork> => import("@cantoo/pdf-lib");
type ForkDocument = Awaited<ReturnType<Fork["PDFDocument"]["load"]>>;

/** none: not encrypted. restrictions: opens without a password but limits printing, copying or editing. password: needs one to open. */
export type PdfLock = "none" | "restrictions" | "password";

export { ALL_ALLOWED, PASSWORD_PATTERN, type PdfPermissions } from "./password-rules";

const SAVE = { useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false } as const;

/** The first bytes of an object the parser could not read, as text. */
function startOf(object: { sizeInBytes(): number; copyBytesInto(buffer: Uint8Array, offset: number): number }): string {
  const bytes = new Uint8Array(object.sizeInBytes());
  object.copyBytesInto(bytes, 0);
  return new TextDecoder("latin1").decode(bytes.subarray(0, 512));
}

function lockProblem(error: unknown): "password" | "unsupported" | null {
  const message = error instanceof Error ? error.message : "";
  if (/Password incorrect|NEEDS PASSWORD/i.test(message)) return "password";
  if (/unknown encryption method|unsupported encryption|invalid key length/i.test(message)) return "unsupported";
  return null;
}

/**
 * Opens an encrypted PDF with its password (empty for one locked only against
 * editing) and takes the encryption out, ready to save as a normal PDF.
 *
 * The fork has two quirks this works around. It decrypts the cross-reference
 * stream as if it were encrypted (it never is), so that stream comes out as an
 * unreadable object that still says /Encrypt, and the trailer it held (the
 * document information) is lost. It also keeps the object streams it has
 * already unpacked. Saving writes fresh ones of both, so the old ones are
 * dropped, and the trailer is read from an undecrypted pass instead.
 */
async function openWithPassword(bytes: Uint8Array, password: string, name?: string): Promise<ForkDocument> {
  const { PDFDocument, PDFInvalidObject, PDFName, PDFRawStream, PDFRef } = await fork();
  let doc: ForkDocument;
  try {
    doc = await PDFDocument.load(bytes, { password, updateMetadata: false });
  } catch (error) {
    const problem = lockProblem(error);
    if (problem === "password") throw new ProcessingError("pdf-encrypted", detail(password ? "pdfWrongPassword" : "pdfNeedsPassword", { name }), { cause: error });
    if (problem === "unsupported") throw new ProcessingError("pdf-encrypted", detail("pdfUnsupportedLock", { name }), { cause: error });
    const mapped = toProcessingError(error);
    if (mapped.code === "out-of-memory") throw mapped;
    throw new ProcessingError("pdf-malformed", detail("pdfUnreadable", { name }), { cause: error });
  }
  const outer = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }).catch(() => null);
  const { context } = doc;
  const XREF = PDFName.of("XRef");
  const OBJSTM = PDFName.of("ObjStm");
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    const type = object instanceof PDFRawStream ? object.dict.get(PDFName.of("Type")) : undefined;
    const brokenXref = object instanceof PDFInvalidObject && /\/Type\s*\/XRef\b/.test(startOf(object));
    if (type === XREF || type === OBJSTM || brokenXref) context.delete(ref);
  }
  const original = outer?.context.trailerInfo;
  if (original?.Encrypt instanceof PDFRef) context.delete(original.Encrypt);
  delete context.trailerInfo.Encrypt;
  if (!context.trailerInfo.Info && original?.Info instanceof PDFRef && context.lookup(original.Info)) context.trailerInfo.Info = original.Info;
  return doc;
}

/** Whether the file is encrypted, and whether it needs a password to open. */
export async function readPdfLock(bytes: Uint8Array, name?: string): Promise<PdfLock> {
  assertPdfBytes(bytes, name);
  if (!declaresEncryption(bytes)) return "none";
  try {
    await openWithPassword(bytes, "", name);
    return "restrictions";
  } catch (error) {
    if (error instanceof ProcessingError && error.code === "pdf-encrypted" && error.detail?.key === "pdfNeedsPassword") return "password";
    throw error;
  }
}

/** A digital signature covers the exact bytes of the file, so any change, unlocking included, breaks it. */
function isSigned(doc: ForkDocument, PDFDict: Fork["PDFDict"], PDFName: Fork["PDFName"]): boolean {
  const BYTE_RANGE = PDFName.of("ByteRange");
  return doc.context.enumerateIndirectObjects().some(([, object]) => object instanceof PDFDict && object.has(BYTE_RANGE));
}

/** Removes the password and any restrictions. `password` is empty for a file that opens without one. */
export async function unlockPdf(bytes: Uint8Array, password: string, name?: string): Promise<PdfOutput & { signed: boolean }> {
  assertPdfBytes(bytes, name);
  if (!declaresEncryption(bytes)) throw new ProcessingError("invalid-option", detail("pdfNotLocked", { name }));
  const { PDFDict, PDFName } = await fork();
  const doc = await openWithPassword(bytes, password, name);
  const pageCount = doc.getPageCount();
  if (pageCount === 0) throw new ProcessingError("pdf-malformed", detail("pdfNoPages", { name }));
  const signed = isSigned(doc, PDFDict, PDFName);
  const out = await doc.save(SAVE);
  if (declaresEncryption(out)) throw new ProcessingError("unknown", detail("pdfStillLocked"));
  // The regular pdf-lib refuses encrypted files, so loading it there, strictly, proves the lock is gone and nothing was left unreadable.
  let check: CheckedPdf;
  try {
    check = await CheckedPdf.load(out, { updateMetadata: false, throwOnInvalidObject: true });
  } catch (error) {
    throw new ProcessingError("unknown", detail("pdfStillLocked"), { cause: error });
  }
  if (check.isEncrypted) throw new ProcessingError("unknown", detail("pdfStillLocked"));
  if (check.getPageCount() !== pageCount) throw new ProcessingError("unknown", detail("outputPageMismatch", { actual: check.getPageCount(), expected: pageCount }));
  return { bytes: out, pageCount, signed };
}

function randomPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Locks a PDF with a password, using AES-256. Turning off any permission adds
 * a second, random "owner" password that nobody is told, so the limits cannot
 * be lifted in a PDF app; PDF apps that ignore permissions can still print or
 * copy, and the person who has the original file is not affected.
 */
export async function protectPdf(bytes: Uint8Array, password: string, permissions: PdfPermissions = ALL_ALLOWED, name?: string): Promise<PdfOutput & { restricted: boolean }> {
  assertPdfBytes(bytes, name);
  if (!PASSWORD_PATTERN.test(password)) throw new ProcessingError("invalid-option", detail("pdfPasswordCharacters"));
  if (declaresEncryption(bytes)) throw new ProcessingError("pdf-encrypted", detail("pdfAlreadyLocked", { name }));
  const { PDFDocument } = await fork();
  let doc: ForkDocument;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    const mapped = toProcessingError(error);
    if (mapped.code === "pdf-encrypted" || mapped.code === "out-of-memory") throw mapped;
    throw new ProcessingError("pdf-malformed", detail("pdfUnreadable", { name }), { cause: error });
  }
  const pageCount = doc.getPageCount();
  if (pageCount === 0) throw new ProcessingError("pdf-malformed", detail("pdfNoPages", { name }));
  const restricted = !permissions.print || !permissions.copy || !permissions.edit;
  const title = doc.getTitle();
  const author = doc.getAuthor();
  doc.encrypt({
    userPassword: password,
    ownerPassword: restricted ? randomPassword() : password,
    algorithm: "AES-256",
    permissions: {
      printing: permissions.print ? "highResolution" : false,
      copying: permissions.copy,
      modifying: permissions.edit,
      annotating: permissions.edit,
      fillingForms: permissions.edit,
      documentAssembly: permissions.edit,
      // Screen readers may always read the text.
      contentAccessibility: true,
    },
  });
  // Object streams keep the document information intact: written one object
  // at a time, the fork encrypts its strings twice.
  const out = await doc.save(SAVE);

  if (!declaresEncryption(out)) throw new ProcessingError("unknown", detail("pdfNotProtected"));
  const refused = await CheckedPdf.load(out, { updateMetadata: false }).then(
    () => false,
    (error: unknown) => toProcessingError(error).code === "pdf-encrypted",
  );
  if (!refused) throw new ProcessingError("unknown", detail("pdfNotProtected"));
  if ((await readPdfLock(out, name)) !== "password") throw new ProcessingError("unknown", detail("pdfNotProtected"));
  const reopened = await openWithPassword(out, password, name);
  if (reopened.getPageCount() !== pageCount) {
    throw new ProcessingError("unknown", detail("outputPageMismatch", { actual: reopened.getPageCount(), expected: pageCount }));
  }
  if (reopened.getTitle() !== title || reopened.getAuthor() !== author) throw new ProcessingError("unknown", detail("pdfNotProtected"));
  return { bytes: out, pageCount, restricted };
}
