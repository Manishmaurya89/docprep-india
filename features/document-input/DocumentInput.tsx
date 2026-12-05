"use client";

import { type ReactNode, useCallback, useRef } from "react";
import { FileDropzone } from "@/components/workspace/FileDropzone";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { SelectedFile } from "@/components/workspace/SelectedFile";
import { Spinner } from "@/components/ui/Progress";
import { IMAGE_ACCEPT, describeImage, imageName } from "@/features/image-tools/ImageInputPanel";
import { useImageInput } from "@/features/image-tools/useImageInput";
import { PDF_ACCEPT } from "@/features/pdf-tools/inspect-pdf";
import { pdfDetails } from "@/features/pdf-tools/PdfInputPanel";
import { usePdfInput } from "@/features/pdf-tools/usePdfInput";
import { detectBlobFormat } from "@/lib/file-processing/detect";
import { formatBytes } from "@/lib/file-processing/format";
import { LIMITS } from "@/lib/file-processing/limits";
import { useI18n } from "@/lib/i18n/client";

/**
 * One drop zone for a photo or a PDF; the file's bytes decide which.
 * `convertImages: false` refuses HEIC, TIFF and the like instead of turning them into a JPEG or PNG.
 */
export function useDocumentInput(onChange?: () => void, options: { convertImages?: boolean } = {}) {
  const photo = useImageInput(onChange, { convert: options.convertImages });
  const pdf = usePdfInput(onChange);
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
        // Anything that is not a PDF is checked as an image, which explains formats it cannot use.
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
    error: pdf.error ?? photo.error,
    inspecting: photo.inspecting || pdf.inspecting,
    select,
    clear,
  };
}

export type DocumentInput = ReturnType<typeof useDocumentInput>;

/** The chosen file, or a drop zone for a photo or PDF, with reading and error states. `children` follow any error. */
export function DocumentInputPanel({
  input,
  title,
  art,
  inputTestId,
  disabled,
  children,
}: {
  input: DocumentInput;
  title: string;
  art: ReactNode;
  inputTestId: string;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const { image, pdf } = input;
  return (
    <div className="space-y-3">
      {image ? (
        <SelectedFile name={imageName(image)} details={describeImage(image, t.image.input)} icon="image" onRemove={input.clear} disabled={disabled} />
      ) : pdf ? (
        <SelectedFile name={pdf.file.name} details={pdfDetails(pdf, t.pdf.input.details)} onRemove={input.clear} disabled={disabled} />
      ) : (
        <FileDropzone
          accept={`${IMAGE_ACCEPT},${PDF_ACCEPT}`}
          onFiles={input.select}
          title={title}
          description={t.documentInput.description(formatBytes(LIMITS.imageMaxBytes, 0), formatBytes(LIMITS.pdfMaxBytes, 0))}
          disabled={input.inspecting}
          inputTestId={inputTestId}
          art={art}
        />
      )}
      {input.inspecting ? (
        <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
          <Spinner className="h-4 w-4" /> {t.pdf.input.reading}
        </p>
      ) : null}
      {input.error ? <ErrorMessage error={input.error} /> : null}
      {children}
    </div>
  );
}
