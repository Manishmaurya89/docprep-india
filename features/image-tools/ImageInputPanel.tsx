"use client";

import { type ReactNode, useRef } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { FileDropzone } from "@/components/workspace/FileDropzone";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { SelectedFile } from "@/components/workspace/SelectedFile";
import { Spinner } from "@/components/ui/Progress";
import { FORMAT_LABELS } from "@/lib/file-processing/detect";
import type { ProcessingError } from "@/lib/file-processing/errors";
import { formatBytes, formatDimensions } from "@/lib/file-processing/format";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import { LIMITS } from "@/lib/file-processing/limits";
import { useI18n } from "@/lib/i18n/client";

/** Everything inspectImageFile opens: JPEG, PNG and WebP directly, the rest after turning them into a JPEG or PNG. */
export const IMAGE_ACCEPT =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,image/gif,image/bmp,image/tiff,image/svg+xml,.jpg,.jpeg,.png,.webp,.heic,.heif,.avif,.gif,.bmp,.tif,.tiff,.svg";

export interface ImageDescriptionText {
  transparency: string;
  openedAs: (format: string, size?: string) => string;
  page: (page: number, pages: number) => string;
}

/** The format the person chose (HEIC, TIFF…), not the JPEG or PNG made from it. */
export function imageFormatLabel(image: InspectedImage): string {
  return FORMAT_LABELS[image.source?.format ?? image.format];
}

/** The chosen file's name. */
export function imageName(image: InspectedImage): string {
  return image.source?.name ?? image.file.name;
}

/** e.g. "JPEG · 1200 × 800 px · 340 KB", or "HEIC · 4032 × 3024 px · 2.1 MB · opened as JPEG". */
export function describeImage(image: InspectedImage, text: ImageDescriptionText): string {
  const { source } = image;
  const parts = [imageFormatLabel(image)];
  if (source && source.pages > 1) parts.push(text.page(source.page + 1, source.pages));
  parts.push(formatDimensions(source?.width ?? image.width, source?.height ?? image.height), formatBytes(image.size));
  if (source) {
    const resized = source.width !== image.width || source.height !== image.height;
    parts.push(text.openedAs(FORMAT_LABELS[image.format], resized ? formatDimensions(image.width, image.height) : undefined));
  }
  if (image.hasAlpha) parts.push(text.transparency);
  return parts.join(" · ");
}

export function ImageInputPanel({
  image,
  error,
  inspecting,
  onSelect,
  onClear,
  disabled,
  title,
  art,
}: {
  image: InspectedImage | null;
  error: ProcessingError | null;
  inspecting: boolean;
  onSelect: (files: File[]) => void;
  onClear: () => void;
  disabled?: boolean;
  title?: string;
  art?: ReactNode;
}) {
  const { t } = useI18n();
  const replaceInput = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-3">
      {image ? (
        <>
          <SelectedFile
            name={imageName(image)}
            details={describeImage(image, t.image.input)}
            icon="image"
            onReplace={() => replaceInput.current?.click()}
            onRemove={onClear}
            disabled={disabled}
          />
          <input
            ref={replaceInput}
            type="file"
            accept={IMAGE_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length) onSelect(files);
            }}
          />
        </>
      ) : (
        <FileDropzone
          accept={IMAGE_ACCEPT}
          onFiles={onSelect}
          title={title ?? t.image.input.title}
          description={t.image.input.description(formatBytes(LIMITS.imageMaxBytes, 0))}
          disabled={disabled || inspecting}
          inputTestId="image-input"
          art={art ?? <DocumentArt type="photograph" className="h-16 w-16" />}
        />
      )}
      {inspecting ? (
        <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
          <Spinner className="h-4 w-4" /> {t.image.input.checking}
        </p>
      ) : null}
      {error ? <ErrorMessage error={error} /> : null}
    </div>
  );
}
