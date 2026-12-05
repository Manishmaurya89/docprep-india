"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox, SegmentedControl, SelectField, TextField } from "@/components/ui/Field";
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
import type { PdfOutput } from "@/lib/file-processing/pdf/operations";
import {
  type NumberHorizontal,
  type NumberSize,
  type NumberStyle,
  type NumberVertical,
  DEFAULT_PAGE_NUMBERS,
  MAX_START,
  numberLabel,
  numberPages,
} from "@/lib/file-processing/pdf/page-numbers";
import { useI18n } from "@/lib/i18n/client";

const STYLES: NumberStyle[] = ["page-n-of-total", "page-n", "n-of-total", "n"];

export function PageNumbersTool() {
  const { t } = useI18n();
  const text = t.pageNumbers;
  const job = useProcessingJob<PdfOutput & { firstNumbered: number }>();
  const { reset } = job;
  const input = usePdfInput(reset);
  useHandOff("pdf-page-numbers", input.select);
  const { pdf } = input;

  const [vertical, setVertical] = useState<NumberVertical>(DEFAULT_PAGE_NUMBERS.vertical);
  const [horizontal, setHorizontal] = useState<NumberHorizontal>(DEFAULT_PAGE_NUMBERS.horizontal);
  const [style, setStyle] = useState<NumberStyle>(DEFAULT_PAGE_NUMBERS.style);
  const [size, setSize] = useState<NumberSize>(DEFAULT_PAGE_NUMBERS.size);
  const [startText, setStartText] = useState(String(DEFAULT_PAGE_NUMBERS.startAt));
  const [skipFirst, setSkipFirst] = useState(DEFAULT_PAGE_NUMBERS.skipFirst);

  const startAt = Number(startText);
  const startValid = /^\d{1,5}$/.test(startText.trim()) && startAt <= MAX_START;
  const options = { vertical, horizontal, style, size, startAt: startValid ? startAt : 1, skipFirst };
  const numbered = pdf ? numberPages(pdf.pageCount, options) : [];
  const lastNumber = options.startAt + Math.max(1, numbered.length) - 1;
  const sample = numbered[0]?.text ?? numberLabel(style, options.startAt, lastNumber);

  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    reset();
  };

  const start = () => {
    if (!pdf || !startValid || !numbered.length) return;
    void job.run(async () => {
      const { addPageNumbers } = await import("@/lib/file-processing/pdf/operations");
      const output = await addPageNumbers(pdf.bytes, options);
      return { ...output, firstNumbered: numbered[0]!.pageIndex };
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;
  const last = numbered.at(-1);

  return (
    <div className="space-y-6">
      <PdfInputPanel {...input} onSelect={input.select} onClear={input.clear} disabled={job.running} />

      {pdf ? (
        <Card>
          <CardHeader title={text.settingsTitle} />
          <CardBody className="grid gap-6 sm:grid-cols-[minmax(0,30rem)_9rem] sm:justify-between">
            <div className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <SegmentedControl
                  legend={text.verticalLegend}
                  value={vertical}
                  onChange={change(setVertical)}
                  options={[
                    { value: "top", label: text.vertical.top },
                    { value: "bottom", label: text.vertical.bottom },
                  ]}
                />
                <SegmentedControl
                  legend={text.horizontalLegend}
                  value={horizontal}
                  onChange={change(setHorizontal)}
                  options={[
                    { value: "left", label: text.horizontal.left },
                    { value: "center", label: text.horizontal.center },
                    { value: "right", label: text.horizontal.right },
                  ]}
                />
              </div>
              <SelectField label={text.styleLabel} hint={text.styleHint} value={style} onChange={(event) => change(setStyle)(event.target.value as NumberStyle)} disabled={job.running}>
                {STYLES.map((value) => (
                  <option key={value} value={value}>
                    {numberLabel(value, options.startAt, lastNumber)}
                  </option>
                ))}
              </SelectField>
              <SegmentedControl
                legend={text.sizeLegend}
                value={size}
                onChange={change(setSize)}
                options={[
                  { value: "small", label: text.sizes.small },
                  { value: "medium", label: text.sizes.medium },
                  { value: "large", label: text.sizes.large },
                ]}
              />
              <TextField
                label={text.startLabel}
                inputMode="numeric"
                value={startText}
                maxLength={5}
                disabled={job.running}
                error={startValid ? undefined : text.startError(MAX_START)}
                onChange={(event) => change(setStartText)(event.target.value)}
                fieldClassName="max-w-32"
              />
              <Checkbox label={text.skipFirst} description={text.skipFirstText} checked={skipFirst} disabled={job.running} onChange={(event) => change(setSkipFirst)(event.target.checked)} />
              <p className="text-sm text-fg-muted" data-testid="numbered-pages">
                {numbered.length && last ? text.summary(numbered.length, numbered[0]!.text, last.text) : text.nothing}
              </p>
              <Button className="w-full" size="lg" onClick={start} loading={job.running} disabled={!startValid || !numbered.length}>
                {text.button}
              </Button>
            </div>
            <PagePosition label={text.previewLabel} sample={sample} vertical={vertical} horizontal={horizontal} />
          </CardBody>
        </Card>
      ) : null}

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}
      {result && pdf ? (
        <PdfResult
          bytes={result.bytes}
          pageCount={result.pageCount}
          filename={outputName(pdf.file.name, "numbered", "pdf")}
          title={text.resultTitle}
          extraStats={[{ label: text.numberedStat, value: numbered.length }]}
        >
          <NumberedPage bytes={result.bytes} pageIndex={result.firstNumbered} caption={text.firstNumbered(result.firstNumbered + 1)} />
        </PdfResult>
      ) : null}
    </div>
  );
}

/** A small page showing where the number goes. */
function PagePosition({ label, sample, vertical, horizontal }: { label: string; sample: string; vertical: NumberVertical; horizontal: NumberHorizontal }) {
  const justify = { left: "justify-start", center: "justify-center", right: "justify-end" }[horizontal];
  return (
    <figure className="space-y-2" aria-hidden="true">
      <div className={`relative mx-auto flex aspect-[210/297] w-28 flex-col rounded-sm border border-border-strong bg-white p-2 shadow-card sm:w-full ${vertical === "top" ? "justify-start" : "justify-end"}`}>
        <div className="absolute inset-x-3 top-7 space-y-1.5">
          {[90, 75, 85, 60, 80].map((width) => (
            <div key={width} className="h-1 rounded-full bg-border" style={{ width: `${width}%` }} />
          ))}
        </div>
        <div className={`flex ${justify}`}>
          <span className="rounded-sm bg-accent-soft px-1 text-[0.6rem] font-semibold whitespace-nowrap text-accent">{sample}</span>
        </div>
      </div>
      <figcaption className="text-center text-xs text-fg-subtle">{label}</figcaption>
    </figure>
  );
}

function NumberedPage({ bytes, pageIndex, caption }: { bytes: Uint8Array; pageIndex: number; caption: string }) {
  const { doc } = usePdfDocument(bytes);
  return (
    <figure className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface-muted p-3">
      {doc ? <PdfThumbnail doc={doc} pageNumber={pageIndex + 1} width={260} /> : <div className="h-72 w-[260px] max-w-full" />}
      <figcaption className="text-xs text-fg-subtle">{caption}</figcaption>
    </figure>
  );
}
