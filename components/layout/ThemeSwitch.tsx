"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";
import { Icon, type IconName } from "@/components/ui/icons";
import { useI18n } from "@/lib/i18n/client";
import { THEME_CHOICES, type ThemeChoice, clearTheme, getTheme, hasSavedTheme, serverTheme, setTheme, subscribeTheme } from "@/lib/theme";

const ICONS: Record<ThemeChoice, IconName> = { system: "monitor", light: "sun", dark: "moon" };

export function useTheme(): ThemeChoice {
  return useSyncExternalStore(subscribeTheme, getTheme, serverTheme);
}

/**
 * System, light or dark, as three radio buttons (arrow keys move between
 * them). `compact` shows icons only, for the header; the names stay for
 * screen readers and as tooltips.
 */
export function ThemeSwitch({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { t } = useI18n();
  const choice = useTheme();
  const name = useId();
  return (
    <fieldset className={cn("min-w-0", className)} data-testid={compact ? "theme-switch-compact" : "theme-switch"}>
      <legend className={compact ? "sr-only" : "mb-1.5 text-sm font-medium text-fg"}>{t.theme.legend}</legend>
      <div className={cn("inline-flex items-center gap-0.5 rounded-full border border-border bg-surface p-0.5")}>
        {THEME_CHOICES.map((option) => (
          <label
            key={option}
            title={compact ? t.theme[option] : undefined}
            className={cn(
              "relative inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full text-fg-muted transition-colors hover:text-fg",
              "has-checked:bg-surface-muted has-checked:text-fg has-checked:shadow-card has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-focus",
              compact ? "h-7 w-7" : "h-8 px-3 text-sm font-medium",
            )}
          >
            <input type="radio" name={name} value={option} checked={choice === option} onChange={() => setTheme(option)} className="sr-only" />
            <Icon name={ICONS[option]} className="h-4 w-4" />
            <span className={compact ? "sr-only" : undefined}>{t.theme[option]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** On the privacy page: forgets the saved light or dark choice. */
export function ClearTheme() {
  const { t } = useI18n();
  const saved = useSyncExternalStore(subscribeTheme, hasSavedTheme, () => false);
  const [cleared, setCleared] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={!saved}
        onClick={() => {
          clearTheme();
          setCleared(true);
        }}
        className="inline-flex h-8 items-center rounded-md border border-border-strong bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-55"
      >
        {t.theme.clear}
      </button>
      <span role="status" className="text-sm text-fg-subtle">
        {saved ? "" : cleared ? t.theme.cleared : t.theme.nothingSaved}
      </span>
    </div>
  );
}
