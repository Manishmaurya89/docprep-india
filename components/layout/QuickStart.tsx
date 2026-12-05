"use client";

import Link from "next/link";
import { type DragEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { DocumentArt } from "@/components/illustrations/DocumentArt";
import { Alert } from "@/components/ui/Alert";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Progress";
import { type DetectedFormat, FORMAT_LABELS, detectBlobFormat, unsupportedFormatHintDetail } from "@/lib/file-processing/detect";
import { renderDetail } from "@/lib/file-processing/errors";
import { formatBytes } from "@/lib/file-processing/format";
import { handOff } from "@/lib/handoff";
import { useI18n } from "@/lib/i18n/client";
import { localizedTools } from "@/lib/tools/localize";
import { type Suggestion, suggestTools } from "@/lib/tools/suggest";
import { IMAGE_ACCEPT } from "@/features/image-tools/ImageInputPanel";
import { useIsMac } from "./SearchDialog";
import { ToolIcon } from "./ToolIcon";

const ACCEPT = `${IMAGE_ACCEPT},application/pdf,.pdf`;

interface Picked {
  files: File[];
  formats: DetectedFormat[];
  suggestion: Suggestion;
}

/**
 * The home page's drop zone: drop, choose or paste photos or PDFs, see the
 * tools that work on them, and open one with the files already in it. The
 * files stay in this page's memory and go to the tool during in-app
 * navigation (lib/handoff.ts); nothing is uploaded or stored.
 */
export function QuickStart() {
  const { t, locale } = useI18n();
  const q = t.quickStart;
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const sequence = useRef(0);
  const mac = useIsMac();
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const tools = useMemo(() => new Map(localizedTools(t, locale).map((tool) => [tool.slug, tool])), [t, locale]);

  const take = useCallback(async (files: File[]) => {
    if (!files.length) return;
    const current = ++sequence.current;
    setReading(true);
    // Formats come from the files' first bytes, never from their names.
    const formats = await Promise.all(files.map((file) => detectBlobFormat(file).catch((): DetectedFormat => "unknown")));
    if (current !== sequence.current) return;
    setPicked({ files, formats, suggestion: suggestTools(formats) });
    setReading(false);
  }, []);

  // Paste a copied file or screenshot anywhere on the page.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.files ?? []);
      if (!files.length || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      void take(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [take]);

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    void take(Array.from(event.dataTransfer.files));
  };

  const suggestion = picked?.suggestion;
  const ok = suggestion && "tools" in suggestion ? suggestion : null;

  return (
    <section
      aria-label={q.label}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
      className={cn(
        "rounded-2xl border-2 border-dashed bg-surface p-2 text-left shadow-card transition-colors",
        dragging ? "border-accent bg-accent-soft" : "border-border-strong",
      )}
    >
      <input
        ref={input}
        id={id}
        type="file"
        multiple
        accept={ACCEPT}
        // Named the same as the visible button, also once the label card is replaced by the suggestions.
        aria-label={t.dropzone.chooseFile}
        data-testid="quick-start-input"
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          void take(files);
        }}
      />

      {ok && picked ? (
        <div className="space-y-4 p-3 sm:p-4" data-testid="quick-start-suggestions">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex min-w-0 items-center gap-2 text-sm text-fg-muted">
              <Icon name={ok.kind === "pdf" ? "file" : "image"} className="h-5 w-5 shrink-0 text-fg-subtle" />
              <span className="min-w-0 truncate">
                {ok.count === 1
                  ? `${picked.files[0]!.name} · ${FORMAT_LABELS[picked.formats[0]!]} · ${formatBytes(picked.files[0]!.size)}`
                  : `${ok.kind === "pdf" ? q.pdfs(ok.count) : q.photos(ok.count)} · ${formatBytes(picked.files.reduce((sum, file) => sum + file.size, 0))}`}
              </span>
            </p>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-muted"
            >
              <Icon name="upload" className="h-4 w-4" />
              {t.common.chooseAnother}
            </button>
          </div>
          <h2 className="text-lg font-semibold text-fg">{q.question(ok.count)}</h2>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {ok.tools.map((slug) => {
              const tool = tools.get(slug);
              if (!tool) return null;
              return (
                <li key={slug}>
                  <Link
                    href={tool.href}
                    onClick={() => handOff(picked.files, slug)}
                    className="lift group flex h-full items-center gap-3 rounded-xl border border-border bg-surface p-3 hover:border-accent/50"
                  >
                    <ToolIcon icon={tool.icon} category={tool.category} className="h-10 w-10 rounded-lg" />
                    <span className="min-w-0 flex-1 text-sm font-medium text-fg group-hover:text-accent">{tool.title}</span>
                    <Icon name="arrowRight" className="h-4 w-4 shrink-0 text-fg-subtle group-hover:text-accent" />
                  </Link>
                </li>
              );
            })}
          </ul>
          {ok.oneAtATime ? <p className="text-sm text-fg-subtle">{q.oneAtATime[ok.kind]}</p> : null}
        </div>
      ) : (
        // Phones: the button first and no "drop" wording (there is no dragging there). Wider screens: one compact row.
        <label
          htmlFor={id}
          className="flex cursor-pointer flex-col items-center gap-2 rounded-xl px-4 py-4 text-center focus-within:outline-2 focus-within:outline-focus sm:flex-row sm:gap-5 sm:px-5 sm:py-5 sm:text-left"
        >
          <span className="hidden shrink-0 items-center sm:flex" aria-hidden="true">
            <DocumentArt type="photograph" className="h-12 w-12 -rotate-6" />
            <DocumentArt type="other" className="-ml-2 h-12 w-12 rotate-6" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col items-center gap-1 sm:items-start">
            <span className="hidden text-lg font-semibold text-fg sm:block">{q.title}</span>
            <span className="text-sm text-fg-muted">{q.text}</span>
            <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-xs font-medium text-success">
              <Icon name="lock" className="h-3.5 w-3.5" />
              {t.dropzone.local}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-center gap-1.5 max-sm:order-first">
            <span className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2 text-sm font-medium text-accent-fg shadow-card" aria-hidden="true">
              <Icon name="upload" className="h-4 w-4" />
              {t.dropzone.chooseFile}
            </span>
            <span className="hidden items-center gap-1.5 text-xs text-fg-subtle sm:inline-flex" aria-hidden="true">
              {q.paste}
              <kbd className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[0.7rem]">{mac ? "⌘ V" : "Ctrl V"}</kbd>
            </span>
          </span>
        </label>
      )}

      {reading ? (
        <p role="status" className="flex items-center justify-center gap-2 p-2 text-sm text-fg-muted">
          <Spinner className="h-4 w-4" /> {q.reading}
        </p>
      ) : null}
      {suggestion && "problem" in suggestion && suggestion.problem !== "empty" && picked ? (
        <div className="p-2">
          <Alert tone="danger" title={suggestion.problem === "unsupported" ? q.unsupported(picked.files[suggestion.index]!.name) : q.mixed}>
            {suggestion.problem === "unsupported" ? <p>{renderDetail(unsupportedFormatHintDetail(suggestion.format), t.errors)}</p> : null}
          </Alert>
        </div>
      ) : null}
    </section>
  );
}
