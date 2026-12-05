import { PDFDocument, PDFName, PDFNumber, decodePDFRawStream, PDFArray, type PDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { ProcessingError } from "@/lib/file-processing/errors";
import { protectPdf, readPdfLock, unlockPdf } from "@/lib/file-processing/pdf/password";
import { GHOSTSCRIPT_ENCRYPTED_PDF } from "../fixtures/encrypted-pdf";
import { PYPDF_RC4_40_PDF, PYPDF_RESTRICTIONS_ONLY_PDF } from "../fixtures/locked-pdfs";
import { makePdf, pageTags } from "../helpers/pdf";

async function firstPageText(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const contents = doc.getPage(0).node.Contents()!;
  const stream = doc.context.lookup(contents instanceof PDFArray ? contents.get(0) : contents) as PDFRawStream;
  return new TextDecoder().decode(decodePDFRawStream(stream).decode());
}

async function failure(promise: Promise<unknown>): Promise<ProcessingError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ProcessingError);
  return error as ProcessingError;
}

describe("unlocking PDFs locked by other apps", () => {
  it("opens a Ghostscript file with encrypted object streams, keeping its pages", async () => {
    expect(await readPdfLock(GHOSTSCRIPT_ENCRYPTED_PDF)).toBe("password");
    const unlocked = await unlockPdf(GHOSTSCRIPT_ENCRYPTED_PDF, "test1234");
    expect(unlocked.pageCount).toBe(1);
    expect(unlocked.signed).toBe(false);
    expect(await readPdfLock(unlocked.bytes)).toBe("none");
    const doc = await PDFDocument.load(unlocked.bytes);
    expect(doc.isEncrypted).toBe(false);
  });

  it("opens a pypdf file and keeps its title, author and text", async () => {
    expect(await readPdfLock(PYPDF_RC4_40_PDF)).toBe("password");
    // Either password opens it.
    for (const password of ["abc123", "owner-xyz"]) {
      const unlocked = await unlockPdf(PYPDF_RC4_40_PDF, password, "slip.pdf");
      const doc = await PDFDocument.load(unlocked.bytes, { updateMetadata: false });
      expect(doc.getTitle()).toBe("Salary slip");
      expect(doc.getAuthor()).toBe("Asha Verma");
      expect(await firstPageText(unlocked.bytes)).toContain("(Salary slip page 1) Tj");
    }
  });

  it("removes restrictions from a file that opens without a password", async () => {
    expect(await readPdfLock(PYPDF_RESTRICTIONS_ONLY_PDF)).toBe("restrictions");
    const unlocked = await unlockPdf(PYPDF_RESTRICTIONS_ONLY_PDF, "");
    expect(unlocked.pageCount).toBe(2);
    expect(await readPdfLock(unlocked.bytes)).toBe("none");
  });

  it("explains a missing or wrong password, and a file with nothing to remove", async () => {
    expect((await failure(unlockPdf(PYPDF_RC4_40_PDF, "", "slip.pdf"))).detail?.key).toBe("pdfNeedsPassword");
    const wrong = await failure(unlockPdf(PYPDF_RC4_40_PDF, "ABC123", "slip.pdf"));
    expect(wrong.code).toBe("pdf-encrypted");
    expect(wrong.message).toBe('That password does not open "slip.pdf". Check capital letters and try again.');
    expect((await failure(unlockPdf(await makePdf([1]), "x"))).detail?.key).toBe("pdfNotLocked");
    expect(await readPdfLock(await makePdf([1]))).toBe("none");
  });
});

describe("adding a password", () => {
  it("locks with AES-256 so only the password opens it, then unlocks back to the same pages", async () => {
    const source = await PDFDocument.create();
    for (const tag of [1, 2, 3]) source.addPage([200, 200]).drawText(`Page ${tag}`);
    source.setTitle("Salary slip");
    source.setAuthor("Asha Verma");
    const original = await source.save();

    const locked = await protectPdf(original, "Sunrise#2026");
    expect(locked.pageCount).toBe(3);
    expect(locked.restricted).toBe(false);
    expect(Buffer.from(locked.bytes).includes("/AESV3")).toBe(true);
    expect(Buffer.from(locked.bytes).includes("Page 1")).toBe(false);
    expect(await readPdfLock(locked.bytes)).toBe("password");
    await expect(PDFDocument.load(locked.bytes)).rejects.toThrow(/encrypted/);
    expect((await failure(unlockPdf(locked.bytes, "sunrise#2026"))).detail?.key).toBe("pdfWrongPassword");

    const unlocked = await unlockPdf(locked.bytes, "Sunrise#2026");
    const doc = await PDFDocument.load(unlocked.bytes, { updateMetadata: false });
    expect(doc.getPageCount()).toBe(3);
    expect(doc.getTitle()).toBe("Salary slip");
    expect(doc.getAuthor()).toBe("Asha Verma");
    expect(await firstPageText(unlocked.bytes)).toContain("Tj");
  });

  it("adds restrictions under a second password nobody is told", async () => {
    const locked = await protectPdf(await makePdf([1, 2]), "open-me", { print: true, copy: false, edit: false });
    expect(locked.restricted).toBe(true);
    expect(await readPdfLock(locked.bytes)).toBe("password");
    // The password to open it removes everything once unlocked here.
    const unlocked = await unlockPdf(locked.bytes, "open-me");
    expect(await pageTags(unlocked.bytes)).toEqual([1, 2]);
  });

  it("refuses passwords some PDF apps cannot type, and files that are already locked", async () => {
    expect((await failure(protectPdf(await makePdf([1]), "पासवर्ड"))).detail?.key).toBe("pdfPasswordCharacters");
    expect((await failure(protectPdf(await makePdf([1]), ""))).detail?.key).toBe("pdfPasswordCharacters");
    expect((await failure(protectPdf(PYPDF_RC4_40_PDF, "again"))).detail?.key).toBe("pdfAlreadyLocked");
  });

  it("notices a digital signature, which unlocking cannot keep valid", async () => {
    const source = await PDFDocument.create();
    source.addPage([200, 200]);
    const signature = source.context.obj({ Type: "Sig", Filter: "Adobe.PPKLite", ByteRange: [0, 10, 20, 30].map((n) => PDFNumber.of(n)) });
    source.catalog.set(PDFName.of("TestSignature"), source.context.register(signature));
    const locked = await protectPdf(await source.save(), "abc");
    expect((await unlockPdf(locked.bytes, "abc")).signed).toBe(true);
  });
});
