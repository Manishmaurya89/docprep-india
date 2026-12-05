"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icons";
import { useI18n } from "@/lib/i18n/client";
import { stripLocale } from "@/lib/i18n/config";
import { CONVERT_FROM, type ConvertFrom, type ConvertTo, FORMAT_NAMES, POPULAR_CONVERSIONS, conversionPath, targetsFor } from "@/lib/tools/conversions";
import { localizeTool } from "@/lib/tools/localize";
import { myToolList } from "@/lib/tools/my-tools";
import { GROUP_ICONS, TOOL_GROUPS, type ToolDefinition, type ToolGroup, homeTiles } from "@/lib/tools/registry";
import { useMyTools } from "@/lib/tools/use-my-tools";
import { ToolIcon, toolIconName } from "./ToolIcon";

/** The tools in the page's language, in home-tile order, by group. */
function useGroupedTools(): { byGroup: Record<ToolGroup, ToolDefinition[]>; all: Map<string, ToolDefinition> } {
  const { t, locale } = useI18n();
  return useMemo(() => {
    const tools = homeTiles().map((tool) => localizeTool(tool, t, locale));
    const byGroup = Object.fromEntries(TOOL_GROUPS.map((group) => [group, tools.filter((tool) => tool.group === group)])) as Record<ToolGroup, ToolDefinition[]>;
    return { byGroup, all: new Map(tools.map((tool) => [tool.slug, tool])) };
  }, [t, locale]);
}

const targetName = (to: ConvertTo, text: string) => (to === "text" ? text : FORMAT_NAMES[to]);

/** "From [HEIC] to [JPG], Convert": opens the page that does it. */
export function ConverterPicker({ onGo, className }: { onGo?: () => void; className?: string }) {
  const { t, href } = useI18n();
  const router = useRouter();
  const id = useId();
  const [from, setFrom] = useState<ConvertFrom>("heic");
  const [to, setTo] = useState<ConvertTo>("jpg");
  const targets = targetsFor(from);
  const target = targets.includes(to) ? to : targets[0]!;
  const select =
    "h-9 w-full rounded-md border border-border-strong bg-surface px-2 text-sm text-fg focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus";

  const go = (event: FormEvent) => {
    event.preventDefault();
    router.push(href(conversionPath(from, target)));
    onGo?.();
  };

  return (
    <form onSubmit={go} className={className} data-testid="converter-picker">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-fg">{t.menu.converterTitle}</legend>
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <label htmlFor={`${id}-from`} className="mb-1 block text-xs text-fg-muted">
              {t.menu.from}
            </label>
            <select id={`${id}-from`} value={from} onChange={(e) => setFrom(e.target.value as ConvertFrom)} className={select}>
              {CONVERT_FROM.map((format) => (
                <option key={format} value={format}>
                  {FORMAT_NAMES[format]}
                </option>
              ))}
            </select>
          </div>
          <Icon name="arrowRight" className="mb-2 h-4 w-4 shrink-0 text-fg-subtle" />
          <div className="min-w-0 flex-1">
            <label htmlFor={`${id}-to`} className="mb-1 block text-xs text-fg-muted">
              {t.menu.to}
            </label>
            <select id={`${id}-to`} value={target} onChange={(e) => setTo(e.target.value as ConvertTo)} className={select}>
              {targets.map((format) => (
                <option key={format} value={format}>
                  {targetName(format, t.menu.text)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {/* The name says the whole job ("Convert HEIC to JPG") and starts with the visible word. */}
        <button
          type="submit"
          aria-label={t.menu.goLabel(FORMAT_NAMES[from], targetName(target, t.menu.text))}
          className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-accent px-3 text-sm font-semibold text-accent-fg hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {t.menu.go}
          <Icon name="arrowRight" className="h-4 w-4" />
        </button>
      </fieldset>
    </form>
  );
}

function PopularConversions({ onGo }: { onGo?: () => void }) {
  const { t, href } = useI18n();
  return (
    <div>
      <h2 className="mb-2 text-sm font-semibold text-fg">{t.menu.popular}</h2>
      <ul className="flex flex-wrap gap-1.5">
        {POPULAR_CONVERSIONS.map(([from, to]) => (
          <li key={`${from}-${to}`}>
            <Link
              href={href(conversionPath(from, to))}
              onClick={onGo}
              className="inline-block rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium whitespace-nowrap text-fg-muted hover:border-accent/50 hover:text-fg"
            >
              {FORMAT_NAMES[from]} → {targetName(to, t.menu.text)}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Starred and recently opened tools, from this browser only. Nothing shows until something is saved. */
function RecentTools({ tools, onGo }: { tools: Map<string, ToolDefinition>; onGo?: () => void }) {
  const { t } = useI18n();
  const list = myToolList(useMyTools())
    .map(({ slug, starred }) => ({ tool: tools.get(slug), starred }))
    .filter((entry): entry is { tool: ToolDefinition; starred: boolean } => Boolean(entry.tool))
    .slice(0, 4);
  if (!list.length) return null;
  return (
    <div data-testid="menu-recent">
      <h2 className="mb-1.5 text-sm font-semibold text-fg">{t.menu.recent}</h2>
      <ul className="space-y-0.5">
        {list.map(({ tool, starred }) => (
          <li key={tool.slug}>
            <Link href={tool.href} onClick={onGo} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm text-fg hover:bg-surface">
              <Icon name={starred ? "star" : "clock"} className={cn("h-3.5 w-3.5 shrink-0", starred ? "fill-current text-marker-ink" : "text-fg-subtle")} />
              <span className="truncate">{tool.title}</span>
              <span className="sr-only">({starred ? t.myTools.starred : t.myTools.recent})</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The header's "Tools" button (wide screens). It opens a panel with every
 * tool by group, a quick converter, popular conversions and recent tools.
 * The panel follows the button in reading order; Escape, a click outside or
 * opening a page closes it.
 */
export function ToolsMenu() {
  const { t, href } = useI18n();
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { byGroup, all } = useGroupedTools();
  const active = stripLocale(pathname).startsWith("/tools");

  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div
      ref={wrapper}
      onBlur={(event) => {
        // Tabbing out of the menu closes it (a click on blank space has no next element, and is handled above).
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "inline-flex items-center gap-1 rounded-md px-3 py-2 text-sm font-medium transition-colors",
          open || active ? "bg-surface-muted text-fg" : "text-fg-muted hover:bg-surface-muted hover:text-fg",
        )}
      >
        {t.menu.button}
        <Icon name="chevronDown" className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
      <div
        id={panelId}
        hidden={!open}
        data-testid="tools-menu"
        className="absolute inset-x-0 top-full max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-b border-border bg-surface shadow-[0_16px_40px_rgb(16_24_40/0.14)]"
      >
        {/* Built only while open: every page then carries no hidden copy of the tool list and format pickers. */}
        {open ? (
          <div className="mx-auto grid max-w-6xl gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
            <nav aria-label={t.menu.label} className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-3">
              {TOOL_GROUPS.map((group) => (
                <section key={group} aria-labelledby={`${panelId}-${group}`}>
                  <h2 id={`${panelId}-${group}`} className="flex items-center gap-2 px-2 text-sm font-semibold text-fg">
                    <Icon name={toolIconName(GROUP_ICONS[group])} className="h-4 w-4 text-accent" />
                    {t.groups[group].title}
                  </h2>
                  <p className="mt-0.5 px-2 text-xs text-fg-subtle">{t.groups[group].summary}</p>
                  <ul className="mt-2 space-y-0.5">
                    {byGroup[group].map((tool) => (
                      <li key={tool.slug}>
                        <Link
                          href={tool.href}
                          onClick={close}
                          aria-current={stripLocale(pathname) === stripLocale(tool.href) ? "page" : undefined}
                          className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-fg hover:bg-surface-muted aria-[current=page]:bg-accent-soft aria-[current=page]:font-medium"
                        >
                          <ToolIcon icon={tool.icon} category={tool.category} className="h-7 w-7" />
                          <span className="min-w-0">{tool.title}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </nav>
            <div className="space-y-5 rounded-xl bg-surface-muted p-4">
              <ConverterPicker onGo={close} />
              <PopularConversions onGo={close} />
              <RecentTools tools={all} onGo={close} />
              <Link href={href("/tools")} onClick={close} className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
                <Icon name="grid" className="h-4 w-4" />
                {t.menu.allTools(all.size)}
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** The phone menu's tool list: one folding section per group, then the quick converter. */
export function ToolsMenuMobile() {
  const { t } = useI18n();
  const pathname = usePathname() ?? "/";
  const { byGroup } = useGroupedTools();
  return (
    <div className="mt-2 space-y-1 border-t border-border pt-2" data-testid="tools-menu-mobile">
      {TOOL_GROUPS.map((group) => (
        <details key={group} className="group rounded-md">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-fg hover:bg-surface-muted [&::-webkit-details-marker]:hidden">
            <Icon name={toolIconName(GROUP_ICONS[group])} className="h-4 w-4 text-accent" />
            <span className="flex-1">{t.groups[group].title}</span>
            <span className="text-xs text-fg-subtle tabular-nums">{byGroup[group].length}</span>
            <Icon name="chevronDown" className="h-4 w-4 text-fg-subtle transition-transform group-open:rotate-180" />
          </summary>
          <ul className="space-y-0.5 pb-1 pl-4">
            {byGroup[group].map((tool) => (
              <li key={tool.slug}>
                <Link
                  href={tool.href}
                  aria-current={stripLocale(pathname) === stripLocale(tool.href) ? "page" : undefined}
                  className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-fg hover:bg-surface-muted aria-[current=page]:bg-accent-soft"
                >
                  <ToolIcon icon={tool.icon} category={tool.category} className="h-7 w-7" />
                  {tool.title}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ))}
      <ConverterPicker className="mt-3 rounded-lg bg-surface-muted p-3" />
    </div>
  );
}
