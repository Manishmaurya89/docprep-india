"use client";

import { useMemo, useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { SegmentedControl } from "@/components/ui/Field";
import { RichText } from "@/components/ui/RichText";
import { DownloadButton } from "@/components/workspace/DownloadButton";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { ImagePreview } from "@/components/workspace/ImagePreview";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { StatList } from "@/components/workspace/StatList";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { DocumentInputPanel, useDocumentInput } from "@/features/document-input/DocumentInput";
import type { PreviewSource } from "@/features/document-input/preview-base";
import { PdfResult } from "@/features/pdf-tools/PdfResult";
import { PdfThumbnail } from "@/features/pdf-tools/PdfThumbnail";
import { usePdfDocument } from "@/features/pdf-tools/usePdfDocument";
import { outputName } from "@/lib/file-processing/filenames";
import { formatBytes, formatDimensions, formatExactBytes } from "@/lib/file-processing/format";
import type { Darkness } from "@/lib/file-processing/image/tone";
import type { PdfOutput } from "@/lib/file-processing/pdf/operations";
import { handOff } from "@/lib/handoff";
import { useI18n } from "@/lib/i18n/client";
import { TonePreview } from "./TonePreview";
import type { TonedImage, ToneMode } from "./tone-file";

/** Grey pages are photos of paper: JPEG at the usual flatten resolution. */
const GREY_DPI = 150;
/** Black and white pages are 1 bit per pixel, so they can be sharper for the same size. */
const BW_DPI = 200;

type Result = { kind: "image"; image: TonedImage; name: string; mode: ToneMode } | { kind: "pdf"; output: PdfOutput; name: string; mode: ToneMode };

/** Makes a photo or PDF grey, or only black and white like a photocopy. */
export function BlackAndWhiteTool() {
  const { t, locale, href } = useI18n();
  const text = t.blackAndWhite;
  const job = useProcessingJob<Result>();
  const { reset } = job;
  const input = useDocumentInput(reset);
  useHandOff("black-and-white", input.select);
  const { image, pdf } = input;
  const pdfPreview = usePdfDocument(pdf?.bytes ?? null);
  const [mode, setMode] = useState<ToneMode>("bw");
  const [darkness, setDarkness] = useState<Darkness>("normal");
  const source = useMemo<PreviewSource | null>(
    () => (image ? { kind: "image", image } : pdfPreview.doc ? { kind: "pdf", doc: pdfPreview.doc } : null),
    [image, pdfPreview.doc],
  );

  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    reset();
  };

  const suffix = mode === "grey" ? "grey" : "bw";
  const start = () => {
    if (!image && !pdf) return;
    void job.run(async ({ signal, progress }) => {
      if (image) {
        const { toneImage } = await import("./tone-file");
        const made = await toneImage(image, mode, darkness, signal);
        return { kind: "image", image: made, name: outputName(image.source?.name ?? image.file.name, suffix, made.format === "jpeg" ? "jpg" : "png"), mode };
      }
      const [{ rasterizePdf }, { applyTone }] = await Promise.all([import("@/lib/file-processing/pdf/rasterize"), import("./tone-file")]);
      const output = await rasterizePdf(pdf!.bytes, {
        dpi: mode === "grey" ? GREY_DPI : BW_DPI,
        quality: 0.85,
        encode: mode === "grey" ? "jpeg" : "bilevel",
        signal,
        onProgress: (done, total) => progress({ done, total, label: text.pageProgress }),
        drawOver: (ctx) => applyTone(ctx, mode, darkness),
      });
      return { kind: "pdf", output, name: outputName(pdf!.file.name, suffix, "pdf"), mode };
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;
  const hasFile = Boolean(image || pdf);

  return (
    <div className="space-y-6">
      <DocumentInputPanel input={input} title={text.inputTitle} art={<DocumentArt type="educational-certificate" className="h-16 w-16" />} inputTestId="tone-input" disabled={job.running}>
        {input.error?.code === "pdf-encrypted" ? (
          <Alert tone="info" live={false}>
            <RichText text={text.lockedHint} locale={locale} />
          </Alert>
        ) : null}
      </DocumentInputPanel>

      {hasFile ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
          <Card>
            <CardHeader title={text.settingsTitle} />
            <CardBody className="space-y-5">
              <SegmentedControl
                legend={text.modeLegend}
                value={mode}
                onChange={change(setMode)}
                options={[
                  { value: "bw", label: text.modes.bw },
                  { value: "grey", label: text.modes.grey },
                ]}
              />
              <p className="-mt-3 text-sm text-fg-muted">{text.modeHints[mode]}</p>
              {mode === "bw" ? (
                <>
                  <SegmentedControl
                    legend={text.darknessLegend}
                    value={darkness}
                    onChange={change(setDarkness)}
                    options={[
                      { value: "lighter", label: text.darkness.lighter },
                      { value: "normal", label: text.darkness.normal },
                      { value: "darker", label: text.darkness.darker },
                    ]}
                  />
                  <p className="-mt-3 text-sm text-fg-muted">{text.darknessHint}</p>
                </>
              ) : null}
              {pdf ? <p className="text-sm text-fg-muted">{text.pdfNote}</p> : null}
              <Button className="w-full" size="lg" onClick={start} loading={job.running} disabled={!hasFile}>
                {text.button[mode]}
              </Button>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={text.previewTitle} />
            <CardBody>
              {source ? (
                <TonePreview source={source} mode={mode} darkness={darkness} label={text.previewLabel} caption={pdf && pdf.pageCount > 1 ? text.everyPage(pdf.pageCount) : undefined} failedText={t.pdf.previewUnavailable} />
              ) : pdfPreview.error ? (
                <ErrorMessage error={pdfPreview.error} />
              ) : null}
            </CardBody>
          </Card>
        </div>
      ) : null}

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} progress={job.state.progress} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}

      {result?.kind === "image" ? (
        <Card data-testid="tone-result" data-format={result.image.format} data-mode={result.mode}>
          <CardHeader title={text.resultTitle[result.mode]} actions={<DownloadButton blob={result.image.blob} filename={result.name} label={text.download(result.image.format === "jpeg" ? "JPG" : "PNG")} />} />
          <CardBody className="space-y-4">
            <StatList
              stats={[
                { label: text.dimensions, value: formatDimensions(result.image.width, result.image.height) },
                { label: text.fileSize, value: formatBytes(result.image.blob.size), detail: formatExactBytes(result.image.blob.size, t.format), emphasis: true },
                { label: text.savedAs, value: result.image.format === "jpeg" ? "JPG" : "PNG" },
              ]}
            />
            <ImagePreview blob={result.image.blob} alt={text.resultAlt} maxHeight="32rem" />
            <ButtonLink href={href("/tools/compress-image")} variant="secondary" icon="arrowRight" onClick={() => handOff(new File([result.image.blob], result.name, { type: result.image.blob.type }), "compress-image")}>
              {text.smaller}
            </ButtonLink>
          </CardBody>
        </Card>
      ) : null}
      {result?.kind === "pdf" ? (
        <PdfResult bytes={result.output.bytes} pageCount={result.output.pageCount} filename={result.name} originalSize={pdf?.size} title={text.resultTitle[result.mode]}>
          <FirstPage bytes={result.output.bytes} caption={text.firstPage} />
        </PdfResult>
      ) : null}
    </div>
  );
}

function FirstPage({ bytes, caption }: { bytes: Uint8Array; caption: string }) {
  const { doc } = usePdfDocument(bytes);
  return (
    <figure className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface-muted p-3">
      {doc ? <PdfThumbnail doc={doc} pageNumber={1} width={260} /> : <div className="h-72 w-[260px] max-w-full" />}
      <figcaption className="text-xs text-fg-subtle">{caption}</figcaption>
    </figure>
  );
}
