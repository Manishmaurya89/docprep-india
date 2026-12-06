import { cn } from "@/components/ui/cn";
import { Icon, type IconName } from "@/components/ui/icons";
import type { ToolCategory, ToolIcon as ToolIconName } from "@/lib/tools/registry";
import { CATEGORY_TONE } from "./category-tone";

const MAP: Record<ToolIconName, IconName> = {
  resize: "resize",
  compress: "compress",
  crop: "crop",
  convert: "convert",
  "id-photo": "idPhoto",
  merge: "merge",
  split: "split",
  extract: "extract",
  organize: "organize",
  "images-pdf": "imagesPdf",
  "pdf-image": "pdfImage",
  "photo-bg": "photoBg",
  "pdf-compress": "pdfCompress",
  "id-card": "idCard",
  sign: "signature",
  watermark: "watermark",
  ocr: "ocr",
  scan: "scanPage",
  "fill-pdf": "fillPdf",
  mask: "mask",
  "photo-plus-sign": "photoPlusSign",
  "photo-sheet": "photoSheet",
  "black-white": "blackWhite",
  "resize-pdf": "resizePdf",
  "split-size": "splitSize",
  dpi: "dpi",
  "pdf-text": "pdfText",
  "protect-pdf": "lock",
  "unlock-pdf": "unlock",
  "batch-compress": "batchCompress",
  "remove-details": "removeDetails",
  "page-numbers": "pageNumbers",
  "clean-sign": "cleanSign",
};

/** The small icon drawn for a tool (or a tool group). */
export function toolIconName(icon: ToolIconName): IconName {
  return MAP[icon];
}

/** The tool's icon on its category's colour. */
export function ToolIcon({ icon, category, className }: { icon: ToolIconName; category?: ToolCategory; className?: string }) {
  const tone = category ? CATEGORY_TONE[category] : null;
  return (
    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-md", tone ? `${tone.soft} ${tone.ink}` : "bg-accent-soft text-accent", className)}>
      <Icon name={MAP[icon]} className="h-5 w-5" />
    </span>
  );
}
