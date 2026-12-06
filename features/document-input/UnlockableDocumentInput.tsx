"use client";

import { type ReactNode, useCallback, useRef } from "react";
import { Spinner } from "@/components/ui/Progress";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { FileDropzone } from "@/components/workspace/FileDropzone";
import { SelectedFile } from "@/components/workspace/SelectedFile";
import { IMAGE_ACCEPT, describeImage, imageName } from "@/features/image-tools/ImageInputPanel";
import { useImageInput } from "@/features/image-tools/useImageInput";
import { PdfPasswordCard } from "@/features/pdf-tools/PdfPasswordCard";
import { PDF_ACCEPT } from "@/features/pdf-tools/inspect-pdf";
import { useUnlockablePdf } from "@/features/pdf-tools/useUnlockablePdf";
import { detectBlobFormat } from "@/lib/file-processing/detect";
import { formatBytes } from "@/lib/file-processing/format";
import { LIMITS } from "@/lib/file-processing/limits";
import { useI18n } from "@/lib/i18n/client";

/**
 * A photo, or a PDF opened with PDF.js, asking for the PDF's password if it
 * has one (e-Aadhaar). The file's bytes decide which.
 */
export function useUnlockableDocumentInput(onChange?: () => void) {
  const photo = useImageInput(onChange);
  const pdf = useUnlockablePdf(onChange);
  const sequence = useRef(0);
  const { select: selectPhoto, clear: clearPhoto } = photo;
  const { select: selectPdf, clear: clearPdf } = pdf;

  const select = useCallback(
    async (files: File[]) => {
      const file = files[0];
      if (!file) return;
      const current = ++sequence.current;
      const format = await detectBlobFormat(file).catch(() => "unknown" as const);
      if (current !== sequence.current) return;
      if (format === "pdf") {
        clearPhoto();
        void selectPdf([file]);
      } else {
        clearPdf();
        void selectPhoto([file]);
      }
    },
    [clearPdf, clearPhoto, selectPdf, selectPhoto],
  );
  const clear = useCallback(() => {
    sequence.current++;
    clearPhoto();
    clearPdf();
  }, [clearPdf, clearPhoto]);

  return {
    image: photo.image,
    pdf: pdf.pdf,
    locked: pdf.locked,
    error: pdf.error ?? photo.error,
    reading: photo.inspecting || (pdf.busy && !pdf.locked),
    busy: pdf.busy,
    unlock: pdf.unlock,
    select,
    clear,
  };
}

export type UnlockableDocumentInput = ReturnType<typeof useUnlockableDocumentInput>;

/** The chosen file, or a drop zone for a photo or PDF; then the password card if the PDF is locked. */
export function UnlockableDocumentPanel({ input, title, art, inputTestId, disabled }: { input: UnlockableDocumentInput; title: string; art: ReactNode; inputTestId: string; disabled?: boolean }) {
  const { t } = useI18n();
  const { image, pdf, locked } = input;
  return (
    <div className="space-y-3">
      {image ? (
        <SelectedFile name={imageName(image)} details={describeImage(image, t.image.input)} icon="image" onRemove={input.clear} disabled={disabled} />
      ) : pdf || locked ? (
        <SelectedFile
          name={(pdf ?? locked)!.file.name}
          details={pdf ? `${t.pdf.input.details(pdf.pageCount, formatBytes(pdf.file.size))}${pdf.unlocked ? ` · ${t.pdf.toImages.unlocked}` : ""}` : `PDF · ${formatBytes(locked!.file.size)}`}
          onRemove={input.clear}
          disabled={disabled}
        />
      ) : (
        <FileDropzone
          accept={`${IMAGE_ACCEPT},${PDF_ACCEPT}`}
          onFiles={input.select}
          title={title}
          description={t.documentInput.description(formatBytes(LIMITS.imageMaxBytes, 0), formatBytes(LIMITS.pdfMaxBytes, 0))}
          disabled={input.reading}
          inputTestId={inputTestId}
          art={art}
        />
      )}
      {input.reading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
          <Spinner className="h-4 w-4" /> {t.pdf.input.reading}
        </p>
      ) : null}
      {input.error ? <ErrorMessage error={input.error} /> : null}
      {locked ? <PdfPasswordCard wrongPassword={locked.wrongPassword} busy={input.busy} onUnlock={input.unlock} /> : null}
    </div>
  );
}
