"use client";

import { useMemo, useRef, useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Alert } from "@/components/ui/Alert";
import { Button, IconButton } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { SegmentedControl } from "@/components/ui/Field";
import { DownloadButton } from "@/components/workspace/DownloadButton";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { ImagePreview } from "@/components/workspace/ImagePreview";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { StatList } from "@/components/workspace/StatList";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { UnlockableDocumentPanel, useUnlockableDocumentInput } from "@/features/document-input/UnlockableDocumentInput";
import { PdfResult } from "@/features/pdf-tools/PdfResult";
import { PdfThumbnail } from "@/features/pdf-tools/PdfThumbnail";
import { usePdfDocument } from "@/features/pdf-tools/usePdfDocument";
import { outputName } from "@/lib/file-processing/filenames";
import { formatBytes, formatDimensions, formatExactBytes } from "@/lib/file-processing/format";
import type { MaskBox } from "@/lib/file-processing/mask-boxes";
import type { PdfOutput } from "@/lib/file-processing/pdf/operations";
import { useI18n } from "@/lib/i18n/client";
import type { MaskColor, MaskedImage } from "./apply-mask";
import { MaskEditor, type MaskSource } from "./MaskEditor";

/** Pages are redrawn sharp enough for the small print on an e-Aadhaar. */
const PAGE_DPI = 200;

type Result = { kind: "image"; image: MaskedImage; name: string; count: number } | { kind: "pdf"; output: PdfOutput; name: string; count: number };

/** Hides parts of a photo or PDF (the first digits of an Aadhaar number, an account number) under solid boxes. */
export function MaskTool() {
  const { t } = useI18n();
  const text = t.mask;
  const job = useProcessingJob<Result>();
  const { reset } = job;
  const input = useUnlockableDocumentInput(reset);
  useHandOff("mask-aadhaar", input.select);
  const { image, pdf } = input;

  const [boxes, setBoxes] = useState<MaskBox[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [color, setColor] = useState<MaskColor>("black");
  const ids = useRef(0);
  const newId = () => ++ids.current;

  const source = useMemo<MaskSource | null>(() => (image ? { kind: "image", image } : pdf ? { kind: "pdf", doc: pdf.doc } : null), [image, pdf]);
  // A new file starts with no boxes, on its first page.
  const [seenSource, setSeenSource] = useState(source);
  if (source !== seenSource) {
    setSeenSource(source);
    setBoxes([]);
    setSelected(null);
    setPage(0);
  }

  const pageCount = pdf?.pageCount ?? 1;
  const pageBoxes = boxes.filter((box) => box.page === page);
  const pagesWithBoxes = new Set(boxes.map((box) => box.page)).size;

  const edit = (next: MaskBox[]) => {
    setBoxes(next);
    reset();
  };
  const add = (box: MaskBox) => edit([...boxes, box]);
  const update = (box: MaskBox) => edit(boxes.map((each) => (each.id === box.id ? box : each)));
  const remove = (id: number) => {
    edit(boxes.filter((box) => box.id !== id));
    if (selected === id) setSelected(null);
  };
  const addInMiddle = () => {
    const box = { id: newId(), page, x: 0.3, y: 0.45, width: 0.4, height: 0.06 };
    add(box);
    setSelected(box.id);
  };
  const goTo = (next: number) => {
    setPage(Math.min(pageCount - 1, Math.max(0, next)));
    setSelected(null);
  };

  const start = () => {
    if (!boxes.length || (!image && !pdf)) return;
    const chosen = [...boxes];
    void job.run(async ({ signal, progress }) => {
      const { drawMasks, maskImage } = await import("./apply-mask");
      if (image) {
        const made = await maskImage(image, chosen, color, signal);
        return { kind: "image", image: made, name: outputName(image.source?.name ?? image.file.name, "masked", made.format === "jpeg" ? "jpg" : "png"), count: chosen.length };
      }
      const { rasterizeDocument } = await import("@/lib/file-processing/pdf/rasterize");
      const output = await rasterizeDocument(pdf!.doc, {
        dpi: PAGE_DPI,
        quality: 0.9,
        signal,
        onProgress: (done, total) => progress({ done, total, label: text.pageProgress }),
        drawOver: (ctx, _shown, _scale, pageIndex) => drawMasks(ctx, chosen.filter((box) => box.page === pageIndex), color, ctx.canvas.width, ctx.canvas.height),
      });
      return { kind: "pdf", output, name: outputName(pdf!.file.name, "masked", "pdf"), count: chosen.length };
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;
  const selectedBox = boxes.find((box) => box.id === selected) ?? null;

  return (
    <div className="space-y-6">
      <UnlockableDocumentPanel input={input} title={text.inputTitle} art={<DocumentArt type="identity-proof" className="h-16 w-16" />} inputTestId="mask-input" disabled={job.running} />

      {source ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Card>
            <CardHeader title={text.editorTitle} description={text.editorHelp} />
            <CardBody className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" icon="plus" onClick={addInMiddle} disabled={job.running}>
                  {text.addBox}
                </Button>
                <Button variant="ghost" icon="trash" onClick={() => selectedBox && remove(selectedBox.id)} disabled={job.running || !selectedBox}>
                  {text.removeBox}
                </Button>
                {pageCount > 1 ? (
                  <div className="ml-auto flex items-center gap-2" data-testid="mask-pages">
                    <IconButton icon="arrowLeft" label={text.previousPage} variant="secondary" size="md" onClick={() => goTo(page - 1)} disabled={page === 0} />
                    <span className="tabular text-sm text-fg-muted">{text.pageOf(page + 1, pageCount)}</span>
                    <IconButton icon="arrowRight" label={text.nextPage} variant="secondary" size="md" onClick={() => goTo(page + 1)} disabled={page === pageCount - 1} />
                  </div>
                ) : null}
              </div>
              <MaskEditor
                source={source}
                page={page}
                boxes={pageBoxes}
                selected={selected}
                color={color}
                disabled={job.running}
                newId={newId}
                onSelect={setSelected}
                onAdd={add}
                onUpdate={update}
                onRemove={remove}
                label={text.editorLabel}
                boxLabel={text.boxLabel}
                failedText={t.pdf.previewUnavailable}
              />
              <p className="text-xs text-fg-subtle">{text.keyboardHelp}</p>
            </CardBody>
          </Card>
          <Card className="lg:self-start">
            <CardHeader title={text.settingsTitle} />
            <CardBody className="space-y-5">
              <SegmentedControl
                legend={text.colorLegend}
                value={color}
                onChange={(value) => {
                  setColor(value);
                  reset();
                }}
                options={[
                  { value: "black", label: text.colors.black },
                  { value: "white", label: text.colors.white },
                ]}
              />
              <Alert tone="info" live={false}>
                {text.aadhaarTip}
              </Alert>
              <p className="text-sm text-fg-muted" data-testid="mask-count">
                {boxes.length ? text.count(boxes.length, pagesWithBoxes) : text.noBoxes}
              </p>
              {pdf ? <p className="text-sm text-fg-muted">{text.pdfNote}</p> : null}
              <Button className="w-full" size="lg" onClick={start} loading={job.running} disabled={!boxes.length}>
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
        <Card data-testid="mask-result" data-format={result.image.format}>
          <CardHeader title={text.resultTitle} actions={<DownloadButton blob={result.image.blob} filename={result.name} label={text.download(result.image.format === "jpeg" ? "JPG" : "PNG")} />} />
          <CardBody className="space-y-4">
            <StatList
              stats={[
                { label: text.hiddenStat, value: result.count, emphasis: true },
                { label: text.dimensions, value: formatDimensions(result.image.width, result.image.height) },
                { label: text.fileSize, value: formatBytes(result.image.blob.size), detail: formatExactBytes(result.image.blob.size, t.format) },
              ]}
            />
            <ImagePreview blob={result.image.blob} alt={text.resultAlt} maxHeight="32rem" />
            <p className="text-sm text-fg-muted">{text.checkResult}</p>
          </CardBody>
        </Card>
      ) : null}
      {result?.kind === "pdf" ? (
        <PdfResult bytes={result.output.bytes} pageCount={result.output.pageCount} filename={result.name} title={text.resultTitle} extraStats={[{ label: text.hiddenStat, value: result.count }]}>
          <FirstPage bytes={result.output.bytes} caption={text.firstPage} />
          <p className="text-sm text-fg-muted">{text.pdfDone}</p>
          <p className="text-sm text-fg-muted">{text.checkResult}</p>
        </PdfResult>
      ) : null}
    </div>
  );
}

function FirstPage({ bytes, caption }: { bytes: Uint8Array; caption: string }) {
  const { doc } = usePdfDocument(bytes);
  return (
    <figure className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface-muted p-3" data-testid="mask-result-page">
      {doc ? <PdfThumbnail doc={doc} pageNumber={1} width={300} /> : <div className="h-80 w-[300px] max-w-full" />}
      <figcaption className="text-xs text-fg-subtle">{caption}</figcaption>
    </figure>
  );
}
