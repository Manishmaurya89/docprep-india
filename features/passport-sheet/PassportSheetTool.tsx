"use client";

import { useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox, SegmentedControl, SelectField, TextField } from "@/components/ui/Field";
import { DownloadButton } from "@/components/workspace/DownloadButton";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { ImagePreview } from "@/components/workspace/ImagePreview";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { StatList } from "@/components/workspace/StatList";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { CropEditor } from "@/features/image-tools/CropEditor";
import { ImageInputPanel } from "@/features/image-tools/ImageInputPanel";
import { useImageInput } from "@/features/image-tools/useImageInput";
import { baseName } from "@/lib/file-processing/filenames";
import { formatBytes, formatExactBytes } from "@/lib/file-processing/format";
import { type Rect, type Rotation, centeredCropForAspect, normalizeRotation, rotatedSize } from "@/lib/file-processing/image/geometry";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import {
  type MmSize,
  type PhotoSizeId,
  type SheetId,
  type SheetLayout,
  MAX_PHOTO_MM,
  MIN_PHOTO_MM,
  PHOTO_SIZES,
  SHEETS,
  isValidPhotoMm,
  layoutPhotoSheet,
} from "@/lib/file-processing/photo-sheet";
import { pixelsForMm } from "@/lib/file-processing/print-size";
import { useI18n } from "@/lib/i18n/client";
import { SHEET_DPI } from "./compose-sheet";

type Output = "jpg" | "pdf";

const SIZE_IDS: PhotoSizeId[] = ["35x45", "51x51", "20x25", "custom"];
const SHEET_IDS: SheetId[] = ["4x6", "5x7", "a4"];
const cm = (mm: number) => `${+(mm / 10).toFixed(2)}`;

interface Sheet {
  format: Output;
  blob: Blob;
  /** The sheet as a JPG, for the preview. */
  preview: Blob;
  count: number;
  sheetId: SheetId;
  photo: MmSize;
}

function cropFor(image: InspectedImage, rotation: Rotation, aspect: number): Rect {
  return centeredCropForAspect(rotatedSize(image, rotation), aspect);
}

/** Many copies of one passport photo on 4 × 6 in, 5 × 7 in or A4 paper, to print and cut. */
export function PassportSheetTool() {
  const { t, href } = useI18n();
  const text = t.passportSheet;
  const job = useProcessingJob<Sheet>();
  const { reset } = job;
  const input = useImageInput(reset);
  useHandOff("passport-photo-sheet", input.select);
  const { image } = input;

  const [sizeId, setSizeId] = useState<PhotoSizeId>("35x45");
  const [customWidth, setCustomWidth] = useState("35");
  const [customHeight, setCustomHeight] = useState("45");
  const [sheetId, setSheetId] = useState<SheetId>("4x6");
  const [countChoice, setCountChoice] = useState("max");
  const [cutLines, setCutLines] = useState(true);
  const [output, setOutput] = useState<Output>("jpg");
  const [rotation, setRotation] = useState<Rotation>(0);
  const [crop, setCrop] = useState<Rect>({ x: 0, y: 0, width: 1, height: 1 });

  const custom = { width: Number(customWidth), height: Number(customHeight) };
  const customValid = isValidPhotoMm(custom.width) && isValidPhotoMm(custom.height);
  const photo: MmSize | null = sizeId === "custom" ? (customValid ? custom : null) : PHOTO_SIZES[sizeId];
  const aspect = photo ? photo.width / photo.height : 35 / 45;

  // A new photo starts upright, with the photo shape centred on it.
  const [seenImage, setSeenImage] = useState(image);
  if (image !== seenImage) {
    setSeenImage(image);
    setRotation(0);
    if (image) setCrop(cropFor(image, 0, aspect));
  }
  // The crop follows the photo shape.
  const [seenAspect, setSeenAspect] = useState(aspect);
  if (aspect !== seenAspect) {
    setSeenAspect(aspect);
    if (image) setCrop(cropFor(image, rotation, aspect));
  }

  const most = photo ? layoutPhotoSheet(SHEETS[sheetId], photo).fits : 0;
  const count = countChoice === "max" || Number(countChoice) > most ? undefined : Number(countChoice);
  const layout = photo ? layoutPhotoSheet(SHEETS[sheetId], photo, { count }) : null;
  const canMake = Boolean(image && layout && layout.photos.length);

  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    reset();
  };

  const start = () => {
    if (!image || !layout || !photo || !layout.photos.length) return;
    void job.run(async ({ signal }) => {
      const { processImage } = await import("@/lib/file-processing/image/processor");
      const made = await processImage(
        image.file,
        { kind: "transform", transform: { rotation, crop, output: { width: pixelsForMm(photo.width, SHEET_DPI), height: pixelsForMm(photo.height, SHEET_DPI) } }, format: "jpeg", quality: 0.92 },
        { signal },
      );
      const { composeSheet } = await import("./compose-sheet");
      const jpg = new Blob([(await composeSheet(made.blob, layout, cutLines, signal)) as BlobPart], { type: "image/jpeg" });
      const common = { preview: jpg, count: layout.photos.length, sheetId, photo };
      if (output === "jpg") return { format: "jpg", blob: jpg, ...common };
      const { photoSheetPdf } = await import("@/lib/file-processing/pdf/operations");
      const pdf = await photoSheetPdf(new Uint8Array(await made.blob.arrayBuffer()), layout.sheet, layout.photos, cutLines);
      return { format: "pdf", blob: new Blob([pdf.bytes as BlobPart], { type: "application/pdf" }), ...common };
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;
  const fileName = result ? `${baseName(image?.source?.name ?? image?.file.name ?? "photo")}-${result.count}-photos-${result.sheetId}.${result.format}` : "";

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Card>
          <CardHeader title={text.photoTitle} description={image ? text.cropHelp : undefined} />
          <CardBody className="space-y-4">
            <ImageInputPanel {...input} onSelect={input.select} onClear={input.clear} disabled={job.running} title={text.choose} art={<DocumentArt type="photograph" className="h-16 w-16" />} />
            {image ? (
              <>
                <CropEditor
                  source={image.file}
                  fullSize={image}
                  rotation={rotation}
                  aspect={aspect}
                  crop={crop}
                  onCropChange={(next) => {
                    setCrop(next);
                    reset();
                  }}
                  disabled={job.running}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <IconButton
                    icon="rotateCcw"
                    label={t.image.crop.rotateLeft}
                    variant="secondary"
                    size="md"
                    disabled={job.running}
                    onClick={() => {
                      const next = normalizeRotation(rotation - 90);
                      setRotation(next);
                      setCrop(cropFor(image, next, aspect));
                      reset();
                    }}
                  />
                  <IconButton
                    icon="rotateCw"
                    label={t.image.crop.rotateRight}
                    variant="secondary"
                    size="md"
                    disabled={job.running}
                    onClick={() => {
                      const next = normalizeRotation(rotation + 90);
                      setRotation(next);
                      setCrop(cropFor(image, next, aspect));
                      reset();
                    }}
                  />
                  <span className="text-sm text-fg-muted">{text.backgroundHint}</span>
                  <ButtonLink href={href("/tools/photo-background")} variant="ghost" size="sm" icon="arrowRight">
                    {text.backgroundLink}
                  </ButtonLink>
                </div>
              </>
            ) : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={text.settingsTitle} />
          <CardBody className="space-y-5">
            <SelectField label={text.sizeLabel} value={sizeId} disabled={job.running} onChange={(event) => change(setSizeId)(event.target.value as PhotoSizeId)}>
              {SIZE_IDS.map((id) => (
                <option key={id} value={id}>
                  {text.sizes[id]}
                </option>
              ))}
            </SelectField>
            {sizeId === "custom" ? (
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  label={text.widthMm}
                  type="number"
                  inputMode="decimal"
                  min={MIN_PHOTO_MM}
                  max={MAX_PHOTO_MM}
                  value={customWidth}
                  error={isValidPhotoMm(custom.width) ? undefined : text.mmRange(MIN_PHOTO_MM, MAX_PHOTO_MM)}
                  onChange={(event) => change(setCustomWidth)(event.target.value)}
                />
                <TextField
                  label={text.heightMm}
                  type="number"
                  inputMode="decimal"
                  min={MIN_PHOTO_MM}
                  max={MAX_PHOTO_MM}
                  value={customHeight}
                  error={isValidPhotoMm(custom.height) ? undefined : text.mmRange(MIN_PHOTO_MM, MAX_PHOTO_MM)}
                  onChange={(event) => change(setCustomHeight)(event.target.value)}
                />
              </div>
            ) : null}
            <SegmentedControl
              legend={text.sheetLegend}
              value={sheetId}
              onChange={change(setSheetId)}
              options={SHEET_IDS.map((id) => ({ value: id, label: text.sheets[id] }))}
            />
            <SelectField label={text.countLabel} value={count === undefined ? "max" : String(count)} disabled={job.running || !most} onChange={(event) => change(setCountChoice)(event.target.value)}>
              <option value="max">{text.countMax(most)}</option>
              {Array.from({ length: Math.max(0, most - 1) }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </SelectField>
            <Checkbox label={text.cutLines} description={text.cutLinesText} checked={cutLines} disabled={job.running} onChange={(event) => change(setCutLines)(event.target.checked)} />
            <SegmentedControl
              legend={text.outputLegend}
              value={output}
              onChange={change(setOutput)}
              options={[
                { value: "jpg", label: "JPG" },
                { value: "pdf", label: "PDF" },
              ]}
              hint={text.outputHints[output]}
            />
            {layout ? (
              <SheetPreview layout={layout} label={text.previewLabel} />
            ) : null}
            <p className="text-sm text-fg-muted" data-testid="sheet-summary">
              {layout && photo ? (layout.photos.length ? text.summary(layout.photos.length, `${cm(photo.width)} × ${cm(photo.height)} cm`, text.sheets[sheetId]) : text.tooBig) : text.needSize}
            </p>
            <Button className="w-full" size="lg" onClick={start} loading={job.running} disabled={!canMake}>
              {text.button}
            </Button>
          </CardBody>
        </Card>
      </div>

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}
      {result ? (
        <Card data-testid="sheet-result" data-format={result.format} data-count={result.count}>
          <CardHeader title={text.resultTitle(result.count)} actions={<DownloadButton blob={result.blob} filename={fileName} label={text.download(result.format.toUpperCase())} />} />
          <CardBody className="space-y-4">
            <StatList
              stats={[
                { label: text.photosStat, value: result.count, emphasis: true },
                { label: text.photoSizeStat, value: `${cm(result.photo.width)} × ${cm(result.photo.height)} cm` },
                { label: text.sheetStat, value: text.sheets[result.sheetId] },
                { label: text.fileSize, value: formatBytes(result.blob.size), detail: formatExactBytes(result.blob.size, t.format) },
              ]}
            />
            <ImagePreview blob={result.preview} alt={text.resultAlt} maxHeight="30rem" />
            <Alert tone="info" live={false}>
              {result.format === "pdf" ? text.printPdf : text.printJpg}
            </Alert>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}

/** A small sheet showing where the photos go. */
function SheetPreview({ layout, label }: { layout: SheetLayout; label: string }) {
  const { sheet, photos } = layout;
  return (
    <figure className="space-y-2" aria-hidden="true">
      <div className="relative mx-auto w-full max-w-56 rounded-sm border border-border-strong bg-white shadow-card" style={{ aspectRatio: `${sheet.width} / ${sheet.height}` }}>
        {photos.map((photo) => (
          <div
            key={`${photo.x},${photo.y}`}
            className="absolute rounded-[2px] border border-cat-image-line bg-cat-image"
            style={{
              left: `${(photo.x / sheet.width) * 100}%`,
              top: `${(photo.y / sheet.height) * 100}%`,
              width: `${(photo.width / sheet.width) * 100}%`,
              height: `${(photo.height / sheet.height) * 100}%`,
            }}
          />
        ))}
      </div>
      <figcaption className="text-center text-xs text-fg-subtle">{label}</figcaption>
    </figure>
  );
}
