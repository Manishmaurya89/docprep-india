"use client";

import { type ReactNode, useState } from "react";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icons";
import { GROUP_ICONS, TOOL_GROUPS, type ToolGroup } from "@/lib/tools/registry";
import { toolIconName } from "./ToolIcon";

type Filter = "all" | ToolGroup;

export interface ToolGridItem {
  id: string;
  group: ToolGroup;
  /** The tile itself, rendered on the server. */
  tile: ReactNode;
}

/**
 * The home page's tool tiles with a filter by group (Compress, Convert…).
 * Every tile is in the server HTML; the filter only hides some, so it works
 * before scripts load and search engines see every tool. On phones the
 * chips scroll sideways in one row.
 */
export function ToolGrid({ items, labels }: { items: ToolGridItem[]; labels: { filter: string; all: string; groups: Record<ToolGroup, string> } }) {
  const [filter, setFilter] = useState<Filter>("all");
  const count = (group: ToolGroup) => items.filter((item) => item.group === group).length;
  return (
    <div className="space-y-4">
      <div
        role="group"
        aria-label={labels.filter}
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:justify-center sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {(["all", ...TOOL_GROUPS] as const).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
              filter === id ? "border-accent bg-accent text-accent-fg" : "border-border bg-surface text-fg-muted hover:border-accent/50 hover:text-fg",
            )}
          >
            {id === "all" ? <Icon name="grid" className="h-4 w-4" /> : <Icon name={toolIconName(GROUP_ICONS[id])} className="h-4 w-4" />}
            {id === "all" ? labels.all : labels.groups[id]}
            {id === "all" ? null : (
              <span aria-hidden="true" className={cn("text-xs tabular-nums", filter === id ? "text-accent-fg/80" : "text-fg-subtle")}>
                {count(id)}
              </span>
            )}
          </button>
        ))}
      </div>
      <ul data-testid="tool-grid" className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {items.map((item) => (
          <li key={item.id} hidden={filter !== "all" && item.group !== filter}>
            {item.tile}
          </li>
        ))}
      </ul>
    </div>
  );
}
