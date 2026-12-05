import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { THEME_KEY, THEME_SCRIPT, clearTheme, getTheme, hasSavedTheme, parseTheme, setTheme } from "@/lib/theme";

const css = readFileSync(join(__dirname, "..", "..", "app", "globals.css"), "utf8");

/** The custom properties set in a CSS block, in order. */
function tokens(block: string): string[] {
  return [...block.matchAll(/^\s*(--[\w-]+:[^;]+;|color-scheme:[^;]+;)/gm)].map((match) => match[1]!.replace(/\s+/g, " "));
}

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("}", start));
}

/** A browser-like page: an <html> element and local storage. */
function fakeBrowser(saved: Record<string, string> = {}) {
  const store = new Map(Object.entries(saved));
  const attributes = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, String(value)),
    removeItem: (key: string) => store.delete(key),
  });
  vi.stubGlobal("document", {
    documentElement: {
      getAttribute: (name: string) => attributes.get(name) ?? null,
      setAttribute: (name: string, value: string) => attributes.set(name, value),
      removeAttribute: (name: string) => attributes.delete(name),
    },
  });
  return { store, attributes };
}

afterEach(() => vi.unstubAllGlobals());

describe("dark theme colours", () => {
  it("are the same whether the device asks for them or they were chosen, and cover every light colour", () => {
    const light = tokens(block(":root")).map((token) => token.split(":")[0]);
    const system = tokens(block(':root:not([data-theme="light"])'));
    const chosen = tokens(block(':root[data-theme="dark"]'));
    expect(system).toEqual(chosen);
    expect(chosen.map((token) => token.split(":")[0])).toEqual(light);
    expect(chosen).toContain("color-scheme: dark;");
  });
});

describe("theme choice", () => {
  it("accepts only light or dark; anything else follows the device", () => {
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
    for (const other of [null, undefined, "", "system", "DARK", "<script>"]) expect(parseTheme(other)).toBe("system");
  });

  it("the head script applies a saved choice and ignores anything else", () => {
    for (const [saved, expected] of [["dark", "dark"], ["light", "light"], ["purple", undefined]] as const) {
      const { attributes } = fakeBrowser({ [THEME_KEY]: saved });
      new Function(THEME_SCRIPT)();
      expect(attributes.get("data-theme")).toBe(expected);
    }
    // Storage refused: the page still loads.
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
    });
    expect(() => new Function(THEME_SCRIPT)()).not.toThrow();
  });

  it("keeps one word under one key, and forgets it", () => {
    const { store, attributes } = fakeBrowser();
    expect(getTheme()).toBe("system");
    setTheme("dark");
    expect([...store]).toEqual([[THEME_KEY, "dark"]]);
    expect(attributes.get("data-theme")).toBe("dark");
    expect(getTheme()).toBe("dark");
    expect(hasSavedTheme()).toBe(true);
    setTheme("light");
    expect(store.get(THEME_KEY)).toBe("light");
    clearTheme();
    expect(store.size).toBe(0);
    expect(attributes.has("data-theme")).toBe(false);
    expect(getTheme()).toBe("system");
    expect(hasSavedTheme()).toBe(false);
  });
});
