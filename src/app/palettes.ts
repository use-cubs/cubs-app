/**
 * Colour sets for the app and its terminals (Settings > Appearance > Colors), kept in this browser.
 *
 * Each set gives new values to the names the dark theme already uses, so every rule that reads a name follows. In the light
 * theme only the terminals take them. "cubs" is the set every page starts with and has no entry here.
 *
 * Every text and code colour reads at 4.5:1 or better on every surface it is drawn on; test:workspace measures each set.
 */
import type { ITheme } from "@xterm/xterm";

export interface Palette {
  id: string;
  name: string;
  /** Values for the site's own names: `--color-<key>`. */
  root: Record<string, string>;
  /** Values for the app window's names: `--a-<key>`. */
  app: Record<string, string>;
  term: { bg: string; fg: string; cursor: string };
  /** The sixteen terminal colours: black, red, green, yellow, blue, magenta, cyan, white, then the bright ones. */
  ansi: readonly string[];
}

export const PALETTE_KEY = "cubs-colors";
export const DEFAULT_PALETTE = { id: "cubs", name: "Cubs" } as const;

export const PALETTES: readonly Palette[] = [
  {
    id: "honey",
    name: "Honey",
    root: { void: "#181007", night: "#1e150c", raised: "#271f15", lifted: "#30271d", ink: "#f6ede0", "ink-soft": "#beb39f", "ink-faint": "#998b76", rule: "#3c3227", "rule-strong": "#514639", live: "#dfd3bf", "live-wash": "#30271d", rose: "#e6b55d", "rose-wash": "#291c0d", bone: "#f6ede0" },
    app: { back: "#100802", page: "#170f06", rail: "#1b1309", card: "#21180f", head: "#261e14", soft: "#292016", line: "#362c20", live: "#77b863", "tok-comment": "#978c79", "tok-string": "#77b863", "tok-number": "#ca9d2a", "tok-keyword": "#d583cb", "tok-literal": "#8e9cf8", "tok-tag": "#ed8175" },
    term: { bg: "#170f06", fg: "#f6ede0", cursor: "#fabb41" },
    ansi: ["#302416", "#ed8175", "#77b863", "#ca9d2a", "#8e9cf8", "#d583cb", "#02beae", "#cec6b9", "#807262", "#fea69b", "#9bd38a", "#e2bc65", "#b0bcfe", "#eca5e3", "#59d9ca", "#f9f1e3"],
  },
  {
    id: "polar",
    name: "Polar",
    root: { void: "#0f1e28", night: "#15232e", raised: "#1e2d38", lifted: "#273641", ink: "#e2f1fa", "ink-soft": "#a2b8c4", "ink-faint": "#829ca9", rule: "#31424f", "rule-strong": "#445764", live: "#c1d8e4", "live-wash": "#273641", rose: "#80c6e1", "rose-wash": "#152d3d", bone: "#e2f1fa" },
    app: { back: "#07151f", page: "#0e1c26", rail: "#12212b", card: "#182631", head: "#1d2c37", soft: "#202f39", line: "#2a3c48", live: "#4dbe82", "tok-comment": "#859ba6", "tok-string": "#4dbe82", "tok-number": "#b4a831", "tok-keyword": "#bf8be3", "tok-literal": "#64a8f7", "tok-tag": "#eb7e95" },
    term: { bg: "#0e1c26", fg: "#e2f1fa", cursor: "#77d2f5" },
    ansi: ["#192834", "#eb7e95", "#4dbe82", "#b4a831", "#64a8f7", "#bf8be3", "#1abac7", "#bbcad2", "#657785", "#ffa2b3", "#7ed7a3", "#cec468", "#96c5fd", "#d8acf8", "#52d6e3", "#e5f5fd"],
  },
  {
    id: "forest",
    name: "Forest",
    root: { void: "#0a160e", night: "#0f1c13", raised: "#18251d", lifted: "#212e25", ink: "#eaf1e4", "ink-soft": "#aeb8a5", "ink-faint": "#86927c", rule: "#2b3a2f", "rule-strong": "#3d4e43", live: "#ced9c4", "live-wash": "#212e25", rose: "#94cc87", "rose-wash": "#112619", bone: "#eaf1e4" },
    app: { back: "#040e07", page: "#09150d", rail: "#0c1911", card: "#121e16", head: "#17241b", soft: "#1a261e", line: "#243329", live: "#62bc74", "tok-comment": "#87917e", "tok-string": "#62bc74", "tok-number": "#c0a32a", "tok-keyword": "#b48feb", "tok-literal": "#52acf3", "tok-tag": "#ec8368" },
    term: { bg: "#09150d", fg: "#eaf1e4", cursor: "#92da82" },
    ansi: ["#1a2b20", "#ec8368", "#62bc74", "#c0a32a", "#52acf3", "#b48feb", "#1bbbbc", "#c3cabd", "#677a6d", "#fea892", "#8bd698", "#d8c065", "#8ac8fd", "#ceb0fd", "#52d8d8", "#edf5e7"],
  },
  {
    id: "berry",
    name: "Berry",
    root: { void: "#1d0d1b", night: "#231321", raised: "#2d1c2b", lifted: "#362534", ink: "#f7eaf5", "ink-soft": "#c0aebd", "ink-faint": "#9d889a", rule: "#422f40", "rule-strong": "#574255", live: "#e0cede", "live-wash": "#362534", rose: "#e791c2", "rose-wash": "#30172e", bone: "#f7eaf5" },
    app: { back: "#140613", page: "#1c0c1a", rail: "#20101e", card: "#261624", head: "#2b1b2a", soft: "#2e1e2c", line: "#3c293a", live: "#8eb450", "tok-comment": "#9b8999", "tok-string": "#8eb450", "tok-number": "#d69632", "tok-keyword": "#c988d9", "tok-literal": "#79a2f9", "tok-tag": "#ed7f88" },
    term: { bg: "#1c0c1a", fg: "#f7eaf5", cursor: "#fd91d0" },
    ansi: ["#2f212d", "#ed7f88", "#8eb450", "#d69632", "#79a2f9", "#c988d9", "#05b8d7", "#cfc3ce", "#7f6e7d", "#fea4aa", "#adcf7c", "#edb568", "#a2c1ff", "#e1a9f0", "#59d3f0", "#faedf8"],
  },
  {
    id: "ember",
    name: "Ember",
    root: { void: "#1c0d0b", night: "#221310", raised: "#2c1c19", lifted: "#352421", ink: "#faebe3", "ink-soft": "#c5afa4", "ink-faint": "#a0887b", rule: "#422f2b", "rule-strong": "#57423e", live: "#e5cfc3", "live-wash": "#352421", rose: "#e6895e", "rose-wash": "#2f1814", bone: "#faebe3" },
    app: { back: "#130605", page: "#1b0c0a", rail: "#1f100d", card: "#251513", head: "#2a1b18", soft: "#2d1d1a", line: "#3c2825", live: "#81b75b", "tok-comment": "#9d897d", "tok-string": "#81b75b", "tok-number": "#cf9a2c", "tok-keyword": "#d085d1", "tok-literal": "#869ef9", "tok-tag": "#ed807c" },
    term: { bg: "#1b0c0a", fg: "#faebe3", cursor: "#ff8950" },
    ansi: ["#34211e", "#ed807c", "#81b75b", "#cf9a2c", "#869ef9", "#d085d1", "#00bfa7", "#d3c4bc", "#856e6a", "#ffa5a1", "#a2d184", "#e7b966", "#aabeff", "#e8a7e8", "#5ed9c3", "#feeee6"],
  },
  {
    id: "midnight",
    name: "Midnight",
    root: { void: "#0d112b", night: "#131731", raised: "#1c203c", lifted: "#242945", ink: "#eaeefc", "ink-soft": "#aeb3c8", "ink-faint": "#878ca3", rule: "#2e3454", "rule-strong": "#41486b", live: "#ced3e9", "live-wash": "#242945", rose: "#aaa0e8", "rose-wash": "#181c46", bone: "#eaeefc" },
    app: { back: "#070922", page: "#0c1029", rail: "#10142e", card: "#151934", head: "#1b1f3a", soft: "#1d213d", line: "#282d4e", live: "#44be88", "tok-comment": "#888ca0", "tok-string": "#44be88", "tok-number": "#d99435", "tok-keyword": "#c38ae0", "tok-literal": "#6ba6f8", "tok-tag": "#ec7e8f" },
    term: { bg: "#0c1029", fg: "#eaeefc", cursor: "#b3a6ff" },
    ansi: ["#222535", "#ec7e8f", "#44be88", "#d99435", "#6ba6f8", "#c38ae0", "#06b9cc", "#c3c7d5", "#6f7387", "#fda4af", "#78d8a8", "#f0b46a", "#9ac3fe", "#dcabf5", "#53d6e7", "#eef1fd"],
  },
  {
    id: "phosphor",
    name: "Phosphor",
    root: { void: "#050906", night: "#0a0f0b", raised: "#121813", lifted: "#1a201b", ink: "#cbffcb", "ink-soft": "#8bc58d", "ink-faint": "#5e9660", rule: "#242b25", "rule-strong": "#373e38", live: "#c9dac8", "live-wash": "#1a201b", rose: "#73e97b", "rose-wash": "#0f1711", bone: "#cbffcb" },
    app: { back: "#020402", page: "#050905", rail: "#070c08", card: "#0c110d", head: "#111612", soft: "#131914", line: "#1e251f", live: "#45e059", "tok-comment": "#679368", "tok-string": "#45e059", "tok-number": "#d5d637", "tok-keyword": "#96c166", "tok-literal": "#62b995", "tok-tag": "#f28058" },
    term: { bg: "#050905", fg: "#cbffcb", cursor: "#58fa6a" },
    ansi: ["#1c2b1f", "#f28058", "#45e059", "#d5d637", "#62b995", "#96c166", "#58ebc0", "#a3d7a3", "#687a6b", "#ffa88a", "#82fa89", "#f1f47a", "#8bd3b3", "#b6dd8f", "#afffe2", "#d7fed7"],
  },
];

const NAMES = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white", "brightBlack", "brightRed", "brightGreen", "brightYellow", "brightBlue", "brightMagenta", "brightCyan", "brightWhite"] as const;

/** A stored value read back; anything unknown or missing is the default set. */
export function parsePalette(stored: string | null | undefined): string {
  return PALETTES.some((palette) => palette.id === stored) ? stored! : DEFAULT_PALETTE.id;
}

/** The terminal's sixteen colours in a set. Empty for the default, which leaves the terminal its own. */
export function ansiFor(id: string): Partial<ITheme> {
  const palette = PALETTES.find((entry) => entry.id === id);
  return palette ? Object.fromEntries(NAMES.map((name, i) => [name, palette.ansi[i]])) : {};
}

const lines = (prefix: string, values: Record<string, string>) => Object.entries(values).map(([name, value]) => `--${prefix}-${name}:${value};`).join("");

/** One block per set, written into the app page. The light theme keeps its own surfaces, so those apply to dark only. */
export const PALETTE_CSS = PALETTES.map(({ id, root, app, term }) => {
  const on = `:root[data-palette="${id}"]`;
  const windows = ":is(.app,.create,.repodlg,.connectdlg)";
  return (
    `${on}[data-theme="dark"]{${lines("color", root)}}` +
    `${on}[data-theme="dark"] ${windows}{${lines("a", app)}}` +
    `${on} ${windows}{--a-term-bg:${term.bg};--a-term-fg:${term.fg};--a-term-cursor:${term.cursor};}`
  );
}).join("\n");

/** Runs before the page paints, like the theme's own (theme-core.ts), so a chosen set never flashes the default one. */
export const PALETTE_PREPAINT = `(function(){try{var p=localStorage.getItem(${JSON.stringify(PALETTE_KEY)});if(${JSON.stringify(PALETTES.map((palette) => palette.id))}.indexOf(p)>=0)document.documentElement.dataset.palette=p;}catch(e){}})();`;
