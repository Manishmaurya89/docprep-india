"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { SegmentedControl, TextField } from "@/components/ui/Field";
import { DownloadButton } from "@/components/workspace/DownloadButton";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { ImagePreview } from "@/components/workspace/ImagePreview";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { StatList } from "@/components/workspace/StatList";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { ImageInputPanel, imageFormatLabel } from "@/features/image-tools/ImageInputPanel";
import { useImageInput } from "@/features/image-tools/useImageInput";
import { FORMAT_LABELS } from "@/lib/file-processing/detect";
import { outputName } from "@/lib/file-processing/filenames";
import { formatBytes, formatDimensions, formatExactBytes } from "@/lib/file-processing/format";
import { MAX_DPI, MIN_DPI, formatPrintedSize, isValidDpi } from "@/lib/file-processing/print-size";
import { useI18n } from "@/lib/i18n/client";
import { type DpiCopy, type DpiFormat, keepsPixels } from "./dpi-copy";

const PRESETS = ["72", "96", "150", "200", "300", "600"] as const;
type Choice = (typeof PRESETS)[number] | "other";

const label = (format: DpiFormat) => (format === "jpeg" ? "JPG" : "PNG");

/**
 * Sets the DPI written in a photo, so it prints at a known size. JPG and PNG
 * keep every pixel; only the header changes (and hidden details go).
 */
export function ChangeDpiTool() {
  const { t, href } = useI18n();
  const text = t.changeDpi;
  const job = useProcessingJob<DpiCopy & { name: string }>();
  const { reset } = job;
  const input = useImageInput(reset);
  useHandOff("change-dpi", input.select);
  const { image } = input;
  const [choice, setChoice] = useState<Choice>("300");
  const [custom, setCustom] = useState("");
  const [format, setFormat] = useState<DpiFormat>("jpeg");

  const dpi = choice === "other" ? Number(custom) : Number(choice);
  const valid = isValidDpi(dpi);
  const lossless = image ? keepsPixels(image) : true;
  const target: DpiFormat = image && lossless ? (image.format as DpiFormat) : image?.hasAlpha && format === "jpeg" ? "png" : format;

  const start = () => {
    if (!image || !valid) return;
    void job.run(async ({ signal }) => {
      const { makeDpiCopy } = await import("./dpi-copy");
      const made = await makeDpiCopy(image, dpi, target, signal);
      return { ...made, name: outputName(image.source?.name ?? image.file.name, `${dpi}dpi`, made.format === "jpeg" ? "jpg" : "png") };
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <ImageInputPanel {...input} onSelect={input.select} onClear={input.clear} />
          {image ? (
            <ImagePreview blob={image.file} alt={t.image.selectedAlt} caption={`${imageFormatLabel(image)} · ${formatDimensions(image.width, image.height)} · ${formatBytes(image.size)}`} />
          ) : null}
        </div>
        <Card>
          <CardHeader title={text.settingsTitle} description={image ? (image.dpi && !image.source ? text.current(image.dpi.x) : text.currentNone) : undefined} />
          <CardBody className="space-y-5">
            <SegmentedControl
              legend={text.legend}
              value={choice}
              onChange={(value) => {
                setChoice(value);
                reset();
              }}
              options={[...PRESETS.map((value) => ({ value, label: value })), { value: "other" as const, label: text.other }]}
            />
            {choice === "other" ? (
              <TextField
                label={text.custom}
                hint={text.customHint(MIN_DPI, MAX_DPI)}
                error={custom && !valid ? text.invalid(MIN_DPI, MAX_DPI) : undefined}
                type="number"
                inputMode="numeric"
                min={MIN_DPI}
                max={MAX_DPI}
                value={custom}
                onChange={(event) => {
                  setCustom(event.target.value);
                  reset();
                }}
              />
            ) : null}
            {image && valid ? <p className="text-sm text-fg-muted" data-testid="printed-size">{text.printed(formatPrintedSize(image.width, image.height, dpi))}</p> : null}
            {image && !lossless ? (
              <>
                <SegmentedControl
                  legend={text.formatLegend}
                  value={target}
                  onChange={(value) => {
                    setFormat(value);
                    reset();
                  }}
                  options={[
                    { value: "jpeg", label: "JPG", disabled: image.hasAlpha },
                    { value: "png", label: "PNG" },
                  ]}
                />
                <Alert tone="info" live={false}>
                  {image.source ? t.image.convert.opened(FORMAT_LABELS[image.source.format]) : text.webpNote}
                </Alert>
              </>
            ) : null}
            <Button className="w-full" size="lg" onClick={start} disabled={!image || !valid} loading={job.running}>
              {valid ? text.button(dpi) : text.buttonIdle}
            </Button>
          </CardBody>
        </Card>
      </div>

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}
      {result ? (
        <Card data-testid="dpi-result" data-dpi={result.dpi}>
          <CardHeader title={text.resultTitle(result.dpi)} actions={<DownloadButton blob={result.blob} filename={result.name} label={text.download(label(result.format))} />} />
          <CardBody className="space-y-4">
            <StatList
              stats={[
                { label: text.dpiStat, value: `${result.dpi} DPI`, emphasis: true },
                { label: text.pixels, value: formatDimensions(result.width, result.height) },
                { label: text.printedStat, value: formatPrintedSize(result.width, result.height, result.dpi) },
                { label: text.fileSize, value: formatBytes(result.blob.size), detail: formatExactBytes(result.blob.size, t.format) },
              ]}
            />
            <p className="text-sm text-fg-muted">{result.samePixels ? text.samePixels : text.newCopy(label(result.format))}</p>
            <ImagePreview blob={result.blob} alt={text.resultAlt} maxHeight="24rem" />
            <div className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
              <span>{text.pixelsHint}</span>
              <ButtonLink href={href("/tools/photo-signature")} variant="secondary" size="sm" icon="arrowRight">
                {text.pixelsLink}
              </ButtonLink>
            </div>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
