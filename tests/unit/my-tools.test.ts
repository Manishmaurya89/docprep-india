import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_RECENT, MY_TOOLS_KEY, clearMyTools, getMyTools, myToolList, parseMyTools, recordVisit, toggleStar } from "@/lib/tools/my-tools";
import { TOOLS } from "@/lib/tools/registry";

/** A minimal in-memory Web Storage. */
class MemoryStorage {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, String(value));
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  clear() {
    this.data.clear();
  }
}

let storage: MemoryStorage;
const stored = () => JSON.parse(storage.getItem(MY_TOOLS_KEY) ?? "null");
const SLUGS = new Set(TOOLS.map((tool) => tool.slug));

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal("localStorage", storage);
});
afterEach(() => vi.unstubAllGlobals());

describe("your tools (kept in this browser)", () => {
  it("lists recently opened tools newest first, once each, at most a few", () => {
    for (const slug of ["merge-pdf", "compress-image", "merge-pdf", "resize-image", "split-pdf", "convert-image"] as const) recordVisit(slug);
    expect(getMyTools().recent).toEqual(["convert-image", "split-pdf", "resize-image", "merge-pdf"]);
    expect(getMyTools().recent).toHaveLength(MAX_RECENT);
  });

  it("stars and unstars, and lists starred tools first", () => {
    recordVisit("compress-pdf");
    recordVisit("merge-pdf");
    toggleStar("compress-pdf");
    toggleStar("photo-signature");
    expect(myToolList(getMyTools())).toEqual([
      { slug: "compress-pdf", starred: true },
      { slug: "photo-signature", starred: true },
      { slug: "merge-pdf", starred: false },
    ]);
    toggleStar("compress-pdf");
    expect(getMyTools().starred).toEqual(["photo-signature"]);
  });

  it("stores tool names and nothing else, under one key", () => {
    recordVisit("pdf-to-image");
    toggleStar("merge-pdf");
    expect([...storage.data.keys()]).toEqual([MY_TOOLS_KEY]);
    const value = stored();
    expect(Object.keys(value).sort()).toEqual(["recent", "starred"]);
    for (const slug of [...value.recent, ...value.starred]) expect(SLUGS.has(slug)).toBe(true);
  });

  it("ignores anything in storage that is not a known tool", () => {
    storage.setItem(MY_TOOLS_KEY, JSON.stringify({ starred: ["merge-pdf", "aadhaar.pdf", 42, "merge-pdf"], recent: "x", extra: "y" }));
    expect(getMyTools()).toEqual({ starred: ["merge-pdf"], recent: [] });
    expect(parseMyTools("not json")).toEqual({ starred: [], recent: [] });
    expect(parseMyTools(null)).toEqual({ starred: [], recent: [] });
    // Writing again keeps only the clean values.
    recordVisit("split-pdf");
    expect(stored()).toEqual({ starred: ["merge-pdf"], recent: ["split-pdf"] });
  });

  it("removes the key when cleared or empty", () => {
    toggleStar("merge-pdf");
    clearMyTools();
    expect(storage.length).toBe(0);
    toggleStar("merge-pdf");
    toggleStar("merge-pdf");
    expect(storage.length).toBe(0);
  });

  it("gives the same snapshot until something changes", () => {
    recordVisit("merge-pdf");
    const first = getMyTools();
    expect(getMyTools()).toBe(first);
    recordVisit("split-pdf");
    expect(getMyTools()).not.toBe(first);
  });

  it("stays empty, without errors, when the browser refuses storage", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    });
    expect(() => toggleStar("merge-pdf")).not.toThrow();
    expect(getMyTools()).toEqual({ starred: [], recent: [] });
  });
});
