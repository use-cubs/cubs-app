/**
 * Which colours the app draws in: a choice the person makes in Settings > Appearance, kept in this browser.
 *
 * Dark is the default because it is what every page looked like before the choice existed; nobody's window changes
 * colour on its own. "system" follows the device's light or dark setting and changes with it.
 *
 * The same rule runs twice: inline in the page before it paints (so a light choice never flashes dark), and in
 * theme.ts once the scripts load. The inline copy is a string built from this file, so the two cannot drift.
 */

export type ThemeChoice = "light" | "dark" | "system";
export type Theme = "light" | "dark";

export const THEME_KEY = "cubs-theme";
export const THEME_CHOICES: readonly ThemeChoice[] = ["light", "dark", "system"];

/** A stored value read back; anything unknown or missing is the default. */
export function parseChoice(stored: string | null | undefined): ThemeChoice {
  return stored === "light" || stored === "system" ? stored : "dark";
}

/** The colours to draw for a choice, given whether the device asks for light. */
export function resolveTheme(choice: ThemeChoice, deviceLight: boolean): Theme {
  if (choice === "system") return deviceLight ? "light" : "dark";
  return choice;
}

/** The pre-paint script: sets `data-theme` on <html> from storage, and never throws (storage can be off). */
export const PREPAINT_SCRIPT = `(function(){try{var c=localStorage.getItem(${JSON.stringify(THEME_KEY)});var l=c==="light"||(c==="system"&&matchMedia("(prefers-color-scheme: light)").matches);document.documentElement.dataset.theme=l?"light":"dark";}catch(e){document.documentElement.dataset.theme="dark";}})();`;
