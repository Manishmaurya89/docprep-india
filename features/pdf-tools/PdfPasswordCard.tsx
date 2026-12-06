"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Field";
import { cn } from "@/components/ui/cn";
import { useI18n } from "@/lib/i18n/client";

/**
 * Asks for the password of a locked PDF. What is typed is passed straight to
 * `onUnlock` (PDF.js on this device) and cleared; it is never stored.
 */
export function PdfPasswordCard({ wrongPassword, busy, onUnlock }: { wrongPassword: boolean; busy: boolean; onUnlock: (password: string) => Promise<void> }) {
  const { t } = useI18n();
  const text = t.pdf.toImages;
  const [password, setPassword] = useState("");
  const unlock = () => {
    if (!password) return;
    void onUnlock(password).then(() => setPassword(""));
  };
  return (
    <Card data-testid="pdf-password">
      <CardHeader title={text.lockedTitle} description={text.lockedText} />
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <TextField
            fieldClassName="min-w-[14rem] flex-1"
            label={text.password}
            type="password"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && unlock()}
            error={wrongPassword ? text.wrongPassword : undefined}
          />
          <Button onClick={unlock} disabled={!password} loading={busy} className={cn(wrongPassword ? "mb-5" : undefined)}>
            {text.unlock}
          </Button>
        </div>
        <p className="text-sm text-fg-muted">{text.aadhaarHint}</p>
      </CardBody>
    </Card>
  );
}
