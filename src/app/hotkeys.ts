/**
 * Keyboard shortcuts, as data.
 *
 * Two consumers read this: the handlers in shell.ts, and the Settings > Hotkeys list.
 * Keeping one table means the documentation cannot drift from the behaviour, which is
 * the usual failure of a hand-written shortcut list.
 *
 * Platform is decided at runtime, so there is no navigator access at module top level:
 * importing this file from a page's frontmatter runs on the server, where navigator
 * does not exist, and a top-level read would crash the build.
 */

export interface Hotkey {
  keys: string[];
  label: string;
  action: string;
}

/** "Ctrl" everywhere except macOS, where the platform convention is Command. */
export function modifierLabel(): string {
  if (typeof navigator === "undefined") return "Ctrl";
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl";
}

export function hotkeys(): Hotkey[] {
  const mod = modifierLabel();
  return [
    { keys: ["B"], label: `${mod}B`, action: "Show or hide the sidebar" },
    { keys: ["\\"], label: `${mod}\\`, action: "Show or hide the sidebar" },
    { keys: [","], label: `${mod},`, action: "Settings" },
    { keys: ["="], label: `${mod}=`, action: "Larger text" },
    { keys: ["-"], label: `${mod}-`, action: "Smaller text" },
    { keys: ["0"], label: `${mod}0`, action: "Reset text size" },
    { keys: ["Escape"], label: "Esc", action: "Close dialog" },
  ];
}
