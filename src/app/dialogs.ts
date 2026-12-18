/**
 * Small keyboard actions for the app window: closing the top dialog and changing the text size.
 *
 * The dialogs themselves (create a computer, add credit, delete) are native <dialog> elements built where they are
 * used, so Escape, focus trapping and the backdrop come from the platform rather than from a hand-rolled overlay.
 */

/** Close the topmost open dialog. With none open, Escape does nothing: it never blanks the window. */
export function closeTopLayer(): void {
  const open = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")].pop();
  open?.close();
}

export const ZOOM_MIN = 0.8;
export const ZOOM_MAX = 1.4;
const ZOOM_KEY = "cubs-zoom";

/** The text size now, 1 being the default. */
export function currentZoom(): number {
  return Number(document.documentElement.style.getPropertyValue("--app-zoom")) || 1;
}

/* Kept in a CSS variable for what CSS sizes (pane titles), remembered in this browser, and announced, because the
   terminals draw their own text at a size in pixels and must be told. */
function setZoom(next: number): void {
  const value = Number(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next)).toFixed(2));
  document.documentElement.style.setProperty("--app-zoom", String(value));
  try {
    if (value === 1) localStorage.removeItem(ZOOM_KEY);
    else localStorage.setItem(ZOOM_KEY, String(value));
  } catch {
    /* storage off: the size lasts until the page reloads */
  }
  document.dispatchEvent(new CustomEvent("cubs:zoom", { detail: { zoom: value } }));
}

/** Zoom the window's text one step, or back to the default with 0. */
export function zoom(direction: 1 | -1 | 0): void {
  setZoom(direction === 0 ? 1 : currentZoom() + direction * 0.1);
}

/** The size this browser chose last time. Called before the terminals are made, so they start at it. */
export function restoreZoom(): void {
  let saved = NaN;
  try {
    saved = Number(localStorage.getItem(ZOOM_KEY));
  } catch {
    return;
  }
  if (Number.isFinite(saved) && saved >= ZOOM_MIN && saved <= ZOOM_MAX && saved !== 1) setZoom(saved);
}
