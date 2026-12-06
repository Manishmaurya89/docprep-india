import { enPages } from "@/lib/i18n/en";
import { THEME_KEY } from "@/lib/theme";
import { MY_TOOLS_KEY } from "@/lib/tools/my-tools";
import { TOOLS, type ProcessingLocation, type ToolDefinition } from "@/lib/tools/registry";

/**
 * What the site stores or transmits. The privacy page renders these lists
 * directly, so they must be updated whenever behaviour changes.
 */
export const PROCESSING_LABELS: Record<ProcessingLocation, { badge: string; description: string }> = enPages.privacy.processing;

export interface StoredItem {
  /** The storage key. */
  key: string;
  location: "localStorage";
  /** What it holds, in plain words (the privacy page uses the dictionaries' wording). */
  contents: string;
  includesFileData: false;
}

/**
 * Everything persisted in the browser. Files are never persisted: only the
 * names of starred and recently opened tools, for "Your tools", and the
 * colour theme when someone picks light or dark.
 */
export const BROWSER_STORAGE: readonly StoredItem[] = [
  { key: MY_TOOLS_KEY, location: "localStorage", contents: "Slugs of starred and recently opened tools (lib/tools/my-tools.ts)", includesFileData: false },
  { key: THEME_KEY, location: "localStorage", contents: "The word light or dark, when chosen instead of following the device (lib/theme.ts)", includesFileData: false },
];

export interface NetworkUse {
  /** Key of the description in the dictionaries (`privacy.networkUse`). */
  id: string;
  what: string;
  when: string;
  includesFileData: boolean;
}

export const NETWORK_USE: readonly NetworkUse[] = [
  { id: "pages", ...enPages.privacy.networkUse.pages!, includesFileData: false },
  { id: "pdfjs", ...enPages.privacy.networkUse.pdfjs!, includesFileData: false },
  { id: "mediapipe", ...enPages.privacy.networkUse.mediapipe!, includesFileData: false },
  { id: "libheif", ...enPages.privacy.networkUse.libheif!, includesFileData: false },
  { id: "tesseract", ...enPages.privacy.networkUse.tesseract!, includesFileData: false },
];

export function toolsByProcessing(location: ProcessingLocation): ToolDefinition[] {
  return TOOLS.filter((tool) => tool.processing === location);
}

export function allToolsLocal(): boolean {
  return TOOLS.every((tool) => tool.processing === "local");
}
