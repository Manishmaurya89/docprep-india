"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox, SegmentedControl, TextField } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Progress";
import { RichText } from "@/components/ui/RichText";
import { Slider } from "@/components/ui/Slider";
import { DownloadButton } from "@/components/workspace/DownloadButton";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { FileDropzone } from "@/components/workspace/FileDropzone";
import { ImagePreview } from "@/components/workspace/ImagePreview";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { SelectedFile } from "@/components/workspace/SelectedFile";
import { StatList } from "@/components/workspace/StatList";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { IMAGE_ACCEPT, describeImage } from "@/features/image-tools/ImageInputPanel";
import { useImageInput } from "@/features/image-tools/useImageInput";
import { PDF_ACCEPT } from "@/features/pdf-tools/inspect-pdf";
import { pdfDetails } from "@/features/pdf-tools/PdfInputPanel";
import { PdfResult } from "@/features/pdf-tools/PdfResult";
import { PdfThumbnail } from "@/features/pdf-tools/PdfThumbnail";
import { usePdfDocument } from "@/features/pdf-tools/usePdfDocument";
import { usePdfInput } from "@/features/pdf-tools/usePdfInput";
import { detectBlobFormat } from "@/lib/file-processing/detect";
import { outputName } from "@/lib/file-processing/filenames";
import { formatBytes, formatDimensions, formatExactBytes } from "@/lib/file-processing/format";
import { LIMITS } from "@/lib/file-processing/limits";
import type { PdfOutput } from "@/lib/file-processing/pdf/operations";
import { type WatermarkPattern, type WatermarkSize, watermarkDate, watermarkLines } from "@/lib/file-processing/watermark/layout";
import { handOff } from "@/lib/handoff";
import { useI18n } from "@/lib/i18n/client";
import { type WatermarkColor, type WatermarkedImage, measureLabel } from "./stamp";
import { type PreviewSource, WatermarkPreview } from "./WatermarkPreview";

/** Pages burned in at this resolution keep small print readable without making huge files. */
const FLATTEN_DPI = 150;
const MAX_TEXT = 80;

type Result = ({ kind: "image"; image: WatermarkedImage } | { kind: "pdf"; output: PdfOutput; flattened: boolean }) & { name: string; pattern: WatermarkPattern };

/** One drop zone for a photo or a PDF; the file's bytes decide which. */
function useDocumentInput(onChange: () => void) {
  const photo = useImageInput(onChange);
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

export function WatermarkTool() {
  const { t, locale, href } = useI18n();
  const text = t.watermark;
  const job = useProcessingJob<Result>();
  const { reset } = job;
  const input = useDocumentInput(reset);
  useHandOff("watermark", input.select);
  const { image, pdf } = input;
  const pdfPreview = usePdfDocument(pdf?.bytes ?? null);

  const [words, setWords] = useState<string>(text.phrases[0]!);
  const [withDate, setWithDate] = useState(true);
  // Worked out on this device when the page opens; only drawn on the preview and the file.
  const [today] = useState(() => watermarkDate(new Date()));
  const [pattern, setPattern] = useState<WatermarkPattern>("tile");
  const [size, setSize] = useState<WatermarkSize>("medium");
  const [color, setColor] = useState<WatermarkColor>("grey");
  const [strength, setStrength] = useState(40);
  const [flatten, setFlatten] = useState(false);

  const lines = useMemo(() => watermarkLines(words, withDate ? today : null), [words, withDate, today]);
  // Measured with this device's fonts; never during the server render.
  const box = useMemo(() => (lines.length && typeof document !== "undefined" ? measureLabel(lines) : null), [lines]);
  const style = useMemo(() => ({ color, strength: strength / 100 }), [color, strength]);
  const options = useMemo(() => ({ pattern, size }), [pattern, size]);
  const source = useMemo<PreviewSource | null>(
    () => (image ? { kind: "image", image } : pdfPreview.doc ? { kind: "pdf", doc: pdfPreview.doc } : null),
    [image, pdfPreview.doc],
  );

  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    reset();
  };

  const start = () => {
    if (!box || !lines.length || (!image && !pdf)) return;
    void job.run(async ({ signal, progress }) => {
      if (image) {
        const { watermarkImage } = await import("./stamp");
        const made = await watermarkImage(image, lines, style, options, signal);
        return { kind: "image", image: made, name: outputName(image.file.name, "watermarked", made.format === "jpeg" ? "jpg" : "png"), pattern };
      }
      const name = outputName(pdf!.file.name, "watermarked", "pdf");
      if (flatten) {
        const [{ rasterizePdf }, { stampPage }] = await Promise.all([import("@/lib/file-processing/pdf/rasterize"), import("./stamp")]);
        const output = await rasterizePdf(pdf!.bytes, {
          dpi: FLATTEN_DPI,
          quality: 0.85,
          signal,
          onProgress: (done, total) => progress({ done, total, label: text.burning }),
          drawOver: (ctx, shown, scale) => stampPage(ctx, shown, scale, lines, box, style, options),
        });
        return { kind: "pdf", output, name, flattened: true, pattern };
      }
      const [{ watermarkPdf }, { labelPng }] = await Promise.all([import("@/lib/file-processing/pdf/operations"), import("./stamp")]);
      const output = await watermarkPdf(pdf!.bytes, { png: await labelPng(lines, box, style), box }, options);
      return { kind: "pdf", output, name, flattened: false, pattern };
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;
  const hasFile = Boolean(image || pdf);

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        {image ? (
          <SelectedFile name={image.file.name} details={describeImage(image, t.image.input.transparency)} icon="image" onRemove={input.clear} disabled={job.running} />
        ) : pdf ? (
          <SelectedFile name={pdf.file.name} details={pdfDetails(pdf, t.pdf.input.details)} onRemove={input.clear} disabled={job.running} />
        ) : (
          <FileDropzone
            accept={`${IMAGE_ACCEPT},${PDF_ACCEPT}`}
            onFiles={input.select}
            title={text.inputTitle}
            description={text.inputText(formatBytes(LIMITS.imageMaxBytes, 0), formatBytes(LIMITS.pdfMaxBytes, 0))}
            disabled={input.inspecting}
            inputTestId="watermark-input"
            art={<DocumentArt type="identity-proof" className="h-16 w-16" />}
          />
        )}
        {input.inspecting ? (
          <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
            <Spinner className="h-4 w-4" /> {t.pdf.input.reading}
          </p>
        ) : null}
        {input.error ? <ErrorMessage error={input.error} /> : null}
        {input.error?.code === "pdf-encrypted" ? (
          <Alert tone="info" live={false}>
            <RichText text={text.lockedHint} locale={locale} />
          </Alert>
        ) : null}
      </div>

      {hasFile ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <Card>
            <CardHeader title={text.settingsTitle} description={text.settingsText} />
            <CardBody className="space-y-5">
              <div className="space-y-2">
                <TextField
                  label={text.wordsLabel}
                  hint={text.wordsHint}
                  value={words}
                  maxLength={MAX_TEXT}
                  // Not added to the browser's form history: what is typed here stays on this page only.
                  autoComplete="off"
                  disabled={job.running}
                  onChange={(event) => change(setWords)(event.target.value)}
                />
                <div className="flex flex-wrap gap-2" role="group" aria-label={text.phrasesLabel}>
                  {text.phrases.map((phrase) => (
                    <Button key={phrase} variant="secondary" size="sm" onClick={() => change(setWords)(phrase)} disabled={job.running} aria-pressed={words === phrase}>
                      {phrase}
                    </Button>
                  ))}
                </div>
              </div>
              <Checkbox label={text.addDate} description={text.addDateText} checked={withDate} disabled={job.running} onChange={(event) => change(setWithDate)(event.target.checked)} />
              <SegmentedControl
                legend={text.patternLegend}
                value={pattern}
                onChange={change(setPattern)}
                options={[
                  { value: "tile", label: text.patterns.tile },
                  { value: "single", label: text.patterns.single },
                ]}
              />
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
              <SegmentedControl
                legend={text.colorLegend}
                value={color}
                onChange={change(setColor)}
                options={[
                  { value: "grey", label: text.colors.grey },
                  { value: "red", label: text.colors.red },
                  { value: "blue", label: text.colors.blue },
                ]}
              />
              <Slider label={text.strength} value={strength} min={15} max={80} step={5} onChange={change(setStrength)} format={(value) => `${value}%`} hint={text.strengthHint} disabled={job.running} />
              {pdf ? <Checkbox label={text.flatten} description={text.flattenText} checked={flatten} disabled={job.running} onChange={(event) => change(setFlatten)(event.target.checked)} /> : null}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={text.previewTitle} />
            <CardBody className="space-y-4">
              {source && box ? (
                <WatermarkPreview
                  source={source}
                  lines={lines}
                  box={box}
                  style={style}
                  options={options}
                  label={text.previewLabel}
                  caption={pdf && pdf.pageCount > 1 ? text.everyPage(pdf.pageCount) : undefined}
                  failedText={t.pdf.previewUnavailable}
                />
              ) : pdfPreview.error ? (
                <ErrorMessage error={pdfPreview.error} />
              ) : !lines.length ? (
                <p className="text-sm text-fg-muted">{text.needWords}</p>
              ) : (
                <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
                  <Spinner className="h-4 w-4" /> {t.pdf.input.reading}
                </p>
              )}
              <Button className="w-full" size="lg" onClick={start} loading={job.running} disabled={!lines.length || !box}>
                {text.button}
              </Button>
            </CardBody>
          </Card>
        </div>
      ) : null}

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} progress={job.state.progress} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}

      {result?.kind === "image" ? (
        <Card data-testid="watermark-result" data-format={result.image.format} data-output-size={result.image.blob.size}>
          <CardHeader title={text.resultTitle} actions={<DownloadButton blob={result.image.blob} filename={result.name} label={text.download(result.image.format === "jpeg" ? "JPG" : "PNG")} />} />
          <CardBody className="space-y-4">
            <StatList
              stats={[
                { label: text.dimensions, value: formatDimensions(result.image.width, result.image.height) },
                { label: text.fileSize, value: formatBytes(result.image.blob.size), detail: formatExactBytes(result.image.blob.size, t.format), emphasis: true },
                { label: text.savedAs, value: result.image.format === "jpeg" ? "JPG" : "PNG" },
                { label: text.patternLegend, value: text.patterns[result.pattern] },
              ]}
            />
            <ImagePreview blob={result.image.blob} alt={text.resultAlt} maxHeight="32rem" />
            <div className="flex flex-wrap gap-2">
              <ButtonLink href={href("/tools/compress-image")} variant="secondary" icon="arrowRight" onClick={() => handOff(new File([result.image.blob], result.name, { type: result.image.blob.type }), "compress-image")}>
                {text.smaller}
              </ButtonLink>
              <ButtonLink href={href("/tools/images-to-pdf")} variant="ghost" icon="arrowRight" onClick={() => handOff(new File([result.image.blob], result.name, { type: result.image.blob.type }), "images-to-pdf")}>
                {text.toPdf}
              </ButtonLink>
            </div>
          </CardBody>
        </Card>
      ) : null}
      {result?.kind === "pdf" ? (
        <PdfResult
          bytes={result.output.bytes}
          pageCount={result.output.pageCount}
          filename={result.name}
          title={text.resultTitle}
          extraStats={[
            { label: text.watermarkStat, value: result.flattened ? text.burnedIn : text.onTop },
            { label: text.patternLegend, value: text.patterns[result.pattern] },
          ]}
        >
          <FirstPage bytes={result.output.bytes} caption={text.firstPage} />
          <ButtonLink
            href={href("/tools/compress-pdf")}
            variant="secondary"
            icon="arrowRight"
            onClick={() => handOff(new File([result.output.bytes as Uint8Array<ArrayBuffer>], result.name, { type: "application/pdf" }), "compress-pdf")}
          >
            {text.smaller}
          </ButtonLink>
        </PdfResult>
      ) : null}
    </div>
  );
}

/** Page 1 of the new file, rendered from its own bytes, to check before downloading. */
function FirstPage({ bytes, caption }: { bytes: Uint8Array; caption: string }) {
  const { doc } = usePdfDocument(bytes);
  return (
    <figure className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface-muted p-3">
      {doc ? <PdfThumbnail doc={doc} pageNumber={1} width={260} /> : <div className="h-72 w-[260px] max-w-full" />}
      <figcaption className="text-xs text-fg-subtle">{caption}</figcaption>
    </figure>
  );
}
