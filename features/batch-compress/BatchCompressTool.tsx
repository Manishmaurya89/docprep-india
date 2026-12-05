"use client";

import { useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Alert } from "@/components/ui/Alert";
import { Button, IconButton } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Progress";
import { cn } from "@/components/ui/cn";
import { DownloadButton } from "@/components/workspace/DownloadButton";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { FileDropzone } from "@/components/workspace/FileDropzone";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { StatList } from "@/components/workspace/StatList";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useObjectUrl } from "@/components/workspace/hooks/useObjectUrl";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { FormatHelp, FormatSelect } from "@/features/image-tools/FormatSelect";
import { describeImage, IMAGE_ACCEPT } from "@/features/image-tools/ImageInputPanel";
import { TargetSizeField, useTargetSize } from "@/features/image-tools/TargetSize";
import type { ImageFormat } from "@/lib/file-processing/detect";
import { errorText, toProcessingError } from "@/lib/file-processing/errors";
import { formatBytes, formatDimensions } from "@/lib/file-processing/format";
import { type InspectedImage, inspectImageFile } from "@/lib/file-processing/inspect";
import { LIMITS } from "@/lib/file-processing/limits";
import { useI18n } from "@/lib/i18n/client";
import { type BatchItem, compressBatch, zipEntries } from "./compress-batch";

interface Entry {
  id: string;
  file: File;
  status: "checking" | "ready" | "error";
  image?: InspectedImage;
  error?: string;
}

interface Result {
  items: BatchItem[];
  zip: Blob | null;
  limit: string;
}

let entryCounter = 0;

function Thumbnail({ blob }: { blob?: Blob }) {
  const url = useObjectUrl(blob);
  return (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-canvas">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- local blob: URL preview; the name next to it says which photo this is
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : null}
    </span>
  );
}

export function BatchCompressTool() {
  const { t } = useI18n();
  const text = t.batchCompress;
  const job = useProcessingJob<Result>();
  const { reset } = job;
  const [entries, setEntries] = useState<Entry[]>([]);
  const [skipped, setSkipped] = useState(0);
  const size = useTargetSize(100, "KB");
  const [format, setFormat] = useState<ImageFormat>("jpeg");
  const [allowResize, setAllowResize] = useState(true);

  const add = (files: File[]) => {
    reset();
    const room = Math.max(0, LIMITS.maxBatchFiles - entries.length);
    setSkipped(Math.max(0, files.length - room));
    const fresh = files.slice(0, room).map((file): Entry => ({ id: `b-${++entryCounter}`, file, status: "checking" }));
    setEntries((current) => [...current, ...fresh]);
    for (const entry of fresh) {
      inspectImageFile(entry.file)
        .then((image) => setEntries((current) => current.map((e) => (e.id === entry.id ? { ...e, status: "ready", image } : e))))
        .catch((error: unknown) => {
          const message = errorText(toProcessingError(error), t.errors).title;
          setEntries((current) => current.map((e) => (e.id === entry.id ? { ...e, status: "error", error: message } : e)));
        });
    }
  };
  useHandOff("batch-compress-images", add);

  const ready = entries.filter((e) => e.status === "ready" && e.image);
  const checking = entries.some((e) => e.status === "checking");

  const start = () => {
    if (!ready.length || !size.valid) return;
    const photos = ready.map((e) => ({ id: e.id, image: e.image! }));
    const limit = size.label;
    void job.run(async ({ signal, progress }) => {
      const items = await compressBatch(
        photos,
        { format, maxBytes: size.bytes, allowResize },
        { signal, onStart: (done, name) => progress({ done, total: photos.length, label: text.working(name) }) },
      );
      const entries = await zipEntries(items);
      let zip: Blob | null = null;
      if (entries.length > 1) {
        const { createZip } = await import("@/lib/file-processing/zip");
        zip = new Blob([createZip(entries) as BlobPart], { type: "application/zip" });
      }
      return { items, zip, limit };
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;
  const made = result?.items.filter((item) => item.blob) ?? [];
  const missed = result?.items.filter((item) => item.status === "missed") ?? [];
  const failed = result?.items.filter((item) => item.status === "error") ?? [];
  const before = made.reduce((sum, item) => sum + item.before, 0);
  const after = made.reduce((sum, item) => sum + (item.size ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <FileDropzone
            accept={IMAGE_ACCEPT}
            multiple
            onFiles={add}
            compact={entries.length > 0}
            title={entries.length ? text.addMore : text.choose}
            description={text.description(LIMITS.maxBatchFiles)}
            disabled={job.running}
            inputTestId="batch-input"
            art={<DocumentArt type="photograph" className="h-16 w-16" />}
          />
          {skipped ? (
            <Alert tone="warning" live={false}>
              {text.tooMany(LIMITS.maxBatchFiles, skipped)}
            </Alert>
          ) : null}
          {entries.length ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-fg">{text.listTitle(entries.length)}</h3>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={job.running}
                  onClick={() => {
                    reset();
                    setEntries([]);
                    setSkipped(0);
                  }}
                >
                  {text.removeAll}
                </Button>
              </div>
              <ul className="divide-y divide-border rounded-lg border border-border bg-surface" data-testid="batch-list">
                {entries.map((entry) => (
                  <li key={entry.id} className="flex items-center gap-3 px-3 py-2">
                    <Thumbnail blob={entry.image?.file} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-fg">{entry.file.name}</p>
                      {entry.status === "checking" ? (
                        <p className="flex items-center gap-1.5 text-xs text-fg-muted">
                          <Spinner className="h-3 w-3" /> {text.checking}
                        </p>
                      ) : entry.status === "error" ? (
                        <p className="text-xs text-danger">{entry.error}</p>
                      ) : (
                        <p className="truncate text-xs text-fg-muted">{describeImage(entry.image!, t.image.input.transparency)}</p>
                      )}
                    </div>
                    <IconButton
                      icon="x"
                      label={text.remove(entry.file.name)}
                      disabled={job.running}
                      onClick={() => {
                        reset();
                        setEntries((current) => current.filter((e) => e.id !== entry.id));
                      }}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        <Card>
          <CardHeader title={t.common.settings} />
          <CardBody className="space-y-5">
            <TargetSizeField size={size} label={text.maxEach} onChange={reset} />
            <div className="space-y-1.5">
              <FormatSelect
                value={format}
                onChange={(f) => {
                  setFormat(f);
                  reset();
                }}
              />
              <FormatHelp format={format} />
            </div>
            <Checkbox
              label={t.image.compress.reduceDimensions}
              description={t.image.compress.reduceDimensionsHelp}
              checked={allowResize}
              onChange={(e) => {
                setAllowResize(e.target.checked);
                reset();
              }}
            />
            <p className="text-xs text-fg-subtle">{text.keptNote}</p>
            <Button className="w-full" size="lg" onClick={start} disabled={!ready.length || checking || !size.valid} loading={job.running}>
              {text.button(ready.length)}
            </Button>
          </CardBody>
        </Card>
      </div>

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} progress={job.state.progress} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}

      {result ? (
        <Card data-testid="batch-result" data-made={made.length} data-missed={missed.length} data-failed={failed.length}>
          <CardHeader
            title={text.resultTitle(made.length)}
            actions={result.zip ? <DownloadButton blob={result.zip} filename="compressed-photos.zip" label={text.downloadAll} /> : null}
          />
          <CardBody className="space-y-4">
            {made.length && !missed.length ? (
              <Alert tone="success" live={false}>
                {text.allMet(made.length, result.limit)}
              </Alert>
            ) : null}
            {missed.length ? (
              <Alert tone="warning" live={false}>
                {text.someMissed(missed.length, result.limit)}
              </Alert>
            ) : null}
            {failed.length ? (
              <Alert tone="danger" live={false}>
                {text.someFailed(failed.length)}
              </Alert>
            ) : null}
            {made.length ? (
              <StatList
                stats={[
                  { label: text.photos, value: String(made.length), emphasis: true },
                  { label: text.before, value: formatBytes(before) },
                  { label: text.after, value: formatBytes(after), emphasis: true },
                  { label: text.saved, value: before > after ? `${Math.round((1 - after / before) * 100)}%` : "0%" },
                ]}
              />
            ) : null}
            <ul className="divide-y divide-border rounded-lg border border-border">
              {result.items.map((item) => (
                <li key={item.id} data-testid="batch-item" data-status={item.status} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <Thumbnail blob={item.blob} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-fg">{item.name}</p>
                    {item.blob ? (
                      <p className="tabular text-xs text-fg-muted">
                        {text.sizes(formatBytes(item.before), formatBytes(item.size!))} · {formatDimensions(item.width!, item.height!)}
                        {item.scale !== undefined && item.scale < 1 ? ` · ${text.reduced(Math.round(item.scale * 100))}` : ""}
                      </p>
                    ) : null}
                    <p
                      className={cn(
                        "text-xs font-medium",
                        item.status === "met" || item.status === "kept" ? "text-success" : item.status === "missed" ? "text-warning" : "text-danger",
                      )}
                    >
                      {item.status === "error" && item.error ? `${text.status.error}: ${errorText(item.error, t.errors).title}` : text.status[item.status]}
                    </p>
                  </div>
                  {item.blob ? <DownloadButton blob={item.blob} filename={item.outputName!} variant="secondary" /> : null}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
