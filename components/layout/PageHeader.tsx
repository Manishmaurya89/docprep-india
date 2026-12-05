import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import type { Locale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n";
import type { ToolCategory } from "@/lib/tools/registry";
import { CATEGORY_TONE } from "./category-tone";

export interface Crumb {
  href: string;
  label: string;
}

export function PageHeader({
  title,
  description,
  crumbs,
  aside,
  actions,
  tone,
  locale = "en",
}: {
  locale?: Locale;
  title: ReactNode;
  description?: ReactNode;
  crumbs?: Crumb[];
  aside?: ReactNode;
  /** Shown at the end of the breadcrumb row (a tool page's star button). */
  actions?: ReactNode;
  /** A tool category: the header takes its colour. */
  tone?: ToolCategory;
}) {
  return (
    <div className={cn("border-b", tone ? `${CATEGORY_TONE[tone].soft} ${CATEGORY_TONE[tone].line}` : "border-border bg-surface")}>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 empty:hidden">
          {crumbs?.length ? (
            <nav aria-label={getMessages(locale).common.breadcrumb}>
              <ol className="flex flex-wrap items-center gap-1.5 text-sm text-fg-subtle">
                {crumbs.map((crumb, index) => (
                  <li key={crumb.href} className="flex items-center gap-1.5">
                    {index > 0 ? <span aria-hidden="true">/</span> : null}
                    <Link href={crumb.href} className="hover:text-fg hover:underline">
                      {crumb.label}
                    </Link>
                  </li>
                ))}
              </ol>
            </nav>
          ) : null}
          {actions}
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <h1 className="text-2xl font-semibold text-fg sm:text-[1.75rem]">{title}</h1>
            {description ? <p className="mt-2 text-fg-muted">{description}</p> : null}
          </div>
          {aside}
        </div>
      </div>
    </div>
  );
}
