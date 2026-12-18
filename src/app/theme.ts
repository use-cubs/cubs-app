/**
 * Settings > Appearance: the Light / Dark / System switch, and keeping the page in step with it (theme-core.ts has the
 * rule). Terminals keep their dark colours in both themes: their programs pick colours for a dark background.
 */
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

export function wireTheme(): void {
  paint(storedChoice());
  document.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement | null;
    if (input?.name === "theme-choice") choose(parseChoice(input.value));
  });
  /* "System" follows the device when it switches, say at sunset. */
  deviceQuery.addEventListener("change", () => paint(storedChoice()));
  /* Another tab of the app changed it. */
  window.addEventListener("storage", (event) => {
    if (event.key === THEME_KEY) paint(storedChoice());
  });
}
