"use client";

import { useMemo, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button, IconButton } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { PdfInputPanel } from "@/features/pdf-tools/PdfInputPanel";
import { PdfResult } from "@/features/pdf-tools/PdfResult";
import { PdfThumbnail } from "@/features/pdf-tools/PdfThumbnail";
import { usePdfDocument } from "@/features/pdf-tools/usePdfDocument";
import { usePdfInput } from "@/features/pdf-tools/usePdfInput";
import { outputName } from "@/lib/file-processing/filenames";
import type { PdfOutput } from "@/lib/file-processing/pdf/operations";
import { type SignatureSpot, type Size, defaultSpot, hasDigitalSignature } from "@/lib/file-processing/pdf/sign-layout";
import { useI18n } from "@/lib/i18n/client";
import { PagePlacer } from "./PagePlacer";
import { SignatureMaker } from "./SignatureMaker";
import type { SignatureImage } from "./signature-image";

/** "1-3, 5" for pages 1, 2, 3 and 5 (0-based indices in, page numbers out). */
function pageList(indices: number[]): string {
  const runs: string[] = [];
  for (let i = 0; i < indices.length; i++) {
    const start = indices[i]!;
    let end = start;
    while (indices[i + 1] === end + 1) end = indices[++i]!;
    runs.push(start === end ? `${start + 1}` : `${start + 1}-${end + 1}`);
  }
  return runs.join(", ");
}

export function SignPdfTool() {
  const { t } = useI18n();
  const text = t.signPdf;
  const job = useProcessingJob<PdfOutput & { firstSigned: number }>();
  const { reset } = job;
  const input = usePdfInput(reset);
  useHandOff("sign-pdf", input.select);
  const { pdf } = input;
  const preview = usePdfDocument(pdf?.bytes ?? null);
  const digitallySigned = useMemo(() => (pdf ? hasDigitalSignature(pdf.bytes) : false), [pdf]);

  const [signature, setSignature] = useState<SignatureImage | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [spots, setSpots] = useState<Record<number, SignatureSpot>>({});
  const [sizes, setSizes] = useState<Record<number, Size>>({});
  const [autoPlaced, setAutoPlaced] = useState(false);

  // A new PDF starts on its first page with nothing placed.
  const [seenPdf, setSeenPdf] = useState(pdf);
  if (pdf !== seenPdf) {
    setSeenPdf(pdf);
    setPageIndex(0);
    setSpots({});
    setSizes({});
    setAutoPlaced(false);
  }

  const placed = Object.keys(spots)
    .map(Number)
    .sort((a, b) => a - b);
  const shown = sizes[pageIndex];
  const spot = spots[pageIndex] ?? null;
  const aspectOf = (image: SignatureImage) => image.width / image.height;

  // The first signature goes straight onto the page in view, so people see where it lands. Decided
  // from state (once both the signature and the page's size are known, in either order), never again
  // for this PDF — so removing it from every page is respected.
  if (!autoPlaced && signature && shown && placed.length === 0) {
    setAutoPlaced(true);
    setSpots({ [pageIndex]: defaultSpot(shown, aspectOf(signature)) });
  }

  const changeSignature = (next: SignatureImage | null) => {
    setSignature(next);
    reset();
  };
  const changeSpots = (next: Record<number, SignatureSpot>) => {
    setSpots(next);
    reset();
  };

  const start = () => {
    if (!pdf || !signature || !placed.length) return;
    void job.run(async () => {
      const { signPdf } = await import("@/lib/file-processing/pdf/operations");
      const output = await signPdf(
        pdf.bytes,
        signature,
        placed.map((index) => ({ pageIndex: index, spot: spots[index]! })),
      );
      return { ...output, firstSigned: placed[0]! };
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;

  return (
    <div className="space-y-6">
      <PdfInputPanel {...input} onSelect={input.select} onClear={input.clear} disabled={job.running} />

      {pdf ? (
        <>
          {digitallySigned ? (
            <Alert tone="warning" live={false}>
              {text.signedWarning}
            </Alert>
          ) : null}
          <div className="grid gap-6 lg:grid-cols-[24rem_minmax(0,1fr)]">
            <div>
              <SignatureMaker signature={signature} onChange={changeSignature} disabled={job.running} />
            </div>
            <Card>
              <CardHeader
                title={text.placeTitle}
                description={text.placeText}
                actions={
                  pdf.pageCount > 1 ? (
                    <div className="flex items-center gap-1">
                      <IconButton icon="arrowLeft" label={text.previous} variant="secondary" onClick={() => setPageIndex((i) => i - 1)} disabled={pageIndex === 0} />
                      <span className="tabular min-w-20 text-center text-sm text-fg-muted" aria-live="polite">
                        {text.pageOf(pageIndex + 1, pdf.pageCount)}
                      </span>
                      <IconButton icon="arrowRight" label={text.next} variant="secondary" onClick={() => setPageIndex((i) => i + 1)} disabled={pageIndex >= pdf.pageCount - 1} />
                    </div>
                  ) : null
                }
              />
              <CardBody className="space-y-4">
                {preview.doc ? (
                  <PagePlacer
                    doc={preview.doc}
                    pageIndex={pageIndex}
                    spot={spot}
                    signature={signature}
                    onSpotChange={(next) => changeSpots({ ...spots, [pageIndex]: next })}
                    onMeasured={(index, size) => setSizes((current) => (current[index] ? current : { ...current, [index]: size }))}
                    disabled={job.running}
                  />
                ) : preview.error ? (
                  <ErrorMessage error={preview.error} />
                ) : (
                  <p role="status" className="text-sm text-fg-muted">
                    {t.pdf.input.reading}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {spot ? (
                    <Button
                      variant="secondary"
                      icon="x"
                      onClick={() => {
                        const rest = { ...spots };
                        delete rest[pageIndex];
                        changeSpots(rest);
                      }}
                      disabled={job.running}
                    >
                      {text.removeHere}
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      onClick={() => signature && shown && changeSpots({ ...spots, [pageIndex]: defaultSpot(shown, aspectOf(signature)) })}
                      disabled={job.running || !signature || !shown}
                    >
                      {text.addHere}
                    </Button>
                  )}
                  {pdf.pageCount > 1 ? (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        if (!signature || !shown) return;
                        const same = spot ?? defaultSpot(shown, aspectOf(signature));
                        changeSpots(Object.fromEntries(Array.from({ length: pdf.pageCount }, (_, index) => [index, same])));
                      }}
                      disabled={job.running || !signature || !shown}
                    >
                      {text.addEvery}
                    </Button>
                  ) : null}
                </div>
                <p className="text-sm text-fg-muted" data-testid="signed-pages">
                  {placed.length ? text.placedOn(placed.length, pageList(placed)) : signature ? text.notPlaced : text.needSignature}
                </p>
                <Button className="w-full" size="lg" onClick={start} loading={job.running} disabled={!signature || !placed.length}>
                  {text.button}
                </Button>
              </CardBody>
            </Card>
          </div>
        </>
      ) : null}

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}
      {result && pdf ? (
        <PdfResult bytes={result.bytes} pageCount={result.pageCount} filename={outputName(pdf.file.name, "signed", "pdf")} title={text.resultTitle}>
          <SignedPage bytes={result.bytes} pageIndex={result.firstSigned} caption={text.signedPreview(result.firstSigned + 1)} />
        </PdfResult>
      ) : null}
    </div>
  );
}

/** The first signed page of the new file, rendered from its own bytes, to check before downloading. */
function SignedPage({ bytes, pageIndex, caption }: { bytes: Uint8Array; pageIndex: number; caption: string }) {
  const { doc } = usePdfDocument(bytes);
  return (
    <figure className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface-muted p-3">
      {doc ? <PdfThumbnail doc={doc} pageNumber={pageIndex + 1} width={260} /> : <div className="h-72 w-[260px] max-w-full" />}
      <figcaption className="text-xs text-fg-subtle">{caption}</figcaption>
    </figure>
  );
}
