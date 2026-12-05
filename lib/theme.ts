/**
 * Light or dark colours. "system" follows the device setting (the default,
 * handled by CSS alone); "light" and "dark" are a choice the person made here,
 * kept in this browser's local storage so the next page opens the same way.
 *
 * The key holds one word, "light" or "dark", and nothing else. It is listed on
 * the privacy page (lib/privacy/disclosures.ts), which can clear it, and it is
 * never sent anywhere.
 */
export const THEME_KEY = "docprep.theme";

export type ThemeChoice = "system" | "light" | "dark";
export const THEME_CHOICES: readonly ThemeChoice[] = ["system", "light", "dark"];

/**
 * Runs in <head> before the page is drawn, so a saved choice never flashes the
 * other theme first. Anything but "light" or "dark" is ignored.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

export function parseTheme(raw: string | null | undefined): ThemeChoice {
  return raw === "light" || raw === "dark" ? raw : "system";
}

/** Browsers can refuse storage (settings, private modes): the choice then lasts for this page only. */
function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function read(): string | null {
  try {
    return storage()?.getItem(THEME_KEY) ?? null;
  } catch {
    return null;
  }
}

/** What the page shows now: the attribute the head script or a choice set. */
function shown(): ThemeChoice {
  if (typeof document === "undefined") return "system";
  return parseTheme(document.documentElement.getAttribute("data-theme"));
}

function apply(choice: ThemeChoice): void {
  if (typeof document === "undefined") return;
  if (choice === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", choice);
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function getTheme(): ThemeChoice {
  return shown();
}

/** What the server renders: the device setting. */
export function serverTheme(): ThemeChoice {
  return "system";
}

/** Whether a choice is saved in this browser (the privacy page's clear button uses this). */
export function hasSavedTheme(): boolean {
  return parseTheme(read()) !== "system";
}

export function setTheme(choice: ThemeChoice): void {
  const store = storage();
  try {
    if (choice === "system") store?.removeItem(THEME_KEY);
    else store?.setItem(THEME_KEY, choice);
  } catch {
    // Storage full or refused: the choice still applies to this page.
  }
  apply(choice);
  notify();
}

export function clearTheme(): void {
  setTheme("system");
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  // A choice made in another tab applies here too.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== THEME_KEY) return;
    apply(parseTheme(read()));
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
