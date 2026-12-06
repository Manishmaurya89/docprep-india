"use client";

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/Progress";
import { cn } from "@/components/ui/cn";
import { drawPageInto } from "@/features/document-input/draw-page";
import { KEY_STEP, type Point } from "@/lib/file-processing/mask-boxes";
import { FILL_COLORS, type FillItem, LINE_HEIGHT, MARK_PATHS, MARK_PEN, clampFillPlace } from "@/lib/file-processing/pdf/fill-layout";
import type { FormFieldInfo } from "@/lib/file-processing/pdf/operations";
import type { PdfJsDocument } from "@/lib/file-processing/pdf/pdfjs";
import { FILL_FONTS } from "./text-picture";

const VIEW_SIDE = 1400;
const css = (item: FillItem) => `rgb(${FILL_COLORS[item.color].map((c) => Math.round(c * 255)).join(" ")})`;

/**
 * Page `page` with the form's fields outlined and numbered, and the text,
 * ticks and crosses placed on it. Drag an item to move it; a chosen item moves
 * with the arrow keys (Shift for bigger steps) and Delete removes it.
 */
export function FillEditor({
  doc,
  page,
  items,
  fields,
  selected,
  disabled,
  onSelect,
  onUpdate,
  onRemove,
  label,
  itemLabel,
  failedText,
}: {
  doc: PdfJsDocument;
  page: number;
  items: readonly FillItem[];
  /** Fields with their number in the list, for the outlines on this page. */
  fields: readonly { number: number; field: FormFieldInfo }[];
  selected: number | null;
  disabled?: boolean;
  onSelect: (id: number | null) => void;
  onUpdate: (item: FillItem) => void;
  onRemove: (id: number) => void;
  label: string;
  itemLabel: (item: FillItem) => string;
  failedText: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: Point; item: FillItem } | null>(null);
  const [shown, setShown] = useState<{ doc: PdfJsDocument; page: number; size: { width: number; height: number } | null } | null>(null);
  const current = shown && shown.doc === doc && shown.page === page ? shown : null;
  const size = current?.size ?? null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    drawPageInto(canvas, { kind: "pdf", doc }, page, VIEW_SIDE)
      .then((pageSize) => {
        if (!cancelled) setShown({ doc, page, size: pageSize });
      })
      .catch(() => {
        if (!cancelled) setShown({ doc, page, size: null });
      });
    return () => {
      cancelled = true;
    };
  }, [doc, page]);

  const pointAt = (event: PointerEvent): Point => {
    const rect = overlayRef.current!.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  };

  const begin = (event: PointerEvent, item: FillItem) => {
    if (disabled || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.preventDefault();
    event.stopPropagation();
    try {
      overlayRef.current?.setPointerCapture(event.pointerId);
    } catch {
      // The pointer may already be gone (a fast tap); dragging still works without capture.
    }
    drag.current = { start: pointAt(event), item };
    onSelect(item.id);
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
  };

  const onMove = (event: PointerEvent) => {
    const active = drag.current;
    if (!active) return;
    const point = pointAt(event);
    onUpdate({ ...active.item, x: clampFillPlace(active.item.x + point.x - active.start.x), y: clampFillPlace(active.item.y + point.y - active.start.y) });
  };

  const onKey = (event: KeyboardEvent, item: FillItem) => {
    if (disabled) return;
    if (event.key === "Delete" || (event.key === "Backspace" && item.kind !== "text")) {
      event.preventDefault();
      onRemove(item.id);
      return;
    }
    const step = event.shiftKey ? KEY_STEP * 10 : KEY_STEP;
    const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const delta = move[event.key];
    if (!delta) return;
    event.preventDefault();
    onUpdate({ ...item, x: clampFillPlace(item.x + delta[0]), y: clampFillPlace(item.y + delta[1]) });
  };

  // Sizes in points become shares of the page's width, so they scale with the view.
  const em = (points: number) => (size ? `${(points / size.width) * 100}cqw` : "1em");

  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface-muted p-2 sm:p-3">
      <div
        className="relative w-full max-w-full"
        style={size ? { aspectRatio: `${size.width / size.height}`, width: `min(100%, calc(44rem * ${size.width / size.height}))` } : undefined}
      >
        <canvas ref={canvasRef} aria-hidden="true" className={size ? "block h-full w-full bg-white shadow-card" : "hidden"} />
        {size ? (
          <div
            ref={overlayRef}
            role="group"
            aria-label={label}
            data-testid="fill-editor"
            className="absolute inset-0 select-none"
            style={{ containerType: "inline-size" }}
            onPointerDown={() => onSelect(null)}
            onPointerMove={onMove}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          >
            {fields.flatMap(({ number, field }) =>
              field.widgets
                .filter((widget) => widget.page === page)
                .map((widget, index) => (
                  <div
                    key={`${field.name}-${index}`}
                    aria-hidden="true"
                    className="pointer-events-none absolute rounded-[2px] border border-accent/60 bg-accent/10"
                    style={{ left: `${widget.x * 100}%`, top: `${widget.y * 100}%`, width: `${widget.width * 100}%`, height: `${widget.height * 100}%` }}
                  >
                    <span className="absolute -top-2 -left-2 rounded-full bg-accent px-1 text-[0.6rem] leading-4 font-semibold text-white">{number}</span>
                  </div>
                )),
            )}
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-label={itemLabel(item)}
                aria-pressed={selected === item.id}
                data-testid="fill-item"
                data-kind={item.kind}
                disabled={disabled}
                className={cn(
                  "absolute touch-none rounded-[2px] p-0 text-left whitespace-pre outline-none",
                  selected === item.id ? "ring-2 ring-accent ring-offset-1" : "hover:ring-1 hover:ring-accent/50 focus-visible:ring-2 focus-visible:ring-accent",
                  disabled ? "" : "cursor-move",
                )}
                style={{ left: `${item.x * 100}%`, top: `${item.y * 100}%`, color: css(item), fontFamily: FILL_FONTS, fontSize: em(item.size), lineHeight: LINE_HEIGHT }}
                onPointerDown={(event) => begin(event, item)}
                onFocus={() => onSelect(item.id)}
                onKeyDown={(event) => onKey(event, item)}
              >
                {item.kind === "text" ? (
                  item.text || " "
                ) : (
                  <svg viewBox="0 0 1 1" style={{ width: em(item.size), height: em(item.size), display: "block" }} aria-hidden="true">
                    <path d={MARK_PATHS[item.kind]} fill="none" stroke="currentColor" strokeWidth={MARK_PEN} strokeLinecap="round" />
                  </svg>
                )}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {!current ? (
        <div className="flex h-64 items-center justify-center text-fg-muted">
          <Spinner />
        </div>
      ) : null}
      {current && !size ? <p className="p-6 text-sm text-danger">{failedText}</p> : null}
    </div>
  );
}
