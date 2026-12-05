"use client";

import { useEffect, useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import { Spinner } from "@/components/ui/Progress";
import { DownloadButton } from "@/components/workspace/DownloadButton";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { StatList } from "@/components/workspace/StatList";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { DocumentInputPanel, useDocumentInput } from "@/features/document-input/DocumentInput";
import { PdfResult } from "@/features/pdf-tools/PdfResult";
import { ProcessingError, detail, toProcessingError } from "@/lib/file-processing/errors";
import { outputName } from "@/lib/file-processing/filenames";
import { formatBytes, formatExactBytes } from "@/lib/file-processing/format";
import { readImageMetadata } from "@/lib/file-processing/image-metadata";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import { type FoundDetail, findImageDetails, removeImageDetails } from "@/lib/file-processing/metadata/image-details";
import { useI18n } from "@/lib/i18n/client";

const EXTENSIONS = { jpeg: "jpg", png: "png", webp: "webp" } as const;

type Result =
  | { kind: "image"; blob: Blob; name: string; removed: number; before: number }
  | { kind: "pdf"; bytes: Uint8Array; pageCount: number; name: string; removed: number; before: number };

async function imageBytes(image: InspectedImage): Promise<Uint8Array> {
  return new Uint8Array(await image.file.arrayBuffer());
}

/** The photo without its details, checked again before it is offered. */
async function cleanImage(image: InspectedImage): Promise<{ blob: Blob; removed: number }> {
  const bytes = await imageBytes(image);
  const removed = findImageDetails(bytes, image.format).length;
  const out = removeImageDetails(bytes, image.format, image.orientation);
  if (!out) throw new ProcessingError("corrupted", detail("detailsUnreadable", { name: image.file.name }));
  const before = readImageMetadata(bytes);
  const after = readImageMetadata(out);
  if (!after || after.width !== before?.width || after.height !== before.height || (after.orientation ?? 1) !== (image.orientation ?? 1)) {
    throw new ProcessingError("corrupted", detail("detailsUnreadable", { name: image.file.name }));
  }
  if (findImageDetails(out, image.format).length) throw new ProcessingError("unknown", detail("detailsRemain"));
  return { blob: new Blob([out as Uint8Array<ArrayBuffer>], { type: image.file.type || `image/${image.format}` }), removed };
}

export function RemoveDetailsTool() {
  const { t } = useI18n();
  const text = t.removeDetails;
  const job = useProcessingJob<Result>();
  const { reset } = job;
  // The details live in the original file, so HEIC, TIFF and the like are refused rather than converted.
  const input = useDocumentInput(reset, { convertImages: false });
  useHandOff("remove-metadata", input.select);
  const { image, pdf } = input;
  const source = image ?? pdf;

  // What the chosen file carries, read on this device whenever the file changes.
  const [scan, setScan] = useState<{ source: typeof source; found: FoundDetail[] | null; error: ProcessingError | null } | null>(null);
  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    (async () => {
      if ("format" in source) return findImageDetails(await imageBytes(source), source.format);
      const { readPdfDetails } = await import("@/lib/file-processing/pdf/operations");
      return readPdfDetails(source.bytes);
    })()
      .then((found) => !cancelled && setScan({ source, found, error: null }))
      .catch((error: unknown) => !cancelled && setScan({ source, found: null, error: toProcessingError(error) }));
    return () => {
      cancelled = true;
    };
  }, [source]);
  const current = scan?.source === source ? scan : null;
  const found = current?.found ?? null;

  const start = () => {
    if (!source) return;
    void job.run(async () => {
      if (image) {
        const { blob, removed } = await cleanImage(image);
        return { kind: "image", blob, removed, before: image.size, name: outputName(image.file.name, "clean", EXTENSIONS[image.format]) };
      }
      const { removePdfDetails } = await import("@/lib/file-processing/pdf/operations");
      const output = await removePdfDetails(pdf!.bytes);
      return { kind: "pdf", ...output, before: pdf!.size, name: outputName(pdf!.file.name, "clean", "pdf") };
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;
  const hasLocation = found?.some((item) => item.kind === "location");

  return (
    <div className="space-y-6">
      <DocumentInputPanel input={input} title={text.inputTitle} art={<DocumentArt type="photograph" className="h-16 w-16" />} inputTestId="details-input" disabled={job.running} />

      {source ? (
        <Card data-testid="found-details" data-count={found?.length}>
          <CardHeader title={text.foundTitle} description={found?.length ? text.foundText(found.length) : undefined} />
          <CardBody className="space-y-4">
            {!current ? (
              <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
                <Spinner className="h-4 w-4" /> {text.checking}
              </p>
            ) : null}
            {current?.error ? <ErrorMessage error={current.error} /> : null}
            {found && !found.length ? (
              <Alert tone="success" live={false}>
                {text.nothingFound}
              </Alert>
            ) : null}
            {hasLocation ? (
              <Alert tone="warning" live={false}>
                {text.locationWarning}
              </Alert>
            ) : null}
            {found?.length ? (
              <>
                <dl className="divide-y divide-border rounded-lg border border-border">
                  {found.map((item, index) => (
                    <div key={`${item.kind}-${index}`} className={cn("grid gap-1 px-3 py-2.5 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-4", item.kind === "location" && "bg-warning-soft")}>
                      <dt className="text-sm font-medium text-fg">{text.details[item.kind]}</dt>
                      <dd className="text-sm break-words text-fg-muted">{item.value ?? text.present}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-sm text-fg-muted">{image ? text.keptImage : text.keptPdf}</p>
                <Button className="w-full sm:w-auto" size="lg" onClick={start} loading={job.running}>
                  {text.button}
                </Button>
              </>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} onCancel={job.cancel} /> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}

      {result?.kind === "image" ? (
        <Card data-testid="clean-result" data-output-size={result.blob.size}>
          <CardHeader title={text.resultTitle} actions={<DownloadButton blob={result.blob} filename={result.name} label={text.download} />} />
          <CardBody className="space-y-4">
            <StatList
              stats={[
                { label: text.removed, value: text.removedValue(result.removed), emphasis: true },
                { label: text.picture, value: text.pictureSame },
                { label: text.fileSize, value: formatBytes(result.blob.size), detail: formatExactBytes(result.blob.size, t.format) },
                { label: text.before, value: formatBytes(result.before) },
              ]}
            />
            <Alert tone="success" live={false}>
              {text.checkedAgain}
            </Alert>
          </CardBody>
        </Card>
      ) : null}
      {result?.kind === "pdf" ? (
        <PdfResult bytes={result.bytes} pageCount={result.pageCount} filename={result.name} title={text.resultTitle} extraStats={[{ label: text.removed, value: text.removedValue(result.removed) }, { label: text.before, value: formatBytes(result.before) }]}>
          <Alert tone="success" live={false}>
            {text.checkedAgain}
          </Alert>
        </PdfResult>
      ) : null}
    </div>
  );
}
