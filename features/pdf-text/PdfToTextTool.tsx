"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox, TextField } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Progress";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/components/ui/cn";
import { DownloadButton } from "@/components/workspace/DownloadButton";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { FileDropzone } from "@/components/workspace/FileDropzone";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { SelectedFile } from "@/components/workspace/SelectedFile";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { PDF_ACCEPT } from "@/features/pdf-tools/inspect-pdf";
import { useUnlockablePdf } from "@/features/pdf-tools/useUnlockablePdf";
import { baseName } from "@/lib/file-processing/filenames";
import { formatBytes } from "@/lib/file-processing/format";
import { LIMITS } from "@/lib/file-processing/limits";
import { type PdfTextResult, joinPages, looksScanned } from "@/lib/file-processing/pdf/to-text";
import { useI18n } from "@/lib/i18n/client";

/**
 * Copies the text out of a PDF, in this browser: shown on the page to copy,
 * and as a .txt file to download. Password-protected PDFs open with their
 * password, which is used only here and not kept.
 */
export function PdfToTextTool() {
  const { t, locale } = useI18n();
  const text = t.pdfText;
  const opening = t.pdf.toImages;
  const { notify } = useToast();
  const job = useProcessingJob<PdfTextResult>();
  const { reset } = job;
  const input = useUnlockablePdf(reset);
  useHandOff("pdf-to-text", input.select);
  const { pdf, locked } = input;
  const [password, setPassword] = useState("");
  const [headings, setHeadings] = useState(true);

  const result = job.state.status === "success" ? job.state.result : null;
  const joined = useMemo(() => (result ? joinPages(result.pages, headings && result.pages.length > 1, text.pageHeading) : ""), [result, headings, text]);
  const blob = useMemo(() => (result ? new Blob([joined], { type: "text/plain;charset=utf-8" }) : null), [result, joined]);
  const scanned = result ? looksScanned(result) : false;

  const unlock = () => {
    if (!password) return;
    void input.unlock(password).then(() => setPassword(""));
  };

  const start = () => {
    if (!pdf) return;
    void job.run(async ({ signal, progress }) => {
      const { pdfToText } = await import("@/lib/file-processing/pdf/to-text");
      return pdfToText(pdf.doc, { signal, onProgress: (done, total) => progress({ done, total, label: text.running }) });
    });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(joined);
      notify(text.copied, "success");
    } catch {
      notify(text.copyFailed, "danger");
    }
  };

  const readScanned = locale === "hi" ? "/hi/tools/image-to-text" : "/tools/image-to-text";

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        {pdf || locked ? (
          <SelectedFile
            name={(pdf ?? locked)!.file.name}
            details={
              pdf
                ? `${t.pdf.input.details(pdf.pageCount, formatBytes(pdf.file.size))}${pdf.unlocked ? ` · ${opening.unlocked}` : ""}`
                : `PDF · ${formatBytes(locked!.file.size)}`
            }
            onRemove={() => {
              setPassword("");
              input.clear();
            }}
            disabled={job.running}
          />
        ) : (
          <FileDropzone
            accept={PDF_ACCEPT}
            onFiles={input.select}
            title={t.pdf.input.title}
            description={opening.description(formatBytes(LIMITS.pdfMaxBytes, 0))}
            disabled={input.busy}
            inputTestId="pdf-input"
            art={<DocumentArt type="other" className="h-16 w-16" />}
          />
        )}
        {input.busy && !locked ? (
          <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
            <Spinner className="h-4 w-4" /> {opening.reading}
          </p>
        ) : null}
        {input.error ? <ErrorMessage error={input.error} /> : null}
      </div>

      {locked ? (
        <Card data-testid="pdf-password">
          <CardHeader title={opening.lockedTitle} description={opening.lockedText} />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <TextField
                fieldClassName="min-w-[14rem] flex-1"
                label={opening.password}
                type="password"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && unlock()}
                error={locked.wrongPassword ? opening.wrongPassword : undefined}
              />
              <Button onClick={unlock} disabled={!password} loading={input.busy} className={cn(locked.wrongPassword ? "mb-5" : undefined)}>
                {opening.unlock}
              </Button>
            </div>
            <p className="text-sm text-fg-muted">{opening.aadhaarHint}</p>
          </CardBody>
        </Card>
      ) : null}

      {pdf ? (
        <Card>
          <CardHeader title={t.common.settings} />
          <CardBody className="space-y-5">
            <Checkbox label={text.headings} description={text.headingsHelp} checked={headings} onChange={(e) => setHeadings(e.target.checked)} />
            <Button size="lg" onClick={start} loading={job.running} disabled={Boolean(result)}>
              {text.button}
            </Button>
          </CardBody>
        </Card>
      ) : null}

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} progress={job.state.progress} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}
      {result && pdf ? (
        <Card data-testid="pdf-text-result">
          <CardHeader
            title={text.resultTitle}
            description={text.stats(result.pages.length, result.words)}
            actions={
              <>
                <Button variant="secondary" icon="copy" onClick={() => void copy()} disabled={!joined}>
                  {text.copy}
                </Button>
                <DownloadButton blob={blob} filename={`${baseName(pdf.file.name)}.txt`} label={text.download} disabled={!joined} />
              </>
            }
          />
          <CardBody className="space-y-4">
            {scanned ? (
              <Alert tone="warning" title={text.scannedTitle}>
                <p>
                  {text.scanned}{" "}
                  <Link href={readScanned} className="font-medium underline">
                    {text.scannedLink}
                  </Link>
                </p>
              </Alert>
            ) : null}
            <textarea
              data-testid="pdf-text"
              aria-label={text.textLabel}
              readOnly
              value={joined}
              rows={16}
              className="block w-full resize-y rounded-md border border-border-strong bg-surface p-3 font-mono text-sm leading-relaxed text-fg focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
            />
            <p className="text-xs text-fg-subtle">{text.garbledHint}</p>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
