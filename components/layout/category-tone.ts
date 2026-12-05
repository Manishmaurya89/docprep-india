import type { ToolCategory } from "@/lib/tools/registry";

/** One soft colour per tool category (tokens in app/globals.css), used on tiles, icons and tool page headers. */
export const CATEGORY_TONE: Record<ToolCategory, { soft: string; ink: string; line: string }> = {
  image: { soft: "bg-cat-image", ink: "text-cat-image-ink", line: "border-cat-image-line" },
  pdf: { soft: "bg-cat-pdf", ink: "text-cat-pdf-ink", line: "border-cat-pdf-line" },
};
