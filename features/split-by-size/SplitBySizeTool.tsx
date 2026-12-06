"use client";

import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DownloadButton } from "@/components/workspace/DownloadButton";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { TargetSizeField, useTargetSize } from "@/features/image-tools/TargetSize";
import { PdfInputPanel } from "@/features/pdf-tools/PdfInputPanel";
import { pdfBlob } from "@/features/pdf-tools/PdfResult";
import { usePdfInput } from "@/features/pdf-tools/usePdfInput";
import { baseName } from "@/lib/file-processing/filenames";
import { formatBytes, formatExactBytes } from "@/lib/file-processing/format";
import type { SizedPart } from "@/lib/file-processing/pdf/operations";
import { useI18n } from "@/lib/i18n/client";

/** Upload limits PDF forms often have. */
const PDF_LIMITS = [
  { label: "500 KB", kb: 500 },
  { label: "1 MB", kb: 1000 },
  { label: "2 MB", kb: 2000 },
  { label: "5 MB", kb: 5000 },
  { label: "10 MB", kb: 10000 },
];

interface Result {
  parts: SizedPart[];
  zip: Blob | null;
  limit: string;
}

/** Cuts a PDF into parts, in page order, each under a size limit. */
export function SplitBySizeTool() {
  const { t, href } = useI18n();
  const text = t.splitBySize;
  const job = useProcessingJob<Result>();
  const { reset } = job;
  const input = usePdfInput(reset);
  useHandOff("split-pdf-by-size", input.select);
  const { pdf } = input;
  const size = useTargetSize(2, "MB");
  const base = pdf ? baseName(pdf.file.name) : "document";
  const partName = (part: SizedPart) => `${base}-part-${part.label}.pdf`;

  const start = () => {
    if (!pdf || !size.valid) return;
    const limit = size.label;
    void job.run(async ({ signal, progress }) => {
      const { splitPdfBySize } = await import("@/lib/file-processing/pdf/operations");
      const parts = await splitPdfBySize(pdf.bytes, size.bytes, { signal, onProgress: (done, total) => progress({ done, total, label: text.running }) });
      let zip: Blob | null = null;
      if (parts.length > 1) {
        const { createZip } = await import("@/lib/file-processing/zip");
        zip = new Blob([createZip(parts.map((part) => ({ name: partName(part), data: part.bytes }))) as BlobPart], { type: "application/zip" });
      }
      return { parts, zip, limit };
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <PdfInputPanel {...input} onSelect={input.select} onClear={input.clear} disabled={job.running} />
        <Card>
          <CardHeader title={text.settingsTitle} description={pdf ? text.fileIs(formatBytes(pdf.size), pdf.pageCount) : undefined} />
          <CardBody className="space-y-5">
            <TargetSizeField size={size} label={text.maxLabel} onChange={reset} presets={PDF_LIMITS} />
            <Button className="w-full" size="lg" onClick={start} disabled={!pdf || !size.valid} loading={job.running}>
              {size.valid ? text.button(size.label) : text.buttonIdle}
            </Button>
          </CardBody>
        </Card>
      </div>

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} progress={job.state.progress} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}
      {result ? (
        <Card data-testid="size-split-result" data-parts={result.parts.length}>
          <CardHeader
            title={result.parts.length === 1 && !result.parts[0]!.overLimit ? text.alreadyUnder(result.limit) : text.resultTitle(result.parts.length, result.limit)}
            actions={result.zip ? <DownloadButton blob={result.zip} filename={`${base}-parts.zip`} label={text.downloadZip} /> : null}
          />
          <ul className="divide-y divide-border">
            {result.parts.map((part, index) => (
              <li key={part.label} className="space-y-2 px-4 py-3 sm:px-5" data-testid="size-split-part" data-over-limit={part.overLimit || undefined}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-fg">{text.part(index + 1, text.pages(part.range.start, part.range.end))}</p>
                    <p className="tabular text-xs text-fg-subtle">
                      {formatBytes(part.bytes.length)} · {formatExactBytes(part.bytes.length, t.format)}
                    </p>
                  </div>
                  <DownloadButton blob={pdfBlob(part.bytes)} filename={partName(part)} variant="secondary" label={t.common.download} />
                </div>
                {part.overLimit ? (
                  <Alert tone="warning" live={false}>
                    <p>{text.overLimit(part.range.start, formatBytes(part.bytes.length))}</p>
                    <ButtonLink href={href("/tools/compress-pdf")} variant="secondary" size="sm" icon="arrowRight" className="mt-2">
                      {text.compressLink}
                    </ButtonLink>
                  </Alert>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
