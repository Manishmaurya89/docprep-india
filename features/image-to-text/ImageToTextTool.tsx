"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { SegmentedControl, TextField } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { DownloadButton } from "@/components/workspace/DownloadButton";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { ImagePreview } from "@/components/workspace/ImagePreview";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { UnlockableDocumentPanel, useUnlockableDocumentInput } from "@/features/document-input/UnlockableDocumentInput";
import { errorText, toProcessingError } from "@/lib/file-processing/errors";
import { baseName } from "@/lib/file-processing/filenames";
import type { OcrLanguage } from "@/lib/file-processing/ocr/tesseract";
import { parsePageRanges, rangesToIndices } from "@/lib/file-processing/pdf/page-ranges";
import { joinPages } from "@/lib/file-processing/pdf/to-text";
import { useI18n } from "@/lib/i18n/client";
import { LOW_CONFIDENCE, READER_DOWNLOAD } from "./ocr-text";
import type { OcrResult } from "./read-text";

/** Above this many pages, say that reading takes a while. */
const MANY_PAGES = 10;

/**
 * Reads the printed text in a photo or a scanned PDF (OCR), in English, Hindi
 * or both, with Tesseract running on this device. The text can be corrected,
 * copied or saved as a .txt file; none of it is kept.
 */
export function ImageToTextTool() {
  const { t, locale, href } = useI18n();
  const text = t.ocr;
  const { notify } = useToast();
  const job = useProcessingJob<OcrResult>();
  const { reset } = job;
  const input = useUnlockableDocumentInput(reset);
  useHandOff("image-to-text", input.select);
  const { image, pdf } = input;
  const [language, setLanguage] = useState<OcrLanguage>(locale === "hi" ? "eng+hin" : "eng");
  const [pageInput, setPageInput] = useState("");
  const [edited, setEdited] = useState<string | null>(null);

  const result = job.state.status === "success" ? job.state.result : null;
  const [seenResult, setSeenResult] = useState(result);
  if (result !== seenResult) {
    setSeenResult(result);
    setEdited(null);
  }

  const pageChoice = useMemo((): { pages: number[] } | { error: string } | null => {
    if (!pdf) return null;
    if (!pageInput.trim()) return { pages: Array.from({ length: pdf.pageCount }, (_, index) => index + 1) };
    try {
      return { pages: rangesToIndices(parsePageRanges(pageInput, pdf.pageCount)).map((index) => index + 1) };
    } catch (error) {
      return { error: errorText(toProcessingError(error), t.errors).title };
    }
  }, [pdf, pageInput, t.errors]);
  const pages = pageChoice && "pages" in pageChoice ? pageChoice.pages : null;
  const ready = Boolean(image || (pdf && pages?.length));

  const joined = useMemo(() => (result ? joinPages(result.pages, result.pages.length > 1, text.pageHeading) : ""), [result, text]);
  const value = edited ?? joined;
  const blob = useMemo(() => (result ? new Blob([value], { type: "text/plain;charset=utf-8" }) : null), [result, value]);
  const fileName = image ? (image.source?.name ?? image.file.name) : (pdf?.file.name ?? "text");

  const start = () => {
    const source = image ? ({ kind: "image", image } as const) : pdf && pages ? ({ kind: "pdf", doc: pdf.doc, pages } as const) : null;
    if (!source) return;
    void job.run(async ({ signal, progress }) => {
      const { readText } = await import("./read-text");
      return readText(source, language, {
        signal,
        onStep: (step) =>
          step.stage === "loading"
            ? progress({ done: Math.round(step.share * 100), total: 100, label: text.loading })
            : progress({ done: step.done, total: step.total, label: text.reading(Math.min(step.done + 1, step.total), step.total) }),
      });
    });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      notify(text.copied, "success");
    } catch {
      notify(text.copyFailed, "danger");
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <UnlockableDocumentPanel input={input} title={text.inputTitle} art={<DocumentArt type="educational-certificate" className="h-16 w-16" />} inputTestId="ocr-input" disabled={job.running} />
          {image ? <ImagePreview blob={image.file} alt={t.image.selectedAlt} maxHeight="24rem" /> : null}
          {pdf ? (
            <p className="text-sm text-fg-muted">
              {text.pdfTip}{" "}
              <Link href={href("/tools/pdf-to-text")} className="font-medium text-accent underline">
                {text.pdfTipLink}
              </Link>
            </p>
          ) : null}
        </div>
        <Card className="lg:self-start">
          <CardHeader title={text.settingsTitle} />
          <CardBody className="space-y-5">
            <SegmentedControl
              legend={text.languageLegend}
              value={language}
              onChange={(next) => {
                setLanguage(next);
                reset();
              }}
              options={[
                { value: "eng", label: text.languages.eng },
                { value: "hin", label: text.languages.hin },
                { value: "eng+hin", label: text.languages.both },
              ]}
              hint={text.languageHint}
            />
            {pdf && pdf.pageCount > 1 ? (
              <TextField
                label={text.pagesLabel}
                hint={text.pagesHint(pdf.pageCount)}
                error={pageChoice && "error" in pageChoice ? pageChoice.error : undefined}
                placeholder={`1-${pdf.pageCount}`}
                value={pageInput}
                onChange={(event) => {
                  setPageInput(event.target.value);
                  reset();
                }}
              />
            ) : null}
            {pages && pages.length > MANY_PAGES ? <p className="text-sm text-fg-muted">{text.manyPages(pages.length)}</p> : null}
            <Button className="w-full" size="lg" onClick={start} disabled={!ready} loading={job.running}>
              {text.button}
            </Button>
            <p className="text-xs text-fg-subtle">{text.firstTime(READER_DOWNLOAD[language])}</p>
          </CardBody>
        </Card>
      </div>

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} progress={job.state.progress} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}
      {result ? (
        <Card data-testid="ocr-result" data-words={result.words}>
          <CardHeader
            title={text.resultTitle}
            description={text.stats(result.pages.length, result.words)}
            actions={
              <>
                <Button variant="secondary" icon="copy" onClick={() => void copy()} disabled={!value}>
                  {text.copy}
                </Button>
                <DownloadButton blob={blob} filename={`${baseName(fileName)}.txt`} label={text.download} disabled={!value} />
              </>
            }
          />
          <CardBody className="space-y-4">
            {result.words === 0 ? (
              <Alert tone="warning" title={text.nothingTitle}>
                {text.nothing}
              </Alert>
            ) : result.confidence < LOW_CONFIDENCE ? (
              <Alert tone="warning" title={text.lowTitle} live={false}>
                {text.low}
              </Alert>
            ) : null}
            <textarea
              data-testid="ocr-text"
              aria-label={text.textLabel}
              value={value}
              onChange={(event) => setEdited(event.target.value)}
              rows={16}
              spellCheck={false}
              lang={language === "eng" ? "en" : "hi"}
              className="block w-full resize-y rounded-md border border-border-strong bg-surface p-3 text-sm leading-relaxed text-fg focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
            />
            <p className="text-xs text-fg-subtle">{text.checkHint}</p>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
