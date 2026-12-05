"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icons";
import { useI18n } from "@/lib/i18n/client";
import { localizedTools } from "@/lib/tools/localize";
import { clearMyTools, myToolList, recordVisit, toggleStar } from "@/lib/tools/my-tools";
import type { ToolSlug } from "@/lib/tools/registry";
import { useMyTools } from "@/lib/tools/use-my-tools";
import { ToolIcon } from "./ToolIcon";

/**
 * "Your tools": starred and recently opened tools, kept only in this browser
 * (lib/tools/my-tools.ts). Nothing here is in the server HTML: it appears
 * after the page loads, and only when something is saved.
 */
export function MyToolsRow() {
  const { t, locale } = useI18n();
  const mine = useMyTools();
  const tools = useMemo(() => new Map(localizedTools(t, locale).map((tool) => [tool.slug, tool])), [t, locale]);
  const list = myToolList(mine);
  if (!list.length) return null;
  return (
    <section aria-labelledby="my-tools-heading" data-testid="my-tools" className="mx-auto max-w-3xl">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id="my-tools-heading" className="text-sm font-semibold text-fg">
          {t.myTools.title}
        </h2>
        <button type="button" onClick={clearMyTools} aria-label={t.myTools.clearLabel} className="rounded px-1.5 py-0.5 text-xs text-fg-subtle hover:bg-surface-muted hover:text-fg">
          {t.myTools.clear}
        </button>
      </div>
      <ul className="flex flex-wrap gap-2">
        {list.map(({ slug, starred }) => {
          const tool = tools.get(slug);
          if (!tool) return null;
          return (
            <li key={slug}>
              <Link
                href={tool.href}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-surface py-1 pr-3.5 pl-1 text-sm font-medium text-fg shadow-card hover:border-accent/50 hover:text-accent"
              >
                <ToolIcon icon={tool.icon} category={tool.category} className="h-7 w-7 rounded-full" />
                {tool.title}
                <Icon name={starred ? "star" : "clock"} className={cn("h-3.5 w-3.5", starred ? "fill-current text-marker-ink" : "text-fg-subtle")} />
                <span className="sr-only">({starred ? t.myTools.starred : t.myTools.recent})</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** On a tool page: remembers the visit, and lets people star the tool. */
export function StarTool({ slug }: { slug: ToolSlug }) {
  const { t } = useI18n();
  const starred = useMyTools().starred.includes(slug);

  useEffect(() => {
    recordVisit(slug);
  }, [slug]);

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {starred ? <span className="text-xs text-fg-subtle">{t.myTools.savedHere}</span> : null}
      <button
        type="button"
        aria-pressed={starred}
        onClick={() => toggleStar(slug)}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
          starred ? "border-marker-line bg-marker-soft text-fg" : "border-border-strong bg-surface text-fg-muted hover:bg-surface-muted hover:text-fg",
        )}
      >
        <Icon name="star" className={cn("h-4 w-4", starred && "fill-current text-marker-ink")} />
        {t.myTools.star}
      </button>
    </div>
  );
}

/** On the privacy page: clears what "Your tools" saved. */
export function ClearMyTools() {
  const { t } = useI18n();
  const saved = myToolList(useMyTools()).length > 0;
  const [cleared, setCleared] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={!saved}
        onClick={() => {
          clearMyTools();
          setCleared(true);
        }}
        className="inline-flex h-8 items-center rounded-md border border-border-strong bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-55"
      >
        {t.myTools.clearAll}
      </button>
      <span role="status" className="text-sm text-fg-subtle">
        {saved ? "" : cleared ? t.myTools.cleared : t.myTools.nothingSaved}
      </span>
    </div>
  );
}
