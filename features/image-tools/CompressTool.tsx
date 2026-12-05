"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Field";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { ImagePreview } from "@/components/workspace/ImagePreview";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import type { ImageFormat } from "@/lib/file-processing/detect";
import { formatBytes, formatDimensions, formatExactBytes } from "@/lib/file-processing/format";
import { processImage } from "@/lib/file-processing/image/processor";
import { useI18n } from "@/lib/i18n/client";
import { FormatHelp, FormatSelect } from "./FormatSelect";
import { ImageInputPanel } from "./ImageInputPanel";
import { ImageResult, type ImageToolResult } from "./ImageResult";
import { type SizeUnit, TargetSizeField, useTargetSize } from "./TargetSize";
import { useImageInput } from "./useImageInput";

export function CompressTool({ initialTarget, initialUnit }: { initialTarget?: number; initialUnit?: SizeUnit }) {
  const { t } = useI18n();
  const text = t.image.compress;
  const job = useProcessingJob<ImageToolResult & { targetBytes: number; targetLabel: string }>();
  const { reset } = job;
  const input = useImageInput(reset);
  useHandOff("compress-image", input.select);
  const { image } = input;

  const size = useTargetSize(initialTarget, initialUnit);
  const [format, setFormat] = useState<ImageFormat>("jpeg");
  const [allowResize, setAllowResize] = useState(true);

  const { valid: targetValid, bytes: targetBytes } = size;

  const start = () => {
    if (!image || !targetValid) return;
    void job.run(async ({ signal, message }) => {
      message(text.searching);
      const result = await processImage(
        image.file,
        {
          kind: "target-size",
          transform: { rotation: 0, output: { width: image.width, height: image.height } },
          format,
          target: { maxBytes: targetBytes },
          allowResize,
        },
        { signal, onProgress: (p) => message(text.tried(p.attempts, formatBytes(p.lastSize))) },
      );
      return { ...result, targetBytes, targetLabel: size.label };
    });
  };

  const state = job.state;
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <ImageInputPanel {...input} onSelect={input.select} onClear={input.clear} />
          {image ? <ImagePreview blob={image.file} alt={t.image.selectedAlt} caption={`${t.image.originalCaption} · ${formatDimensions(image.width, image.height)} · ${formatBytes(image.size)}`} /> : null}
        </div>
        <Card>
          <CardHeader title={t.common.settings} />
          <CardBody className="space-y-5">
            <TargetSizeField size={size} onChange={reset} />
            <div className="space-y-1.5">
              <FormatSelect value={format} onChange={(f) => { setFormat(f); reset(); }} />
              <FormatHelp format={format} />
            </div>
            <Checkbox
              label={text.reduceDimensions}
              description={text.reduceDimensionsHelp}
              checked={allowResize}
              onChange={(e) => {
                setAllowResize(e.target.checked);
                reset();
              }}
            />
            {image && !image.source && targetValid && image.size <= targetBytes && image.format === format ? (
              <Alert tone="success" live={false}>
                {text.alreadyUnder(formatBytes(image.size))}
              </Alert>
            ) : null}
            {format === "png" && !allowResize ? (
              <Alert tone="warning" live={false}>
                {text.pngLossless}
              </Alert>
            ) : null}
            <Button className="w-full" size="lg" onClick={start} disabled={!image || !targetValid} loading={job.running}>
              {text.button}
            </Button>
          </CardBody>
        </Card>
      </div>

      {state.status === "running" ? <ProcessingIndicator label={state.message ?? text.running} onCancel={job.cancel} /> : null}
      {state.status === "idle" && state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {state.status === "error" ? <ErrorMessage error={state.error} /> : null}
      {state.status === "success" && image ? (
        <ImageResult
          original={image}
          result={state.result}
          suffix="compressed"
          status={
            state.result.status === "met" ? (
              <Alert tone="success" title={t.common.withinLimit(formatBytes(state.result.size), state.result.targetLabel)}>
                {t.common.measured(formatExactBytes(state.result.size, t.format), formatExactBytes(state.result.targetBytes, t.format))}
                {state.result.scale < 1 ? ` ${text.reducedTo(Math.round(state.result.scale * 100))}` : ""}
              </Alert>
            ) : (
              <Alert tone="warning" title={text.missedTitle(state.result.targetLabel)}>
                {text.smallest({
                  size: formatBytes(state.result.size),
                  exact: formatExactBytes(state.result.size, t.format),
                  quality: state.result.quality !== undefined ? Math.round(state.result.quality * 100) : null,
                  scale: state.result.scale < 1 ? Math.round(state.result.scale * 100) : null,
                })}{" "}
                {allowResize ? text.lowestTried : text.allowReducing} {t.common.notMetSuffix}
              </Alert>
            )
          }
        />
      ) : null}
    </div>
  );
}
