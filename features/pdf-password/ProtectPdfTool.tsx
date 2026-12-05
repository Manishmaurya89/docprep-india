"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Field";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { ProcessingIndicator } from "@/components/workspace/ProcessingIndicator";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { useProcessingJob } from "@/components/workspace/hooks/useProcessingJob";
import { PdfInputPanel } from "@/features/pdf-tools/PdfInputPanel";
import { PdfResult } from "@/features/pdf-tools/PdfResult";
import { usePdfInput } from "@/features/pdf-tools/usePdfInput";
import { outputName } from "@/lib/file-processing/filenames";
import { type PdfPermissions, ALL_ALLOWED, PASSWORD_PATTERN } from "@/lib/file-processing/pdf/password-rules";
import { useI18n } from "@/lib/i18n/client";
import { PasswordField } from "./PasswordField";

interface Protected {
  bytes: Uint8Array;
  pageCount: number;
  restricted: boolean;
  name: string;
}

export function ProtectPdfTool() {
  const { t } = useI18n();
  const text = t.pdfPassword.protect;
  const job = useProcessingJob<Protected>();
  const { reset } = job;
  const input = usePdfInput(reset);
  useHandOff("protect-pdf", input.select);
  const { pdf } = input;
  // Kept only in this page's memory, never saved.
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [permissions, setPermissions] = useState<PdfPermissions>(ALL_ALLOWED);

  const badCharacters = password !== "" && !PASSWORD_PATTERN.test(password);
  const mismatch = confirm !== "" && confirm !== password;
  const ready = Boolean(pdf) && password !== "" && !badCharacters && confirm === password;

  const start = () => {
    if (!pdf || !ready) return;
    const typed = password;
    const allowed = permissions;
    void job.run(async () => {
      const { protectPdf } = await import("@/lib/file-processing/pdf/password");
      const result = await protectPdf(pdf.bytes, typed, allowed, pdf.file.name);
      return { ...result, name: outputName(pdf.file.name, "protected", "pdf") };
    });
  };

  const allow = (key: keyof PdfPermissions, value: boolean) => {
    setPermissions((current) => ({ ...current, [key]: value }));
    reset();
  };

  const result = job.state.status === "success" ? job.state.result : null;
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <PdfInputPanel pdf={pdf} error={input.error} inspecting={input.inspecting} onSelect={input.select} onClear={input.clear} disabled={job.running} />
        <Card>
          <CardHeader title={text.settings} />
          <CardBody>
            <form
              className="space-y-5"
              onSubmit={(event) => {
                event.preventDefault();
                start();
              }}
            >
              <PasswordField
                label={text.password}
                value={password}
                onChange={(value) => {
                  setPassword(value);
                  reset();
                }}
                hint={password !== "" && !badCharacters && password.length < 8 ? text.short : undefined}
                error={badCharacters ? text.characters : undefined}
                disabled={job.running}
              />
              <PasswordField
                label={text.confirm}
                value={confirm}
                onChange={(value) => {
                  setConfirm(value);
                  reset();
                }}
                error={mismatch ? text.mismatch : undefined}
                disabled={job.running}
              />
              <fieldset className="space-y-2.5">
                <legend className="mb-2 text-sm font-medium text-fg">{text.canLegend}</legend>
                <Checkbox label={text.print} checked={permissions.print} onChange={(e) => allow("print", e.target.checked)} disabled={job.running} />
                <Checkbox label={text.copy} checked={permissions.copy} onChange={(e) => allow("copy", e.target.checked)} disabled={job.running} />
                <Checkbox label={text.edit} checked={permissions.edit} onChange={(e) => allow("edit", e.target.checked)} disabled={job.running} />
                <p className="text-xs text-fg-subtle">{text.permissionsNote}</p>
              </fieldset>
              <Button type="submit" className="w-full" size="lg" disabled={!ready} loading={job.running}>
                {text.button}
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} /> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}
      {result ? (
        <PdfResult
          bytes={result.bytes}
          pageCount={result.pageCount}
          filename={result.name}
          title={text.resultTitle}
          extraStats={[
            { label: text.lockedWith, value: "AES-256" },
            { label: text.limits, value: result.restricted ? text.limitsOn : text.limitsOff },
          ]}
        >
          <Alert tone="success" live={false}>
            {text.checked}
          </Alert>
          <Alert tone="warning" live={false}>
            {text.remember}
          </Alert>
          <p className="text-sm text-fg-muted">{text.share}</p>
        </PdfResult>
      ) : null}
    </div>
  );
}
