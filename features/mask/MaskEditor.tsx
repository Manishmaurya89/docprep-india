"use client";

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/Progress";
import { cn } from "@/components/ui/cn";
import { type PageSource, drawPageInto } from "@/features/document-input/draw-page";
import { type MaskBox, type Point, MIN_BOX, boxBetween, boxFromKey, moveBox, resizeBox } from "@/lib/file-processing/mask-boxes";
import type { MaskColor } from "./apply-mask";

/** Longest side of the page view, in canvas pixels. */
const VIEW_SIDE = 1400;

export type MaskSource = PageSource;

type Drag = { kind: "draw" | "move" | "resize"; start: Point; box: MaskBox };

/**
 * The page with the boxes over it. Drag across the page to draw a box; drag
 * a box to move it and its corner to resize it. A chosen box moves with the
 * arrow keys (Alt + arrows resizes, Shift takes bigger steps) and Delete
 * removes it.
 */
export function MaskEditor({
  source,
  page,
  boxes,
  selected,
  color,
  disabled,
  newId,
  onSelect,
  onAdd,
  onUpdate,
  onRemove,
  label,
  boxLabel,
  failedText,
}: {
  source: MaskSource;
  page: number;
  boxes: readonly MaskBox[];
  selected: number | null;
  color: MaskColor;
  disabled?: boolean;
  newId: () => number;
  onSelect: (id: number | null) => void;
  onAdd: (box: MaskBox) => void;
  onUpdate: (box: MaskBox) => void;
  onRemove: (id: number) => void;
  label: string;
  boxLabel: (n: number) => string;
  failedText: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [draft, setDraft] = useState<MaskBox | null>(null);
  const [shown, setShown] = useState<{ source: MaskSource; page: number; ok: boolean; ratio: number } | null>(null);
  const current = shown && shown.source === source && shown.page === page ? shown : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    drawPageInto(canvas, source, page, VIEW_SIDE)
      .then(() => {
        if (!cancelled) setShown({ source, page, ok: true, ratio: canvas.width / canvas.height });
      })
      .catch(() => {
        if (!cancelled) setShown({ source, page, ok: false, ratio: 1 });
      });
    return () => {
      cancelled = true;
    };
  }, [source, page]);

  const pointAt = (event: PointerEvent): Point => {
    const rect = overlayRef.current!.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  };

  const begin = (event: PointerEvent, kind: Drag["kind"], box: MaskBox) => {
    if (disabled || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.preventDefault();
    event.stopPropagation();
    try {
      overlayRef.current?.setPointerCapture(event.pointerId);
    } catch {
      // The pointer may already be gone (a fast tap); dragging still works without capture.
    }
    drag.current = { kind, start: pointAt(event), box };
    if (kind === "draw") onSelect(null);
    else {
      onSelect(box.id);
      // Keeps the arrow keys working on the box just grabbed.
      (event.currentTarget as HTMLElement).closest("button")?.focus({ preventScroll: true });
    }
  };

  const onMove = (event: PointerEvent) => {
    const active = drag.current;
    if (!active) return;
    const point = pointAt(event);
    const dx = point.x - active.start.x;
    const dy = point.y - active.start.y;
    if (active.kind === "draw") setDraft(boxBetween(active.box.id, page, active.start, point));
    else if (active.kind === "move") onUpdate(moveBox(active.box, dx, dy));
    else onUpdate(resizeBox(active.box, dx, dy));
  };

  const onEnd = () => {
    const active = drag.current;
    drag.current = null;
    if (active?.kind === "draw" && draft && (draft.width > MIN_BOX * 1.5 || draft.height > MIN_BOX * 1.5)) {
      onAdd(draft);
      onSelect(draft.id);
    }
    setDraft(null);
  };

  const onKey = (event: KeyboardEvent, box: MaskBox) => {
    if (disabled) return;
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      onRemove(box.id);
      return;
    }
    const next = boxFromKey(box, event.key, { shift: event.shiftKey, alt: event.altKey });
    if (next) {
      event.preventDefault();
      onUpdate(next);
    }
  };

  const fill = color === "black" ? "bg-black border-black" : "bg-white border-fg-subtle border-dashed";

  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface-muted p-2 sm:p-3">
      <div className="relative w-full max-w-full" style={current?.ok ? { aspectRatio: `${current.ratio}`, maxHeight: "40rem", width: `min(100%, calc(40rem * ${current.ratio}))` } : undefined}>
        <canvas ref={canvasRef} aria-hidden="true" className={current?.ok ? "block h-full w-full bg-white shadow-card" : "hidden"} />
        {current?.ok ? (
          <div
            ref={overlayRef}
            role="group"
            aria-label={label}
            data-testid="mask-editor"
            className={cn("absolute inset-0 touch-none select-none", disabled ? "cursor-default" : "cursor-crosshair")}
            onPointerDown={(event) => begin(event, "draw", { id: newId(), page, x: 0, y: 0, width: 0, height: 0 })}
            onPointerMove={onMove}
            onPointerUp={onEnd}
            onPointerCancel={onEnd}
          >
            {boxes.map((box, index) => (
              <button
                key={box.id}
                type="button"
                aria-label={boxLabel(index + 1)}
                aria-pressed={selected === box.id}
                data-testid="mask-box"
                disabled={disabled}
                className={cn("absolute border-2 outline-none", fill, selected === box.id ? "ring-2 ring-accent ring-offset-1" : "focus-visible:ring-2 focus-visible:ring-accent", disabled ? "" : "cursor-move")}
                style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.width * 100}%`, height: `${box.height * 100}%` }}
                onPointerDown={(event) => begin(event, "move", box)}
                onFocus={() => onSelect(box.id)}
                onKeyDown={(event) => onKey(event, box)}
              >
                {selected === box.id && !disabled ? (
                  <span
                    aria-hidden="true"
                    className="absolute -right-2.5 -bottom-2.5 h-5 w-5 cursor-nwse-resize rounded-sm border-2 border-white bg-accent shadow"
                    onPointerDown={(event) => begin(event, "resize", box)}
                  />
                ) : null}
              </button>
            ))}
            {draft ? (
              <div className={cn("pointer-events-none absolute border-2 opacity-80", fill)} style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.width * 100}%`, height: `${draft.height * 100}%` }} />
            ) : null}
          </div>
        ) : null}
      </div>
      {!current ? (
        <div className="flex h-64 items-center justify-center text-fg-muted">
          <Spinner />
        </div>
      ) : null}
      {current && !current.ok ? <p className="p-6 text-sm text-danger">{failedText}</p> : null}
    </div>
  );
}
