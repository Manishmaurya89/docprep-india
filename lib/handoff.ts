/**
 * Passes files from one page to a tool, in memory, during in-app navigation:
 * for example a photo with a new background to the photo & signature maker,
 * or files dropped on the home page to the tool picked for them. Nothing is
 * stored: a reload or closing the tab drops them, and they expire after a few
 * minutes if the tool never picks them up.
 */
const EXPIRES_MS = 10 * 60 * 1000;

interface Pending {
  files: File[];
  to: string;
  at: number;
}

/*
 * Kept on the page's global object rather than in a module variable: each
 * route's code is bundled separately, and a module can be instantiated once
 * per bundle, so two tools could otherwise see two different variables.
 */
const SLOT = "__docprepHandoff";
const store = globalThis as typeof globalThis & { [SLOT]?: Pending | null };

/** Leaves `files` for the tool `to` (a tool slug) to pick up after navigation. */
export function handOff(files: File | File[], to: string): void {
  store[SLOT] = { files: Array.isArray(files) ? [...files] : [files], to, at: Date.now() };
}

function current(to: string): File[] {
  const pending = store[SLOT];
  if (!pending || pending.to !== to) return [];
  if (Date.now() - pending.at > EXPIRES_MS) {
    store[SLOT] = null;
    return [];
  }
  return pending.files;
}

/** The first waiting file, without taking it. */
export function peekHandOff(to: string): File | null {
  return current(to)[0] ?? null;
}

/** Takes every waiting file (they are then gone). */
export function takeHandOffFiles(to: string): File[] {
  const files = current(to);
  if (files.length) store[SLOT] = null;
  return files;
}

/** Takes the first waiting file (all of them are then gone). */
export function takeHandOff(to: string): File | null {
  return takeHandOffFiles(to)[0] ?? null;
}
