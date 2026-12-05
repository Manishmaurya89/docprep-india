"use client";

import { useRef, useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Progress";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { FileDropzone } from "@/components/workspace/FileDropzone";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { SelectedFile } from "@/components/workspace/SelectedFile";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { PDF_ACCEPT } from "@/features/pdf-tools/inspect-pdf";
import { PdfResult } from "@/features/pdf-tools/PdfResult";
import { type ProcessingError, errorText, toProcessingError } from "@/lib/file-processing/errors";
import { outputName } from "@/lib/file-processing/filenames";
import { formatBytes } from "@/lib/file-processing/format";
import { assertPdfFile } from "@/lib/file-processing/inspect";
import { LIMITS } from "@/lib/file-processing/limits";
import type { PdfLock } from "@/lib/file-processing/pdf/password";
import { useI18n } from "@/lib/i18n/client";
import { PasswordField } from "./PasswordField";

interface Chosen {
  file: File;
  bytes: Uint8Array;
  lock: PdfLock;
}

interface Unlocked {
  bytes: Uint8Array;
  pageCount: number;
  signed: boolean;
  name: string;
}

export function UnlockPdfTool() {
  const { t } = useI18n();
  const text = t.pdfPassword.unlock;
  const job = useProcessingJob<Unlocked>();
  const { reset } = job;
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [error, setError] = useState<ProcessingError | null>(null);
  const [reading, setReading] = useState(false);
  // Kept only in this page's memory while the file is open, never saved.
  const [password, setPassword] = useState("");
  const sequence = useRef(0);

  const select = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const current = ++sequence.current;
    reset();
    setChosen(null);
    setError(null);
    setPassword("");
    setReading(true);
    try {
      await assertPdfFile(file);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { readPdfLock } = await import("@/lib/file-processing/pdf/password");
      const lock = await readPdfLock(bytes, file.name);
      if (current === sequence.current) setChosen({ file, bytes, lock });
    } catch (caught) {
      if (current === sequence.current) setError(toProcessingError(caught));
    } finally {
      if (current === sequence.current) setReading(false);
    }
  };
  useHandOff("unlock-pdf", select);

  const clear = () => {
    sequence.current++;
    reset();
    setChosen(null);
    setError(null);
    setPassword("");
    setReading(false);
  };

  const start = () => {
    if (!chosen || chosen.lock === "none") return;
    const { file, bytes, lock } = chosen;
    const typed = lock === "password" ? password : "";
    void job.run(async () => {
      const { unlockPdf } = await import("@/lib/file-processing/pdf/password");
      const result = await unlockPdf(bytes, typed, file.name);
      return { ...result, name: outputName(file.name, "unlocked", "pdf") };
    });
  };

  const failure = job.state.status === "error" ? job.state.error : null;
  const wrongPassword = failure?.detail?.key === "pdfWrongPassword" ? errorText(failure, t.errors).title : null;
  const result = job.state.status === "success" ? job.state.result : null;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        {chosen ? (
          <SelectedFile name={chosen.file.name} details={`PDF · ${formatBytes(chosen.file.size)}`} onRemove={clear} disabled={job.running} />
        ) : (
          <FileDropzone
            accept={PDF_ACCEPT}
            onFiles={(files) => void select(files)}
            title={text.inputTitle}
            description={t.pdf.input.description(formatBytes(LIMITS.pdfMaxBytes, 0))}
            disabled={reading}
            inputTestId="locked-pdf-input"
            art={<DocumentArt type="other" className="h-16 w-16" />}
          />
        )}
        {reading ? (
          <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
            <Spinner className="h-4 w-4" /> {text.reading}
          </p>
        ) : null}
        {error ? <ErrorMessage error={error} /> : null}
      </div>

      {chosen?.lock === "none" ? (
        <Alert tone="success" live={false}>
          {text.none}
        </Alert>
      ) : null}

      {chosen && chosen.lock !== "none" ? (
        <Card data-testid="pdf-lock" data-lock={chosen.lock}>
          <CardHeader
            title={chosen.lock === "password" ? text.passwordTitle : text.restrictionsTitle}
            description={chosen.lock === "password" ? text.passwordText : text.restrictionsText}
          />
          <CardBody>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                start();
              }}
            >
              {chosen.lock === "password" ? (
                <PasswordField
                  label={text.password}
                  hint={text.aadhaarHint}
                  error={wrongPassword}
                  value={password}
                  onChange={(value) => {
                    setPassword(value);
                    if (failure) reset();
                  }}
                  disabled={job.running}
                />
              ) : null}
              <p className="text-xs text-fg-subtle">{text.rightsNote}</p>
              <Button type="submit" className="w-full sm:w-auto" size="lg" disabled={chosen.lock === "password" && !password} loading={job.running}>
                {chosen.lock === "password" ? text.unlock : text.removeRestrictions}
              </Button>
            </form>
          </CardBody>
        </Card>
      ) : null}

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} /> : null}
      {failure && !wrongPassword ? <ErrorMessage error={failure} /> : null}
      {result ? (
        <PdfResult bytes={result.bytes} pageCount={result.pageCount} filename={result.name} originalSize={chosen?.file.size} title={text.resultTitle}>
          <Alert tone="success" live={false}>
            {text.checked}
          </Alert>
          {result.signed ? (
            <Alert tone="warning" live={false}>
              {text.signed}
            </Alert>
          ) : null}
        </PdfResult>
      ) : null}
    </div>
  );
}
