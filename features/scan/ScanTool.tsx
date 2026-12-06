"use client";

import { useEffect, useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Alert } from "@/components/ui/Alert";
import { Button, IconButton, buttonClasses } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { SegmentedControl, SelectField } from "@/components/ui/Field";
import { Icon } from "@/components/ui/icons";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { FileDropzone } from "@/components/workspace/FileDropzone";
import { PageArranger, moveTo } from "@/components/workspace/PageArranger";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { IMAGE_ACCEPT, describeImage } from "@/features/image-tools/ImageInputPanel";
import { PdfResult } from "@/features/pdf-tools/PdfResult";
import { PdfThumbnail } from "@/features/pdf-tools/PdfThumbnail";
import { usePdfDocument } from "@/features/pdf-tools/usePdfDocument";
import { errorText, toProcessingError } from "@/lib/file-processing/errors";
import type { Rotation } from "@/lib/file-processing/image/geometry";
import { type InspectedImage, inspectImageFile } from "@/lib/file-processing/inspect";
import { LIMITS } from "@/lib/file-processing/limits";
import type { PdfOutput, PdfPageSize } from "@/lib/file-processing/pdf/operations";
import { DEFAULT_QUAD, type Quad } from "@/lib/file-processing/scan/quad";
import { useI18n } from "@/lib/i18n/client";
import { CornerEditor } from "./CornerEditor";
import { type ScanLook, previewKey } from "./scan-page";

interface ScanEntry {
  id: string;
  file: File;
  status: "checking" | "ready" | "error";
  image?: InspectedImage;
  error?: string;
  rotation: Rotation;
  /** Where the page's corners are; missing while they are being looked for. */
  quad?: Quad;
  /** The corners were found in the photo, not guessed. */
  found?: boolean;
}

let counter = 0;

/** How long corners must stay still before the page's thumbnail is redrawn. */
const PREVIEW_DELAY = 150;

interface Preview {
  key: string;
  blob: Blob;
  width: number;
  height: number;
}

/** The photo's own corners, for a page that fills the whole photo. */
const WHOLE_PHOTO: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

/** Turns photos of paper pages into a straight, clean PDF, like a scanner app. */
export function ScanTool() {
  const { t } = useI18n();
  const text = t.scan;
  const job = useProcessingJob<PdfOutput>();
  const { reset } = job;
  const [entries, setEntries] = useState<ScanEntry[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [look, setLook] = useState<ScanLook>("clean");
  const [pageSize, setPageSize] = useState<PdfPageSize>("a4");
  const [previews, setPreviews] = useState<Record<string, Preview>>({});

  // Each page's thumbnail shows the straightened, cleaned page: one page at a time, redrawn when its corners or the look change.
  useEffect(() => {
    const stale = entries.find((entry) => entry.status === "ready" && entry.image && entry.quad && previews[entry.id]?.key !== previewKey(entry.quad, look));
    if (!stale?.image || !stale.quad) return;
    const { id, image, quad } = stale;
    const key = previewKey(quad, look);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      import("./scan-page")
        .then(({ previewScan }) => previewScan(image, quad, look, controller.signal))
        .then((made) => !controller.signal.aborted && setPreviews((all) => ({ ...all, [id]: { key, ...made } })))
        .catch(() => undefined);
    }, PREVIEW_DELAY);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [entries, look, previews]);

  const patch = (id: string, change: Partial<ScanEntry>) => setEntries((list) => list.map((entry) => (entry.id === id ? { ...entry, ...change } : entry)));

  const add = (files: File[]) => {
    reset();
    const fresh = files.slice(0, Math.max(0, LIMITS.maxBatchFiles - entries.length)).map((file): ScanEntry => ({ id: `scan-${++counter}`, file, status: "checking", rotation: 0 }));
    if (!fresh.length) return;
    setEntries((list) => [...list, ...fresh]);
    setCurrentId(fresh[0]!.id);
    for (const entry of fresh) {
      inspectImageFile(entry.file)
        .then((image) => {
          patch(entry.id, { status: "ready", image });
          return findCorners(entry.id, image);
        })
        .catch((error) => patch(entry.id, { status: "error", error: errorText(toProcessingError(error), t.errors).title }));
    }
  };

  const findCorners = async (id: string, image: InspectedImage) => {
    const { findPageCorners } = await import("./scan-page");
    const { quad, found } = await findPageCorners(image).catch(() => ({ quad: DEFAULT_QUAD, found: false }));
    patch(id, { quad, found });
  };
  useHandOff("scan-to-pdf", add);

  const current = entries.find((entry) => entry.id === currentId) ?? entries.find((entry) => entry.status === "ready") ?? null;
  const index = current ? entries.indexOf(current) : -1;
  const ready = entries.filter((entry) => entry.status === "ready" && entry.image && entry.quad);
  const blocked = entries.some((entry) => entry.status !== "ready" || !entry.quad);

  const start = () => {
    if (!ready.length || blocked) return;
    const pages = ready.map((entry) => ({ image: entry.image!, quad: entry.quad!, rotation: entry.rotation }));
    void job.run(async ({ signal, progress }) => {
      const { scanPage } = await import("./scan-page");
      const prepared = [];
      for (const [i, page] of pages.entries()) {
        progress({ done: i, total: pages.length, label: text.straightening });
        prepared.push(await scanPage(page.image, page.quad, page.rotation, look, signal));
      }
      const { imagesToPdf } = await import("@/lib/file-processing/pdf/operations");
      return imagesToPdf(prepared, { pageSize, orientation: "auto", margin: 0, signal });
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            {/* Opens the phone's camera app; on a computer it chooses a file. */}
            <label className={buttonClasses("primary", "lg", job.running ? "pointer-events-none opacity-60" : "cursor-pointer")}>
              <Icon name="camera" className="h-5 w-5" />
              {text.takePhoto}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                data-testid="scan-camera"
                disabled={job.running}
                onChange={(event) => {
                  add(Array.from(event.target.files ?? []));
                  event.target.value = "";
                }}
              />
            </label>
          </div>
          <FileDropzone
            accept={IMAGE_ACCEPT}
            multiple
            onFiles={add}
            compact={entries.length > 0}
            title={entries.length ? text.addMore : text.choose}
            description={text.description}
            disabled={job.running}
            inputTestId="scan-input"
            art={<DocumentArt type="educational-certificate" className="h-16 w-16" />}
          />
          {current?.image ? (
            <Card data-testid="scan-corners">
              <CardHeader title={entries.length > 1 ? text.cornersTitleOf(index + 1, entries.length) : text.cornersTitle} description={current.quad ? (current.found ? text.found : text.notFound) : text.looking} />
              <CardBody className="space-y-3">
                {current.quad ? (
                  <CornerEditor
                    image={current.image}
                    quad={current.quad}
                    disabled={job.running}
                    onChange={(quad) => {
                      patch(current.id, { quad });
                      reset();
                    }}
                    label={text.cornersLabel}
                    cornerLabels={text.corners}
                    failedText={t.pdf.previewUnavailable}
                  />
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="reset"
                    disabled={job.running || !current.quad}
                    onClick={() => {
                      const image = current.image!;
                      patch(current.id, { quad: undefined });
                      reset();
                      void findCorners(current.id, image);
                    }}
                  >
                    {text.findAgain}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={job.running || !current.quad}
                    onClick={() => {
                      patch(current.id, { quad: WHOLE_PHOTO, found: false });
                      reset();
                    }}
                  >
                    {text.wholePhoto}
                  </Button>
                  {entries.length > 1 ? (
                    <div className="ml-auto flex items-center gap-2">
                      <IconButton icon="arrowLeft" label={text.previous} variant="secondary" size="md" disabled={index <= 0} onClick={() => setCurrentId(entries[index - 1]!.id)} />
                      <IconButton icon="arrowRight" label={text.next} variant="secondary" size="md" disabled={index >= entries.length - 1} onClick={() => setCurrentId(entries[index + 1]!.id)} />
                    </div>
                  ) : null}
                </div>
                <p className="text-xs text-fg-subtle">{text.cornersHelp}</p>
              </CardBody>
            </Card>
          ) : null}
          {entries.length ? (
            <PageArranger
              label={text.pagesLabel}
              disabled={job.running}
              layout={{ pageSize, orientation: "auto", margin: 0 }}
              pages={entries.map((entry) => {
                const preview = previews[entry.id];
                return {
                  id: entry.id,
                  name: entry.file.name,
                  status: entry.status,
                  error: entry.error,
                  details: entry.image ? describeImage(entry.image, t.image.input) : undefined,
                  blob: preview?.blob ?? entry.image?.file,
                  width: preview?.width ?? entry.image?.width,
                  height: preview?.height ?? entry.image?.height,
                  rotation: entry.rotation,
                };
              })}
              onMove={(id, toIndex) => {
                reset();
                setEntries((list) => moveTo(list, id, toIndex));
              }}
              onRotate={(id) => {
                reset();
                setEntries((list) => list.map((entry) => (entry.id === id ? { ...entry, rotation: ((entry.rotation + 90) % 360) as Rotation } : entry)));
              }}
              onRemove={(id) => {
                reset();
                setEntries((list) => list.filter((entry) => entry.id !== id));
              }}
            />
          ) : null}
        </div>
        <Card className="lg:self-start">
          <CardHeader title={text.settingsTitle} />
          <CardBody className="space-y-5">
            <SegmentedControl
              legend={text.lookLegend}
              value={look}
              onChange={(value) => {
                setLook(value);
                reset();
              }}
              options={[
                { value: "clean", label: text.looks.clean },
                { value: "grey", label: text.looks.grey },
                { value: "bw", label: text.looks.bw },
                { value: "photo", label: text.looks.photo },
              ]}
              hint={text.lookHints[look]}
            />
            <SelectField
              label={text.pageSize}
              value={pageSize}
              onChange={(event) => {
                setPageSize(event.target.value as PdfPageSize);
                reset();
              }}
            >
              <option value="a4">{t.pdf.images.a4}</option>
              <option value="letter">{t.pdf.images.letter}</option>
              <option value="image">{text.sameAsScan}</option>
            </SelectField>
            <Button className="w-full" size="lg" onClick={start} disabled={!ready.length || blocked} loading={job.running}>
              {ready.length ? text.button(ready.length) : text.buttonIdle}
            </Button>
            <p className="text-xs text-fg-subtle">{text.tips}</p>
          </CardBody>
        </Card>
      </div>

      {entries.some((entry) => entry.status === "error") ? <Alert tone="warning">{t.common.removeRedFiles}</Alert> : null}
      {job.state.status === "running" ? <ProcessingIndicator label={text.running} progress={job.state.progress} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}
      {result ? (
        <PdfResult bytes={result.bytes} pageCount={result.pageCount} filename="scan.pdf" title={text.resultTitle}>
          <FirstPage bytes={result.bytes} caption={text.firstPage} />
        </PdfResult>
      ) : null}
    </div>
  );
}

function FirstPage({ bytes, caption }: { bytes: Uint8Array; caption: string }) {
  const { doc } = usePdfDocument(bytes);
  return (
    <figure className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface-muted p-3" data-testid="scan-result-page">
      {doc ? <PdfThumbnail doc={doc} pageNumber={1} width={300} /> : <div className="h-96 w-[300px] max-w-full" />}
      <figcaption className="text-xs text-fg-subtle">{caption}</figcaption>
    </figure>
  );
}
