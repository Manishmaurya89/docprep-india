"use client";

import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button, IconButton } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox, SegmentedControl, SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Progress";
import { Slider } from "@/components/ui/Slider";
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
import { type FillColor, type FillItem, type FillKind, MAX_FILL_SIZE, MIN_FILL_SIZE, isWinAnsi } from "@/lib/file-processing/pdf/fill-layout";
import type { FormFieldInfo, PdfOutput } from "@/lib/file-processing/pdf/operations";
import { watermarkDate } from "@/lib/file-processing/watermark/layout";
import { useI18n } from "@/lib/i18n/client";
import { FillEditor } from "./FillEditor";

const DEFAULT_SIZE: Record<FillKind, number> = { text: 11, tick: 12, cross: 12 };
const MAX_TEXT = 500;

type Answers = Record<string, string | boolean>;

/** Reads the form fields of the chosen PDF on this device. */
function useFormFields(bytes: Uint8Array | null) {
  const [read, setRead] = useState<{ bytes: Uint8Array; fields: FormFieldInfo[] } | null>(null);
  useEffect(() => {
    if (!bytes) return;
    let cancelled = false;
    import("@/lib/file-processing/pdf/operations")
      .then(({ readFormFields }) => readFormFields(bytes))
      // A form this tool cannot read is treated as having no fields: text can still be added.
      .catch(() => [])
      .then((fields) => {
        if (!cancelled) setRead({ bytes, fields });
      });
    return () => {
      cancelled = true;
    };
  }, [bytes]);
  const current = read && read.bytes === bytes ? read : null;
  return { fields: current?.fields ?? [], loading: Boolean(bytes) && !current };
}

/** Fills a PDF form's fields and adds text, ticks, crosses and dates anywhere on its pages. */
export function FillPdfTool() {
  const { t } = useI18n();
  const text = t.fillPdf;
  const job = useProcessingJob<PdfOutput & { fieldsFilled: number; added: number }>();
  const { reset } = job;
  const input = usePdfInput(reset);
  useHandOff("fill-pdf", input.select);
  const { pdf } = input;
  const preview = usePdfDocument(pdf?.bytes ?? null);
  const form = useFormFields(pdf?.bytes ?? null);

  const [answers, setAnswers] = useState<Answers>({});
  const [items, setItems] = useState<FillItem[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [flatten, setFlatten] = useState(false);
  const [color, setColor] = useState<FillColor>("black");
  // Worked out on this device; only drawn on the page.
  const [today] = useState(() => watermarkDate(new Date()));
  const ids = useRef(0);

  // A new PDF starts empty, on its first page.
  const [seenPdf, setSeenPdf] = useState(pdf);
  if (pdf !== seenPdf) {
    setSeenPdf(pdf);
    setAnswers({});
    setItems([]);
    setSelected(null);
    setPage(0);
  }

  const pageCount = pdf?.pageCount ?? 1;
  const fields = form.fields;
  const numbered = fields.map((field, index) => ({ number: index + 1, field }));
  const valueOf = (field: FormFieldInfo) => (field.name in answers ? answers[field.name]! : field.value);
  const badFields = fields.filter((field) => field.kind === "text" && !isWinAnsi(String(valueOf(field))));
  const selectedItem = items.find((item) => item.id === selected) ?? null;

  const answer = (name: string, value: string | boolean) => {
    setAnswers((current) => ({ ...current, [name]: value }));
    reset();
  };
  const edit = (next: FillItem[]) => {
    setItems(next);
    reset();
  };
  const update = (item: FillItem) => edit(items.map((each) => (each.id === item.id ? item : each)));
  const remove = (id: number) => {
    edit(items.filter((item) => item.id !== id));
    if (selected === id) setSelected(null);
  };
  const add = (kind: FillKind, value = "") => {
    const onPage = items.filter((item) => item.page === page).length;
    const item: FillItem = { id: ++ids.current, page, kind, x: 0.3, y: Math.min(0.85, 0.3 + onPage * 0.05), size: DEFAULT_SIZE[kind], text: value, color };
    edit([...items, item]);
    setSelected(item.id);
  };
  const goTo = (next: number) => {
    setPage(Math.min(pageCount - 1, Math.max(0, next)));
    setSelected(null);
  };

  const changedFields = Object.keys(answers);
  const hasWork = changedFields.length > 0 || items.some((item) => item.kind !== "text" || item.text.trim()) || (flatten && fields.length > 0);

  const start = () => {
    if (!pdf || !hasWork || badFields.length) return;
    const chosen = items.filter((item) => item.kind !== "text" || item.text.trim());
    const filled = { ...answers };
    void job.run(async () => {
      const [{ fillPdf }, { textPicture }] = await Promise.all([import("@/lib/file-processing/pdf/operations"), import("./text-picture")]);
      const placed = await Promise.all(chosen.map(async (item) => (item.kind === "text" && !isWinAnsi(item.text) ? { ...item, picture: await textPicture(item) } : item)));
      const output = await fillPdf(pdf.bytes, { fields: filled, items: placed, flatten });
      return { ...output, fieldsFilled: Object.keys(filled).length, added: chosen.length };
    });
  };

  const result = job.state.status === "success" ? job.state.result : null;
  const itemLabel = (item: FillItem) => (item.kind === "text" ? text.textItem(item.text.trim() || text.empty) : text.markItem[item.kind]);

  return (
    <div className="space-y-6">
      <PdfInputPanel {...input} onSelect={input.select} onClear={input.clear} disabled={job.running} />

      {pdf ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Card>
            <CardHeader title={text.pageTitle} description={text.pageHelp} />
            <CardBody className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" icon="plus" onClick={() => add("text")} disabled={job.running}>
                  {text.addText}
                </Button>
                <Button variant="secondary" size="sm" icon="plus" onClick={() => add("text", today)} disabled={job.running}>
                  {text.addDate}
                </Button>
                <Button variant="secondary" size="sm" icon="check" onClick={() => add("tick")} disabled={job.running}>
                  {text.addTick}
                </Button>
                <Button variant="secondary" size="sm" icon="x" onClick={() => add("cross")} disabled={job.running}>
                  {text.addCross}
                </Button>
                {pageCount > 1 ? (
                  <div className="ml-auto flex items-center gap-2" data-testid="fill-pages">
                    <IconButton icon="arrowLeft" label={text.previousPage} variant="secondary" size="md" onClick={() => goTo(page - 1)} disabled={page === 0} />
                    <span className="tabular text-sm text-fg-muted">{text.pageOf(page + 1, pageCount)}</span>
                    <IconButton icon="arrowRight" label={text.nextPage} variant="secondary" size="md" onClick={() => goTo(page + 1)} disabled={page === pageCount - 1} />
                  </div>
                ) : null}
              </div>
              {preview.doc ? (
                <FillEditor
                  doc={preview.doc}
                  page={page}
                  items={items.filter((item) => item.page === page)}
                  fields={numbered}
                  selected={selected}
                  disabled={job.running}
                  onSelect={setSelected}
                  onUpdate={update}
                  onRemove={remove}
                  label={text.editorLabel}
                  itemLabel={itemLabel}
                  failedText={t.pdf.previewUnavailable}
                />
              ) : preview.error ? (
                <ErrorMessage error={preview.error} />
              ) : (
                <div className="flex h-64 items-center justify-center text-fg-muted">
                  <Spinner />
                </div>
              )}
              <p className="text-xs text-fg-subtle">{text.keyboardHelp}</p>
            </CardBody>
          </Card>

          <div className="space-y-6 lg:self-start">
            {selectedItem ? (
              <Card data-testid="fill-selected">
                <CardHeader title={selectedItem.kind === "text" ? text.selectedText : text.markItem[selectedItem.kind]} />
                <CardBody className="space-y-4">
                  {selectedItem.kind === "text" ? (
                    <TextAreaField
                      label={text.textLabel}
                      hint={isWinAnsi(selectedItem.text) ? undefined : text.pictureNote}
                      value={selectedItem.text}
                      maxLength={MAX_TEXT}
                      rows={3}
                      // Not kept by the browser: what is typed stays on this page only.
                      autoComplete="off"
                      disabled={job.running}
                      onChange={(event) => update({ ...selectedItem, text: event.target.value })}
                    />
                  ) : null}
                  <Slider
                    label={selectedItem.kind === "text" ? text.textSize : text.markSize}
                    value={selectedItem.size}
                    min={MIN_FILL_SIZE}
                    max={MAX_FILL_SIZE}
                    onChange={(size) => update({ ...selectedItem, size })}
                    format={(value) => `${value} pt`}
                    disabled={job.running}
                  />
                  <SegmentedControl
                    legend={text.colorLegend}
                    value={selectedItem.color}
                    onChange={(value) => {
                      setColor(value);
                      update({ ...selectedItem, color: value });
                    }}
                    options={[
                      { value: "black", label: text.colors.black },
                      { value: "blue", label: text.colors.blue },
                    ]}
                  />
                  <Button variant="ghost" size="sm" icon="trash" onClick={() => remove(selectedItem.id)} disabled={job.running}>
                    {text.remove}
                  </Button>
                </CardBody>
              </Card>
            ) : null}

            <Card data-testid="fill-fields">
              <CardHeader title={text.fieldsTitle} description={form.loading ? undefined : fields.length ? text.fieldsFound(fields.length) : text.noFields} />
              <CardBody className="space-y-4">
                {form.loading ? (
                  <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
                    <Spinner className="h-4 w-4" /> {text.readingFields}
                  </p>
                ) : null}
                {numbered.map(({ number, field }) => (
                  <FieldInput key={field.name} number={number} field={field} value={valueOf(field)} disabled={job.running} onChange={(value) => answer(field.name, value)} />
                ))}
                {fields.length ? <Checkbox label={text.flatten} description={text.flattenText} checked={flatten} disabled={job.running} onChange={(event) => { setFlatten(event.target.checked); reset(); }} /> : null}
              </CardBody>
            </Card>

            <Card>
              <CardBody className="space-y-3">
                {badFields.length ? <Alert tone="warning">{text.englishOnly(badFields.map((field) => field.label).join(", "))}</Alert> : null}
                <Button className="w-full" size="lg" onClick={start} loading={job.running} disabled={!hasWork || badFields.length > 0}>
                  {text.button}
                </Button>
                {!hasWork ? <p className="text-sm text-fg-subtle">{text.nothingYet}</p> : null}
              </CardBody>
            </Card>
          </div>
        </div>
      ) : null}

      {job.state.status === "running" ? <ProcessingIndicator label={text.running} onCancel={job.cancel} /> : null}
      {job.state.status === "idle" && job.state.cancelled ? <Alert tone="info">{t.common.cancelledUnchanged}</Alert> : null}
      {job.state.status === "error" ? <ErrorMessage error={job.state.error} /> : null}
      {result && pdf ? (
        <PdfResult
          bytes={result.bytes}
          pageCount={result.pageCount}
          filename={outputName(pdf.file.name, "filled", "pdf")}
          title={text.resultTitle}
          extraStats={[
            { label: text.fieldsStat, value: result.fieldsFilled },
            { label: text.addedStat, value: result.added },
          ]}
        >
          <FirstPage bytes={result.bytes} page={page} caption={text.pageOf(page + 1, pageCount)} />
          <p className="text-sm text-fg-muted">{text.checkResult}</p>
        </PdfResult>
      ) : null}
    </div>
  );
}

function FieldInput({ number, field, value, disabled, onChange }: { number: number; field: FormFieldInfo; value: string | boolean; disabled: boolean; onChange: (value: string | boolean) => void }) {
  const { t } = useI18n();
  const text = t.fillPdf;
  const label = `${number}. ${field.label}`;
  const off = disabled || field.readOnly;
  const hint = field.readOnly ? text.readOnly : field.widgets[0] ? text.onPage(field.widgets[0].page + 1) : undefined;
  if (field.kind === "checkbox") return <Checkbox label={label} description={hint} checked={value === true} disabled={off} onChange={(event) => onChange(event.target.checked)} />;
  if (field.kind === "text") {
    const error = isWinAnsi(String(value)) ? undefined : text.englishField;
    const common = { label, hint, error, value: String(value), maxLength: field.maxLength ?? undefined, disabled: off, autoComplete: "off" };
    return field.multiline ? (
      <TextAreaField {...common} rows={3} onChange={(event) => onChange(event.target.value)} />
    ) : (
      <TextField {...common} onChange={(event) => onChange(event.target.value)} />
    );
  }
  return (
    <SelectField label={label} hint={hint} value={String(value)} disabled={off} onChange={(event) => onChange(event.target.value)}>
      <option value="">{text.noChoice}</option>
      {field.options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </SelectField>
  );
}

function FirstPage({ bytes, page, caption }: { bytes: Uint8Array; page: number; caption: string }) {
  const { doc } = usePdfDocument(bytes);
  return (
    <figure className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface-muted p-3" data-testid="fill-result-page">
      {doc ? <PdfThumbnail doc={doc} pageNumber={page + 1} width={320} /> : <div className="h-96 w-[320px] max-w-full" />}
      <figcaption className="text-xs text-fg-subtle">{caption}</figcaption>
    </figure>
  );
}
