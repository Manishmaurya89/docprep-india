import { TOOLS, type ToolSlug } from "./registry";

/**
 * "Your tools": the tools someone starred and the ones they opened last.
 *
 * This is the only thing the site keeps in the browser (see the privacy page
 * and lib/privacy/disclosures.ts). It holds tool names such as "merge-pdf",
 * checked against the tool list on every read and write: never files, file
 * names or anything typed. It is never sent anywhere.
 */
export const MY_TOOLS_KEY = "docprep.my-tools";
export const MAX_RECENT = 4;

export interface MyTools {
  starred: readonly ToolSlug[];
  recent: readonly ToolSlug[];
}

const EMPTY: MyTools = { starred: [], recent: [] };
const KNOWN = new Set<string>(TOOLS.map((tool) => tool.slug));

/** Known tool slugs only, once each, in order. */
function slugs(value: unknown, limit: number): ToolSlug[] {
  if (!Array.isArray(value)) return [];
  const out: ToolSlug[] = [];
  for (const item of value) {
    if (typeof item === "string" && KNOWN.has(item) && !out.includes(item as ToolSlug)) out.push(item as ToolSlug);
    if (out.length === limit) break;
  }
  return out;
}

export function parseMyTools(raw: string | null): MyTools {
  if (!raw) return EMPTY;
  try {
    const data = JSON.parse(raw) as { starred?: unknown; recent?: unknown };
    return { starred: slugs(data?.starred, TOOLS.length), recent: slugs(data?.recent, MAX_RECENT) };
  } catch {
    return EMPTY;
  }
}

/** Browsers can refuse storage (blocked by settings, full, private modes): the feature then just stays empty. */
function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function readRaw(): string | null {
  try {
    return storage()?.getItem(MY_TOOLS_KEY) ?? null;
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function write(next: MyTools): void {
  const store = storage();
  if (!store) return;
  const clean = { starred: slugs(next.starred, TOOLS.length), recent: slugs(next.recent, MAX_RECENT) };
  try {
    if (clean.starred.length || clean.recent.length) store.setItem(MY_TOOLS_KEY, JSON.stringify(clean));
    else store.removeItem(MY_TOOLS_KEY);
  } catch {
    // Storage full or refused: nothing to do.
  }
  notify();
}

let cachedRaw: string | null = null;
let cached: MyTools = EMPTY;

export function getMyTools(): MyTools {
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseMyTools(raw);
  }
  return cached;
}

export function subscribeMyTools(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab changed it.
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === MY_TOOLS_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** What the server renders: nothing saved. */
export function emptyMyTools(): MyTools {
  return EMPTY;
}

export function recordVisit(slug: ToolSlug): void {
  const { starred, recent } = getMyTools();
  if (recent[0] === slug) return;
  write({ starred, recent: [slug, ...recent.filter((item) => item !== slug)] });
}

export function toggleStar(slug: ToolSlug): void {
  const { starred, recent } = getMyTools();
  write({ starred: starred.includes(slug) ? starred.filter((item) => item !== slug) : [...starred, slug], recent });
}

export function clearMyTools(): void {
  write(EMPTY);
}

/** Starred tools first, then recently opened ones that are not starred. */
export function myToolList({ starred, recent }: MyTools): { slug: ToolSlug; starred: boolean }[] {
  return [...starred.map((slug) => ({ slug, starred: true })), ...recent.filter((slug) => !starred.includes(slug)).map((slug) => ({ slug, starred: false }))];
}
