/**
 * Settings > Appearance: the Light / Dark / System switch, and keeping the page in step with it (theme-core.ts has the
 * rule); and Colors, a set for the app and its terminals (palettes.ts). Terminals keep dark colours in both themes: their
 * programs pick colours for a dark background.
 */
import { DEFAULT_PALETTE, PALETTE_KEY, parsePalette } from "./palettes";
import { parseChoice, resolveTheme, THEME_KEY, type ThemeChoice } from "./theme-core";

const deviceQuery = window.matchMedia("(prefers-color-scheme: light)");

function storedChoice(): ThemeChoice {
  try {
    return parseChoice(localStorage.getItem(THEME_KEY));
  } catch {
    return "dark";
  }
}

function paint(choice: ThemeChoice): void {
  document.documentElement.dataset.theme = resolveTheme(choice, deviceQuery.matches);
  for (const input of document.querySelectorAll<HTMLInputElement>("input[name='theme-choice']")) input.checked = input.value === choice;
}

function choose(choice: ThemeChoice): void {
  try {
    /* The default leaves nothing stored, as the text size does. */
    if (choice === "dark") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    /* storage off: the choice lasts until the page reloads */
  }
  paint(choice);
}

function storedPalette(): string {
  try {
    return parsePalette(localStorage.getItem(PALETTE_KEY));
  } catch {
    return DEFAULT_PALETTE.id;
  }
}

function paintPalette(id: string): void {
  const html = document.documentElement;
  if (id === DEFAULT_PALETTE.id) delete html.dataset.palette;
  else html.dataset.palette = id;
  for (const input of document.querySelectorAll<HTMLInputElement>("input[name='color-set']")) input.checked = input.value === id;
  /* Open terminals draw on a canvas of their own, so they are told (terminal.ts). */
  document.dispatchEvent(new Event("cubs:colors"));
}

function choosePalette(id: string): void {
  try {
    if (id === DEFAULT_PALETTE.id) localStorage.removeItem(PALETTE_KEY);
    else localStorage.setItem(PALETTE_KEY, id);
  } catch {
    /* storage off: the choice lasts until the page reloads */
  }
  paintPalette(id);
}

export function wireTheme(): void {
  paint(storedChoice());
  paintPalette(storedPalette());
  document.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement | null;
    if (input?.name === "theme-choice") choose(parseChoice(input.value));
    if (input?.name === "color-set") choosePalette(parsePalette(input.value));
  });
  /* "System" follows the device when it switches, say at sunset. */
  deviceQuery.addEventListener("change", () => paint(storedChoice()));
  /* Another tab of the app changed it. */
  window.addEventListener("storage", (event) => {
    if (event.key === THEME_KEY) paint(storedChoice());
    if (event.key === PALETTE_KEY) paintPalette(storedPalette());
  });
}
