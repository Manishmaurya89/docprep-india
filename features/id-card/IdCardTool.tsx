"use client";

import { useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox, SegmentedControl } from "@/components/ui/Field";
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
import { formatBytes, formatExactBytes } from "@/lib/file-processing/format";
import { type Rect, type Rotation, centeredCropForAspect, normalizeRotation, rotatedSize } from "@/lib/file-processing/image/geometry";
import { processImage } from "@/lib/file-processing/image/processor";
import type { InspectedImage } from "@/lib/file-processing/inspect";
import { type CardScale, CARD_ASPECT, ID_CARD_PAGE, POINTS_PER_MM, layoutCardSides, pixelsFor } from "@/lib/file-processing/pdf/id-card-layout";
import { handOff } from "@/lib/handoff";
import { useI18n } from "@/lib/i18n/client";
import { type PlacedSide, composeCardPage } from "./compose-page";

type Shape = "card" | "upright" | "free";
type Output = "pdf" | "jpg";

/** Each side is embedded at this resolution (or the photo's own, if lower), so small print stays sharp. */
const SIDE_DPI = 300;
const FILE_BASE = "id-card-both-sides";

const ASPECTS: Record<Shape, number | null> = { card: CARD_ASPECT, upright: 1 / CARD_ASPECT, free: null };

function cropFor(image: InspectedImage, rotation: Rotation, shape: Shape): Rect {
  return centeredCropForAspect(rotatedSize(image, rotation), ASPECTS[shape]);
}

/** One side of the card: its photo, rotation and crop. */
function useCardSide(onChange: () => void) {
  const input = useImageInput(onChange);
  const { image } = input;
  const [rotation, setRotation] = useState<Rotation>(0);
  const [shape, setShape] = useState<Shape>("card");
  const [crop, setCrop] = useState<Rect>({ x: 0, y: 0, width: 1, height: 1 });

  // A new photo starts upright, with the card shape centred on it.
  const [seenImage, setSeenImage] = useState(image);
  if (image !== seenImage) {
    setSeenImage(image);
    setRotation(0);
    if (image) setCrop(cropFor(image, 0, shape));
  }

  return {
    ...input,
    rotation,
    shape,
    crop,
    rotate(delta: number) {
      if (!image) return;
      const next = normalizeRotation(rotation + delta);
      setRotation(next);
      setCrop(cropFor(image, next, shape));
      onChange();
    },
    changeShape(next: Shape) {
      setShape(next);
      if (image) setCrop(cropFor(image, rotation, next));
      onChange();
    },
    changeCrop(next: Rect) {
      setCrop(next);
      onChange();
    },
  };
}

type CardSide = ReturnType<typeof useCardSide>;

interface MadePage {
  format: Output;
  blob: Blob;
  /** The page as a JPG, for the preview (the same picture the PDF holds). */
  preview: Blob;
  /** Printed size of the front, in millimetres. */
  cardMm: { width: number; height: number };
  blackWhite: boolean;
}

export function IdCardTool() {
  const { t, href } = useI18n();
  const text = t.idCard;
  const job = useProcessingJob<MadePage>();
  const { reset } = job;
  const front = useCardSide(reset);
  const back = useCardSide(reset);
  const [scale, setScale] = useState<CardScale>("actual");
  const [output, setOutput] = useState<Output>("pdf");
  const [blackWhite, setBlackWhite] = useState(false);

  // From the home page: the first photo is the front, the second the back.
  useHandOff("id-card-front-back", (files) => {
    void front.select(files.slice(0, 1));
    if (files[1]) void back.select(files.slice(1, 2));
  });

  const sides = [front, back].filter((side): side is CardSide & { image: InspectedImage } => side.image !== null);
  const placed = front.image ? layoutCardSides(sides.map((side) => side.crop), scale) : [];

  const start = () => {
    if (!front.image) return;
    void job.run(async ({ signal, progress }) => {
      const rendered: (PlacedSide & { width: number; height: number })[] = [];
      for (const [index, side] of sides.entries()) {
        progress({ done: index, total: sides.length, label: text.creating });
        const rect = placed[index]!;
        // Never enlarge: a small photo stays its own size and is scaled on the page.
        const width = Math.max(1, Math.min(side.crop.width, pixelsFor(rect.width, SIDE_DPI)));
        const height = Math.max(1, Math.round((width * side.crop.height) / side.crop.width));
        const result = await processImage(
          side.image.file,
          {
            kind: "transform",
            transform: { rotation: side.rotation, crop: side.crop, output: { width, height }, adjustments: blackWhite ? { grayscale: true } : undefined },
            format: "jpeg",
            quality: 0.9,
          },
          { signal },
        );
        rendered.push({ blob: result.blob, rect, width: result.width, height: result.height });
      }
      const page = new Blob([(await composeCardPage(rendered, signal)) as BlobPart], { type: "image/jpeg" });
      const cardMm = { width: placed[0]!.width / POINTS_PER_MM, height: placed[0]!.height / POINTS_PER_MM };
      if (output === "jpg") return { format: "jpg", blob: page, preview: page, cardMm, blackWhite };

      const { imagesOnOnePage } = await import("@/lib/file-processing/pdf/operations");
      const pdf = await imagesOnOnePage(
        await Promise.all(
          rendered.map(async (side) => ({ bytes: new Uint8Array(await side.blob.arrayBuffer()), format: "jpeg" as const, width: side.width, height: side.height, rect: side.rect })),
        ),
        ID_CARD_PAGE,
      );
      return { format: "pdf", blob: new Blob([pdf.bytes as BlobPart], { type: "application/pdf" }), preview: page, cardMm, blackWhite };
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <SideCard side={front} title={text.frontTitle} choose={text.chooseFront} disabled={job.running} testId="id-card-front" />
        <SideCard side={back} title={text.backTitle} description={text.backOptional} choose={text.chooseBack} disabled={job.running} testId="id-card-back" />
      </div>

      <Card>
        <CardHeader title={text.pageTitle} />
        <CardBody className="grid gap-6 sm:grid-cols-[minmax(0,30rem)_9rem] sm:justify-between">
          <div className="space-y-5">
            <SegmentedControl
              legend={text.sizeLegend}
              value={scale}
              onChange={(value) => {
                setScale(value);
                reset();
              }}
              options={[
                { value: "actual", label: text.sizes.actual },
                { value: "large", label: text.sizes.large },
              ]}
              hint={text.sizeHints[scale]}
            />
            <SegmentedControl
              legend={text.outputLegend}
              value={output}
              onChange={(value) => {
                setOutput(value);
                reset();
              }}
              options={[
                { value: "pdf", label: "PDF" },
                { value: "jpg", label: "JPG" },
              ]}
            />
            <Checkbox
              label={text.blackWhite}
              description={text.blackWhiteText}
              checked={blackWhite}
              onChange={(event) => {
                setBlackWhite(event.target.checked);
                reset();
              }}
            />
            <div className="space-y-2">
              <Button className="w-full" size="lg" onClick={start} loading={job.running} disabled={!front.image || front.inspecting || back.inspecting}>
                {text.create}
              </Button>
              {!front.image ? <p className="text-sm text-fg-subtle">{text.needFront}</p> : null}
            </div>
          </div>
          <PagePreview label={text.previewLabel} rects={placed} names={[text.front, text.back]} />
        </CardBody>
      </Card>

      {job.state.status === "running" ? <ProcessingIndicator label={text.creating} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}
      {result ? (
        <Card data-testid="id-card-result" data-format={result.format} data-output-size={result.blob.size}>
          <CardHeader
            title={text.resultTitle}
            actions={<DownloadButton blob={result.blob} filename={`${FILE_BASE}.${result.format}`} label={text.download(result.format.toUpperCase())} />}
          />
          <CardBody className="space-y-4">
            <StatList
              stats={[
                { label: text.page, value: "A4", detail: "210 × 297 mm" },
                { label: text.cardOnPaper, value: `${result.cardMm.width.toFixed(1)} × ${result.cardMm.height.toFixed(1)} mm` },
                { label: text.fileSize, value: formatBytes(result.blob.size), detail: formatExactBytes(result.blob.size, t.format), emphasis: true },
                { label: text.savedAs, value: result.format.toUpperCase(), detail: result.blackWhite ? text.blackWhite : text.colour },
              ]}
            />
            <ImagePreview blob={result.preview} alt={text.resultAlt} maxHeight="28rem" />
            <div className="space-y-1">
              <ButtonLink
                href={href(result.format === "pdf" ? "/tools/compress-pdf" : "/tools/compress-image")}
                variant="secondary"
                icon="arrowRight"
                onClick={() => {
                  const to = result.format === "pdf" ? "compress-pdf" : "compress-image";
                  handOff(new File([result.blob], `${FILE_BASE}.${result.format}`, { type: result.blob.type }), to);
                }}
              >
                {text.smaller}
              </ButtonLink>
              <p className="text-xs text-fg-subtle">{text.smallerText}</p>
            </div>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}

function SideCard({
  side,
  title,
  description,
  choose,
  disabled,
  testId,
}: {
  side: CardSide;
  title: string;
  description?: string;
  choose: string;
  disabled: boolean;
  testId: string;
}) {
  const { t } = useI18n();
  const text = t.idCard;
  const { image } = side;
  return (
    <Card data-testid={testId}>
      <CardHeader title={title} description={image ? text.cropHelp : description} />
      <CardBody className="space-y-4">
        <ImageInputPanel
          image={image}
          error={side.error}
          inspecting={side.inspecting}
          onSelect={side.select}
          onClear={side.clear}
          disabled={disabled}
          title={choose}
          art={<DocumentArt type="identity-proof" className="h-16 w-16" />}
        />
        {image ? (
          <>
            <CropEditor source={image.file} fullSize={image} rotation={side.rotation} aspect={ASPECTS[side.shape]} crop={side.crop} onCropChange={side.changeCrop} disabled={disabled} />
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <p className="mb-1.5 text-sm font-medium text-fg">{text.rotate}</p>
                <div className="flex gap-2">
                  <IconButton icon="rotateCcw" label={t.image.crop.rotateLeft} variant="secondary" size="md" onClick={() => side.rotate(-90)} disabled={disabled} />
                  <IconButton icon="rotateCw" label={t.image.crop.rotateRight} variant="secondary" size="md" onClick={() => side.rotate(90)} disabled={disabled} />
                </div>
              </div>
              <SegmentedControl
                className="min-w-0 flex-1 basis-52"
                legend={text.shapeLegend}
                value={side.shape}
                onChange={side.changeShape}
                options={[
                  { value: "card", label: text.shapes.card },
                  { value: "upright", label: text.shapes.upright },
                  { value: "free", label: text.shapes.free },
                ]}
              />
            </div>
          </>
        ) : null}
      </CardBody>
    </Card>
  );
}

/** A small A4 sheet showing where each side will go. */
function PagePreview({ label, rects, names }: { label: string; rects: { x: number; y: number; width: number; height: number }[]; names: string[] }) {
  const [pageWidth, pageHeight] = ID_CARD_PAGE;
  return (
    <figure className="space-y-2" aria-hidden="true">
      <div className="relative mx-auto aspect-[210/297] w-28 rounded-sm border border-border-strong bg-white shadow-card sm:w-full">
        {rects.map((rect, index) => (
          <div
            key={names[index]}
            className="absolute flex items-center justify-center rounded-[3px] border border-cat-pdf-line bg-cat-pdf text-[0.65rem] font-medium text-cat-pdf-ink"
            style={{
              left: `${(rect.x / pageWidth) * 100}%`,
              top: `${(rect.y / pageHeight) * 100}%`,
              width: `${(rect.width / pageWidth) * 100}%`,
              height: `${(rect.height / pageHeight) * 100}%`,
            }}
          >
            {names[index]}
          </div>
        ))}
      </div>
      <figcaption className="text-center text-xs text-fg-subtle">{label}</figcaption>
    </figure>
  );
}
