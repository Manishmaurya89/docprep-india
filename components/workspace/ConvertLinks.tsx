import Link from "next/link";
import { cn } from "@/components/ui/cn";
import { getMessages } from "@/lib/i18n";
import { type Locale, localizePath } from "@/lib/i18n/config";
import { CONVERT_LANDING_PAGES, FORMAT_NAMES } from "@/lib/tools/conversions";

/** Links to the "HEIC to JPG"-style pages, each Convert image with its target chosen. */
export function ConvertLinks({ current, locale = "en" }: { current?: string; locale?: Locale }) {
  const t = getMessages(locale).conversions;
  return (
    <nav aria-label={t.nav} className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-fg-subtle">{t.common}</span>
      {CONVERT_LANDING_PAGES.map((page) => (
        <Link
          key={page.slug}
          href={localizePath(page.path, locale)}
          aria-current={page.slug === current ? "page" : undefined}
          className={cn(
            "rounded-full border px-3 py-1 whitespace-nowrap",
            page.slug === current ? "border-accent bg-accent-soft font-medium text-accent" : "border-border bg-surface text-fg-muted hover:border-accent/50 hover:text-fg",
          )}
        >
          {FORMAT_NAMES[page.from]} → {FORMAT_NAMES[page.to]}
        </Link>
      ))}
    </nav>
  );
}
