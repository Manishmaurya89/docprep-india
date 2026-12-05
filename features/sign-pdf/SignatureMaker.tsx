"use client";

import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { SegmentedControl, TextField } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Progress";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { useObjectUrl } from "@/components/workspace/hooks/useObjectUrl";
import { ImageInputPanel } from "@/features/image-tools/ImageInputPanel";
import { useImageInput } from "@/features/image-tools/useImageInput";
import { type ProcessingError, toProcessingError } from "@/lib/file-processing/errors";
import { useI18n } from "@/lib/i18n/client";
import { SignaturePad } from "./SignaturePad";
import {
  type InkColor,
  type SignatureImage,
  type Stroke,
  SCRIPT_FONTS,
  inkCss,
  signatureFromPhoto,
  signatureFromStrokes,
  signatureFromText,
} from "./signature-image";

type Mode = "draw" | "type" | "photo";

/** Draw, type or photograph a signature. Reports the finished picture (or null) whenever it changes. */
export function SignatureMaker({
  signature,
  onChange,
  disabled,
}: {
  signature: SignatureImage | null;
  onChange: (signature: SignatureImage | null) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const text = t.signPdf;
  const [mode, setMode] = useState<Mode>("draw");
  const [ink, setInk] = useState<InkColor>("black");
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [name, setName] = useState("");
  const photo = useImageInput();
  const report = useEffectEvent(onChange);

  // Remake the picture whenever what it is made from changes; a newer request replaces an older one.
  const inputs = useMemo(() => ({ mode, ink, strokes, name, image: photo.image }), [mode, ink, strokes, name, photo.image]);
  const [done, setDone] = useState<{ inputs: typeof inputs; error: ProcessingError | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const { mode, ink, strokes, name, image } = inputs;
    const making =
      mode === "draw"
        ? signatureFromStrokes(strokes, ink)
        : mode === "type"
          ? signatureFromText(name, ink)
          : image
            ? signatureFromPhoto(image, ink)
            : Promise.resolve(null);
    making
      .then((made) => {
        if (cancelled) return;
        setDone({ inputs, error: null });
        report(made);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setDone({ inputs, error: toProcessingError(error) });
        report(null);
      });
    return () => {
      cancelled = true;
    };
  }, [inputs]);
  const working = done?.inputs !== inputs;
  const error = done?.inputs === inputs ? done.error : null;
  const previewUrl = useObjectUrl(signature?.blob ?? null);

  return (
    <Card data-testid="signature-maker">
      <CardHeader title={text.signatureTitle} description={text.signatureText} />
      <CardBody className="space-y-5">
        <SegmentedControl
          legend={text.modeLegend}
          value={mode}
          onChange={setMode}
          options={[
            { value: "draw", label: text.modes.draw },
            { value: "type", label: text.modes.type },
            { value: "photo", label: text.modes.photo },
          ]}
        />

        {mode === "draw" ? (
          <div className="space-y-2">
            <SignaturePad strokes={strokes} onStrokes={setStrokes} color={inkCss(ink)} label={text.padLabel} hint={text.padHint} disabled={disabled} />
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" icon="rotateCcw" onClick={() => setStrokes((current) => current.slice(0, -1))} disabled={disabled || !strokes.length}>
                {text.undo}
              </Button>
              <Button variant="ghost" size="sm" icon="trash" onClick={() => setStrokes([])} disabled={disabled || !strokes.length}>
                {text.clear}
              </Button>
            </div>
          </div>
        ) : mode === "type" ? (
          <TextField
            label={text.nameLabel}
            hint={text.nameHint}
            value={name}
            maxLength={60}
            // Not added to the browser's form history: what is typed here stays on this page only.
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            onChange={(event) => setName(event.target.value)}
          />
        ) : (
          <div className="space-y-2">
            <ImageInputPanel
              {...photo}
              onSelect={photo.select}
              onClear={photo.clear}
              disabled={disabled}
              title={text.photoTitle}
              art={<DocumentArt type="signature" className="h-16 w-16" />}
            />
            <p className="text-sm text-fg-muted">{text.photoText}</p>
          </div>
        )}

        <SegmentedControl
          legend={text.inkLegend}
          value={ink}
          onChange={setInk}
          options={[
            { value: "black", label: text.inks.black },
            { value: "blue", label: text.inks.blue },
          ]}
        />

        {working && mode === "photo" && photo.image ? (
          <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
            <Spinner className="h-4 w-4" /> {text.finding}
          </p>
        ) : null}
        {error ? <ErrorMessage error={error} /> : null}
        {signature && previewUrl && mode !== "draw" ? (
          <div className="flex min-h-20 items-center justify-center rounded-lg border border-border bg-white p-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- local blob: URL */}
            <img src={previewUrl} alt={text.previewAlt} data-testid="signature-preview" className="max-h-24 max-w-full object-contain" />
          </div>
        ) : null}
        {/* Shows people what "typing" will look like before they type. */}
        {mode === "type" && !name.trim() ? (
          <p aria-hidden="true" className="text-center text-3xl text-fg-subtle" style={{ fontFamily: SCRIPT_FONTS }}>
            {text.nameSample}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
