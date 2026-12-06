"use client";

import { useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox, SegmentedControl, TextField } from "@/components/ui/Field";
import { DownloadButton } from "@/components/workspace/DownloadButton";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { ImagePreview } from "@/components/workspace/ImagePreview";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { StatList } from "@/components/workspace/StatList";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { TargetSizeField, useTargetSize } from "@/features/image-tools/TargetSize";
import { ImageInputPanel } from "@/features/image-tools/ImageInputPanel";
import { useImageInput } from "@/features/image-tools/useImageInput";
import type { InkColor } from "@/features/sign-pdf/signature-image";
import { formatBytes, formatDimensions, formatExactBytes } from "@/lib/file-processing/format";
import type { JoinArrangement } from "@/lib/file-processing/join-layout";
import { watermarkDate } from "@/lib/file-processing/watermark/layout";
import { useI18n } from "@/lib/i18n/client";
import type { JoinedImage } from "./compose-join";

const MAX_TEXT = 60;
const FILE_NAME = "photo-and-signature.jpg";

/** A photo and a signature on one JPG, for forms that ask for them together. */
export function JoinPhotoSignatureTool() {
  const { t, href } = useI18n();
  const text = t.joinPhotoSignature;
  const job = useProcessingJob<JoinedImage & { limit: string | null }>();
  const { reset } = job;
  const photo = useImageInput(reset);
  const signature = useImageInput(reset);
  useHandOff("join-photo-signature", (files) => {
    void photo.select(files.slice(0, 1));
    if (files[1]) void signature.select(files.slice(1, 2));
  });

  const [arrangement, setArrangement] = useState<JoinArrangement>("below");
  const [name, setName] = useState("");
  const [withDate, setWithDate] = useState(false);
  // Worked out on this device; only drawn on the picture.
  const [date, setDate] = useState(() => watermarkDate(new Date()));
  const [clean, setClean] = useState(true);
  const [ink, setInk] = useState<InkColor>("black");
  const [limit, setLimit] = useState(false);
  const size = useTargetSize(50, "KB");

  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    reset();
  };

  const ready = Boolean(photo.image && signature.image) && (!limit || size.valid);
  const start = () => {
    if (!photo.image || !signature.image || (limit && !size.valid)) return;
    const [photoImage, signatureImage] = [photo.image, signature.image];
    void job.run(async ({ signal }) => {
      const { joinPhotoSignature } = await import("./compose-join");
      const made = await joinPhotoSignature(
        photoImage,
        signatureImage,
        { arrangement, lines: [name, withDate ? date : ""], cleanInk: clean ? ink : null, maxBytes: limit ? size.bytes : null },
        signal,
      );
      return { ...made, limit: limit ? size.label : null };
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card data-testid="join-photo">
          <CardHeader title={text.photoTitle} />
          <CardBody>
            <ImageInputPanel {...photo} onSelect={photo.select} onClear={photo.clear} disabled={job.running} title={text.choosePhoto} art={<DocumentArt type="photograph" className="h-16 w-16" />} />
          </CardBody>
        </Card>
        <Card data-testid="join-signature">
          <CardHeader title={text.signatureTitle} />
          <CardBody className="space-y-4">
            <ImageInputPanel {...signature} onSelect={signature.select} onClear={signature.clear} disabled={job.running} title={text.chooseSignature} art={<DocumentArt type="signature" className="h-16 w-16" />} />
            <Checkbox label={text.clean} description={text.cleanText} checked={clean} disabled={job.running} onChange={(event) => change(setClean)(event.target.checked)} />
            {clean ? (
              <SegmentedControl
                legend={text.inkLegend}
                value={ink}
                onChange={change(setInk)}
                options={[
                  { value: "black", label: text.inks.black },
                  { value: "blue", label: text.inks.blue },
                ]}
              />
            ) : null}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title={text.settingsTitle} />
        <CardBody className="grid gap-6 sm:grid-cols-[minmax(0,30rem)_9rem] sm:justify-between">
          <div className="space-y-5">
            <SegmentedControl
              legend={text.arrangementLegend}
              value={arrangement}
              onChange={change(setArrangement)}
              options={[
                { value: "below", label: text.arrangements.below },
                { value: "beside", label: text.arrangements.beside },
              ]}
            />
            <TextField
              label={text.nameLabel}
              hint={text.nameHint}
              value={name}
              maxLength={MAX_TEXT}
              // Not added to the browser's form history: what is typed stays on this page only.
              autoComplete="off"
              disabled={job.running}
              onChange={(event) => change(setName)(event.target.value)}
            />
            <Checkbox label={text.addDate} description={text.addDateText} checked={withDate} disabled={job.running} onChange={(event) => change(setWithDate)(event.target.checked)} />
            {withDate ? (
              <TextField label={text.dateLabel} value={date} maxLength={30} autoComplete="off" disabled={job.running} onChange={(event) => change(setDate)(event.target.value)} fieldClassName="max-w-48" />
            ) : null}
            <Checkbox label={text.limit} description={text.limitText} checked={limit} disabled={job.running} onChange={(event) => change(setLimit)(event.target.checked)} />
            {limit ? <TargetSizeField size={size} onChange={reset} /> : null}
            <div className="space-y-2">
              <Button className="w-full" size="lg" onClick={start} loading={job.running} disabled={!ready}>
                {text.button}
              </Button>
              {!photo.image || !signature.image ? <p className="text-sm text-fg-subtle">{text.needBoth}</p> : null}
            </div>
          </div>
          <ArrangementPreview arrangement={arrangement} lines={(name.trim() ? 1 : 0) + (withDate && date.trim() ? 1 : 0)} photo={text.photoTitle} signature={text.signatureTitle} label={text.previewLabel} />
        </CardBody>
      </Card>

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}
      {result ? (
        <Card data-testid="join-result" data-status={result.status ?? "none"} data-output-size={result.blob.size}>
          <CardHeader title={text.resultTitle} actions={<DownloadButton blob={result.blob} filename={FILE_NAME} label={text.download} />} />
          <CardBody className="space-y-4">
            <StatList
              stats={[
                { label: text.dimensions, value: formatDimensions(result.width, result.height) },
                { label: text.fileSize, value: formatBytes(result.blob.size), detail: formatExactBytes(result.blob.size, t.format), emphasis: true },
                ...(result.limit ? [{ label: text.limitStat, value: result.limit }] : []),
              ]}
            />
            {result.status === "unreachable" ? <Alert tone="warning">{text.unreachable(result.limit ?? "")}</Alert> : null}
            <ImagePreview blob={result.blob} alt={text.resultAlt} maxHeight="32rem" />
            <ButtonLink href={href("/tools/photo-signature")} variant="secondary" icon="arrowRight">
              {text.separateLink}
            </ButtonLink>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}

/** A small drawing of where the photo, text and signature go. */
function ArrangementPreview({ arrangement, lines, photo, signature, label }: { arrangement: JoinArrangement; lines: number; photo: string; signature: string; label: string }) {
  const below = arrangement === "below";
  return (
    <figure className="space-y-2" aria-hidden="true">
      <div className={`mx-auto flex w-28 gap-1.5 rounded-sm border border-border-strong bg-white p-1.5 shadow-card sm:w-full ${below ? "flex-col" : "flex-row"}`}>
        <div className="flex flex-1 flex-col gap-1">
          <div className="flex aspect-[35/45] items-center justify-center rounded-[2px] border border-cat-image-line bg-cat-image text-[0.6rem] text-cat-image-ink">{photo}</div>
          {Array.from({ length: lines }, (_, i) => (
            <div key={i} className="mx-auto h-1 w-3/4 rounded-full bg-border-strong" />
          ))}
        </div>
        <div className={`flex flex-1 items-center justify-center rounded-[2px] border border-border-strong text-[0.6rem] text-fg-subtle ${below ? "aspect-[5/2]" : ""}`}>{signature}</div>
      </div>
      <figcaption className="text-center text-xs text-fg-subtle">{label}</figcaption>
    </figure>
  );
}
