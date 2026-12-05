"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icons";
import { useI18n } from "@/lib/i18n/client";
import { localizedTools } from "@/lib/tools/localize";
import { myToolList } from "@/lib/tools/my-tools";
import { type ToolDefinition, homeTiles, searchTools } from "@/lib/tools/registry";
import { useMyTools } from "@/lib/tools/use-my-tools";
import { ToolIcon } from "./ToolIcon";

const noSubscribe = () => () => {};

/** Apple keyboards say ⌘ where others say Ctrl. False on the server and while hydrating. */
export function useIsMac(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => /Mac|iPhone|iPad/.test(navigator.userAgent),
    () => false,
  );
}

function isTyping(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return Boolean(element && (element.tagName === "INPUT" || element.tagName === "TEXTAREA" || element.tagName === "SELECT" || element.isContentEditable));
}

/**
 * The header's "Search tools" button. Ctrl+K (⌘K on a Mac), or "/" when not
 * typing, opens it from anywhere on the site.
 */
export function SearchLauncher() {
  const { t } = useI18n();
  const mac = useIsMac();
  const [open, setOpen] = useState(false);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const shortcut = event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey;
    const slash = event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey && !isTyping(event.target);
    if (!shortcut && !slash) return;
    if (open) {
      // Already open: keep the browser's own Ctrl+K from taking focus away.
      if (shortcut) event.preventDefault();
      return;
    }
    // Leave other dialogs (a password prompt…) alone.
    if (document.querySelector("dialog[open]")) return;
    event.preventDefault();
    setOpen(true);
  });

  useEffect(() => {
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K /"
        data-testid="search-launcher"
        className="inline-flex h-10 items-center gap-2 rounded-md px-2.5 text-sm text-fg-muted hover:bg-surface-muted hover:text-fg lg:h-9 lg:w-56 lg:border lg:border-border lg:bg-canvas lg:px-3"
      >
        <Icon name="search" className="h-5 w-5 lg:h-4 lg:w-4" />
        <span className="sr-only lg:not-sr-only lg:flex-1 lg:text-left">{t.search.label}</span>
        <kbd aria-hidden="true" className="hidden rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[0.7rem] text-fg-subtle lg:inline">
          {mac ? "⌘ K" : "Ctrl K"}
        </kbd>
      </button>
      {open ? <SearchDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

interface Group {
  id: string;
  label: string | null;
  tools: ToolDefinition[];
}

function SearchDialog({ onClose }: { onClose: () => void }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const mine = useMyTools();
  const tools = useMemo(() => localizedTools(t, locale), [t, locale]);

  const groups = useMemo<Group[]>(() => {
    if (query.trim()) return [{ id: "results", label: null, tools: searchTools(query, tools) }];
    const bySlug = new Map(tools.map((tool) => [tool.slug, tool]));
    const yours = myToolList(mine).flatMap(({ slug }) => bySlug.get(slug) ?? []);
    const rest = homeTiles().flatMap((tool) => bySlug.get(tool.slug) ?? []).filter((tool) => !yours.includes(tool));
    return [...(yours.length ? [{ id: "yours", label: t.search.yours, tools: yours }] : []), { id: "all", label: t.search.all, tools: rest }];
  }, [query, tools, mine, t]);

  const options = groups.flatMap((group) => group.tools);
  /** Index in `options` of each group's first tool. */
  const starts = groups.map((_, at) => groups.slice(0, at).reduce((sum, group) => sum + group.tools.length, 0));
  const activeIndex = Math.min(active, options.length - 1);
  const optionId = (index: number) => `${id}-option-${index}`;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (activeIndex >= 0) document.getElementById(`${id}-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, id]);

  /** Closes the dialog (from any element inside it) and goes to the tool. */
  const open = (tool: ToolDefinition | undefined, from: Element) => {
    if (!tool) return;
    from.closest("dialog")?.close();
    router.push(tool.href);
  };

  return (
    <dialog
      ref={dialog}
      aria-label={t.search.label}
      data-testid="search-dialog"
      onClose={onClose}
      // A click on the backdrop lands on the <dialog> itself; its contents fill it.
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
      className="mx-auto mt-[10vh] w-[min(36rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-border bg-surface p-0 text-fg shadow-xl backdrop:bg-black/40"
    >
      <div className="flex max-h-[75vh] flex-col">
        <div className="relative border-b border-border">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-fg-subtle" />
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-label={t.search.label}
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
            value={query}
            placeholder={t.search.placeholder}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (!options.length) return;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((activeIndex + 1) % options.length);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((activeIndex - 1 + options.length) % options.length);
              } else if (event.key === "Enter") {
                event.preventDefault();
                open(options[activeIndex], event.currentTarget);
              }
            }}
            className="h-14 w-full bg-transparent pr-4 pl-12 text-base text-fg placeholder:text-fg-subtle focus:outline-none"
          />
        </div>
        <p aria-live="polite" className="sr-only">
          {query.trim() ? t.search.found(options.length) : ""}
        </p>
        <div id={`${id}-list`} role="listbox" aria-label={t.search.label} className="flex-1 overflow-y-auto p-2">
          {options.length === 0 ? (
            <p className="px-3 py-4 text-sm text-fg-muted">{t.search.noMatch(query)}</p>
          ) : (
            groups.map((group, groupIndex) =>
              group.tools.length ? (
                <div key={group.id} role="group" aria-labelledby={group.label ? `${id}-${group.id}` : undefined} aria-label={group.label ? undefined : t.search.label}>
                  {group.label ? (
                    <div id={`${id}-${group.id}`} className="px-3 pt-2 pb-1 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                      {group.label}
                    </div>
                  ) : null}
                  {group.tools.map((tool, toolIndex) => {
                    const at = starts[groupIndex]! + toolIndex;
                    return (
                      <div
                        key={`${group.id}-${tool.slug}`}
                        id={optionId(at)}
                        role="option"
                        aria-selected={at === activeIndex}
                        onMouseMove={() => at !== activeIndex && setActive(at)}
                        onClick={(event) => open(tool, event.currentTarget)}
                        className={cn("flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5", at === activeIndex && "bg-surface-muted")}
                      >
                        <ToolIcon icon={tool.icon} category={tool.category} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-fg">{tool.title}</span>
                          <span className="block truncate text-xs text-fg-subtle">{tool.summary}</span>
                        </span>
                        {at === activeIndex ? <Icon name="arrowRight" className="h-4 w-4 shrink-0 text-fg-subtle" /> : null}
                      </div>
                    );
                  })}
                </div>
              ) : null,
            )
          )}
        </div>
        <div aria-hidden="true" className="hidden items-center gap-4 border-t border-border bg-canvas px-4 py-2 text-xs text-fg-subtle sm:flex">
          <span>
            <kbd className="font-mono">↑ ↓</kbd> {t.search.keys.move}
          </span>
          <span>
            <kbd className="font-mono">↵</kbd> {t.search.keys.open}
          </span>
          <span>
            <kbd className="font-mono">Esc</kbd> {t.search.keys.close}
          </span>
        </div>
      </div>
    </dialog>
  );
}
