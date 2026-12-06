/** Words and non-space characters in `text`. */
export function countText(text: string): { words: number; characters: number } {
  return { words: text.split(/\s+/u).filter(Boolean).length, characters: text.replace(/\s+/gu, "").length };
}

/** Below this mean confidence, the text is shown with a warning to check it. */
export const LOW_CONFIDENCE = 60;

/** Rough size of the first download, by language: worker + core (about 4 MB) and the language data. */
export const READER_DOWNLOAD = { eng: "7 MB", hin: "5.5 MB", "eng+hin": "8.5 MB" } as const;
