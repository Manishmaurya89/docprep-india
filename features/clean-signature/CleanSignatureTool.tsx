"use client";

import { useEffect, useMemo, useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { ButtonLink, IconButton } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { SegmentedControl } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Progress";
import { DownloadButton } from "@/components/workspace/DownloadButton";
import { ErrorMessage } from "@/components/workspace/ErrorMessage";
import { ImagePreview } from "@/components/workspace/ImagePreview";
import { StatList } from "@/components/workspace/StatList";
import { useHandOff } from "@/components/workspace/hooks/useHandOff";
import { ImageInputPanel } from "@/features/image-tools/ImageInputPanel";
import { useImageInput } from "@/features/image-tools/useImageInput";
import type { InkColor } from "@/features/sign-pdf/signature-image";
import { type ProcessingError, toProcessingError } from "@/lib/file-processing/errors";
import { outputName } from "@/lib/file-processing/filenames";
import { formatBytes, formatDimensions, formatExactBytes } from "@/lib/file-processing/format";
import { handOff } from "@/lib/handoff";
import { useI18n } from "@/lib/i18n/client";
import { type CleanSignature, type QuarterTurn, type SignatureBackground, cleanSignature } from "./clean";

export function CleanSignatureTool() {
  const { t, href } = useI18n();
  const text = t.cleanSignature;
  const input = useImageInput();
  useHandOff("clean-signature", input.select);
  const { image } = input;
  const [ink, setInk] = useState<InkColor>("black");
  const [background, setBackground] = useState<SignatureBackground>("white");
  const [turn, setTurn] = useState<QuarterTurn>(0);

  // A new photo starts upright.
  const [seenImage, setSeenImage] = useState(image);
  if (image !== seenImage) {
    setSeenImage(image);
    setTurn(0);
  }

  // Remade whenever what it is made from changes; a newer request replaces an older one.
  const inputs = useMemo(() => ({ image, ink, background, turn }), [image, ink, background, turn]);
  const [done, setDone] = useState<{ inputs: typeof inputs; result: CleanSignature | null; error: ProcessingError | null } | null>(null);
  useEffect(() => {
    const { image, ink, background, turn } = inputs;
    if (!image) return;
    let cancelled = false;
    cleanSignature(image, ink, background, turn)
      .then((result) => !cancelled && setDone({ inputs, result, error: null }))
      .catch((error: unknown) => !cancelled && setDone({ inputs, result: null, error: toProcessingError(error) }));
    return () => {
      cancelled = true;
    };
  }, [inputs]);
  const current = done?.inputs === inputs ? done : null;
  const working = Boolean(image) && !current;
  const result = current?.result ?? null;
  const name = image ? outputName(image.file.name, "clean", result?.format === "png" ? "png" : "jpg") : "";
  const rotate = (by: number) => setTurn((value) => ((((value + by) % 360) + 360) % 360) as QuarterTurn);
  const asFile = (made: CleanSignature) => new File([made.blob], name, { type: made.blob.type });

  return (
    <div className="space-y-6">
      <ImageInputPanel {...input} onSelect={input.select} onClear={input.clear} title={text.inputTitle} art={<DocumentArt type="signature" className="h-16 w-16" />} />
      {!image ? <p className="text-sm text-fg-muted">{text.photoTips}</p> : null}

      {image ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <Card>
            <CardHeader title={text.settingsTitle} />
            <CardBody className="space-y-5">
              <SegmentedControl
                legend={text.inkLegend}
                value={ink}
                onChange={setInk}
                options={[
                  { value: "black", label: text.inks.black },
                  { value: "blue", label: text.inks.blue },
                ]}
              />
              <SegmentedControl
                legend={text.backgroundLegend}
                value={background}
                onChange={setBackground}
                hint={text.backgroundHints[background]}
                options={[
                  { value: "white", label: text.backgrounds.white },
                  { value: "transparent", label: text.backgrounds.transparent },
                ]}
              />
              <div>
                <p className="mb-1.5 text-sm font-medium text-fg">{text.turn}</p>
                <div className="flex gap-2">
                  <IconButton icon="rotateCcw" label={t.image.crop.rotateLeft} variant="secondary" size="md" onClick={() => rotate(-90)} />
                  <IconButton icon="rotateCw" label={t.image.crop.rotateRight} variant="secondary" size="md" onClick={() => rotate(90)} />
                </div>
              </div>
            </CardBody>
          </Card>

          <Card data-testid="clean-signature-result" data-format={result?.format} data-output-size={result?.blob.size}>
            <CardHeader
              title={text.resultTitle}
              actions={result ? <DownloadButton blob={result.blob} filename={name} label={text.download(result.format === "png" ? "PNG" : "JPG")} /> : null}
            />
            <CardBody className="space-y-4">
              {working ? (
                <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
                  <Spinner className="h-4 w-4" /> {text.working}
                </p>
              ) : null}
              {current?.error ? <ErrorMessage error={current.error} /> : null}
              {result ? (
                <>
                  <ImagePreview blob={result.blob} alt={text.resultAlt} maxHeight="16rem" />
                  <StatList
                    stats={[
                      { label: text.dimensions, value: formatDimensions(result.width, result.height) },
                      { label: text.fileSize, value: formatBytes(result.blob.size), detail: formatExactBytes(result.blob.size, t.format), emphasis: true },
                      { label: text.savedAs, value: result.format === "png" ? "PNG" : "JPG", detail: result.format === "png" ? text.backgrounds.transparent : text.backgrounds.white },
                      { label: text.inkLegend, value: text.inks[ink] },
                    ]}
                  />
                  <div className="space-y-1">
                    <div className="flex flex-wrap gap-2">
                      <ButtonLink href={href("/tools/photo-signature")} variant="secondary" icon="arrowRight" onClick={() => handOff(asFile(result), "photo-signature")}>
                        {text.toForm}
                      </ButtonLink>
                      <ButtonLink href={href("/tools/compress-image")} variant="ghost" icon="arrowRight" onClick={() => handOff(asFile(result), "compress-image")}>
                        {text.smaller}
                      </ButtonLink>
                    </div>
                    <p className="text-xs text-fg-subtle">{text.toFormText}</p>
                  </div>
                </>
              ) : null}
            </CardBody>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
