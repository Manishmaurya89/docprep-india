"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox, SegmentedControl } from "@/components/ui/Field";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { PdfInputPanel } from "@/features/pdf-tools/PdfInputPanel";
import { PdfResult } from "@/features/pdf-tools/PdfResult";
import { PdfThumbnail } from "@/features/pdf-tools/PdfThumbnail";
import { usePdfDocument } from "@/features/pdf-tools/usePdfDocument";
import { usePdfInput } from "@/features/pdf-tools/usePdfInput";
import { outputName } from "@/lib/file-processing/filenames";
import { formatBytes } from "@/lib/file-processing/format";
import type { PaperSize, PdfOutput } from "@/lib/file-processing/pdf/operations";
import { useI18n } from "@/lib/i18n/client";

const MM = 72 / 25.4;
const MARGINS = { none: 0, small: 10 * MM, large: 20 * MM } as const;
type Margin = keyof typeof MARGINS;
const PAPER_LABELS: Record<PaperSize, string> = { a4: "A4", letter: "Letter", legal: "Legal" };

/** Puts every page on one paper size (A4, Letter or Legal), optionally cutting off white edges first. */
export function ResizePdfTool() {
  const { t } = useI18n();
  const text = t.resizePdf;
  const job = useProcessingJob<PdfOutput & { paper: PaperSize; trimmed: boolean }>();
  const { reset } = job;
  const input = usePdfInput(reset);
  useHandOff("resize-pdf", input.select);
  const { pdf } = input;
  const [paper, setPaper] = useState<PaperSize>("a4");
  const [margin, setMargin] = useState<Margin>("small");
  const [trim, setTrim] = useState(false);

  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    reset();
  };

  const start = () => {
    if (!pdf) return;
    void job.run(async ({ signal, progress }) => {
      let content;
      if (trim) {
        const { findPageContent } = await import("@/lib/file-processing/pdf/trim");
        content = await findPageContent(pdf.bytes, { signal, onProgress: (done, total) => progress({ done, total, label: text.looking }) });
      }
      const { fitPagesToPaper } = await import("@/lib/file-processing/pdf/operations");
      const output = await fitPagesToPaper(pdf.bytes, { paper, margin: MARGINS[margin], content });
      return { ...output, paper, trimmed: trim };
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
            <SegmentedControl
              legend={text.paperLegend}
              value={paper}
              onChange={change(setPaper)}
              options={(Object.keys(PAPER_LABELS) as PaperSize[]).map((value) => ({ value, label: PAPER_LABELS[value] }))}
            />
            <p className="-mt-3 text-xs text-fg-subtle">{text.paperSizes[paper]}</p>
            <SegmentedControl
              legend={text.marginLegend}
              value={margin}
              onChange={change(setMargin)}
              options={[
                { value: "none", label: text.margins.none },
                { value: "small", label: text.margins.small },
                { value: "large", label: text.margins.large },
              ]}
            />
            <Checkbox label={text.trim} description={text.trimText} checked={trim} disabled={job.running} onChange={(event) => change(setTrim)(event.target.checked)} />
            <Button className="w-full" size="lg" onClick={start} disabled={!pdf} loading={job.running}>
              {text.button(PAPER_LABELS[paper])}
            </Button>
          </CardBody>
        </Card>
      </div>

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} progress={job.state.progress} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}
      {result && pdf ? (
        <PdfResult
          bytes={result.bytes}
          pageCount={result.pageCount}
          filename={outputName(pdf.file.name, result.paper, "pdf")}
          originalSize={pdf.size}
          title={result.trimmed ? text.resultTrimmed(PAPER_LABELS[result.paper]) : text.resultTitle(PAPER_LABELS[result.paper])}
          extraStats={[{ label: text.paperStat, value: PAPER_LABELS[result.paper] }]}
        >
          <FirstPage bytes={result.bytes} caption={text.firstPage} />
          <p className="text-sm text-fg-muted">{text.notKept}</p>
        </PdfResult>
      ) : null}
    </div>
  );
}

function FirstPage({ bytes, caption }: { bytes: Uint8Array; caption: string }) {
  const { doc } = usePdfDocument(bytes);
  return (
    <figure className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface-muted p-3" data-testid="resized-preview">
      {doc ? <PdfThumbnail doc={doc} pageNumber={1} width={260} /> : <div className="h-72 w-[260px] max-w-full" />}
      <figcaption className="text-xs text-fg-subtle">{caption}</figcaption>
    </figure>
  );
}
