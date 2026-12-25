/**
 * The Files view: a read-only tree for the home folder of a running computer. Folders open and close in place; a file opens in a
 * pane of its own beside the tree (the pane is part of the page and the workspace puts it on the screen).
 *
 * The page draws what the machine reports and decides nothing. Whether this person may read this computer's files is
 * the relay's decision (session, owner, running), so a changed `data-computer-id` gets a refusal, not a listing. What
 * comes back is shown with `textContent` only: a file name or a file's text is data, never markup.
 *
 * Read-only on purpose. Writing, uploading and deleting are done in a terminal, where the person can see what happens. The
 * right-click menu therefore only opens, views, copies a path, downloads a text file that is already readable here, or opens a
 * terminal in that folder (typing `cd`, with every piece of the path checked first).
 */
import { highlight, langFor, splitLines } from "./highlight-core.ts";
import { relayHttp } from "./relay-route.ts";
import { copyText as copyToClipboard } from "./clipboard.ts";
import { searchLine, searchTree, sortHits, type Hit, type Listing } from "./file-search.ts";

/** Pieces of a path, for the breadcrumb: `a/b` -> a, a/b. */
export function crumbs(path: string): Array<{ name: string; path: string }> {
  const parts = path.split("/").filter(Boolean);
  return parts.map((name, index) => ({ name, path: parts.slice(0, index + 1).join("/") }));
}

export function parentOf(path: string): string {
  const parts = path.split("/").filter(Boolean);
  return parts.slice(0, -1).join("/");
}

export function joinPath(folder: string, name: string): string {
  return folder ? `${folder}/${name}` : name;
}

/** How a folder's entries are ordered. The computer reports a modified time and no created time, so "created" is not offered. */
export type SortKey = "name" | "modified";

/** Folders first, then files; by name (A to Z, numbers in order) or by modified time, newest first. */
export function sortEntries<T extends { name: string; kind: string; modified: number }>(entries: readonly T[], key: SortKey): T[] {
  const group = (entry: T) => (entry.kind === "dir" ? 0 : 1);
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true }) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  return [...entries].sort((a, b) => group(a) - group(b) || (key === "modified" ? b.modified - a.modified || byName(a, b) : byName(a, b)));
}

/** One piece of a path that may be put on a command line without quoting: the same set a folder is allowed in a start line. */
export const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** The last piece of a path. */
export function baseName(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? "";
}

/**
 * The line typed into a new terminal to start it in a folder: `cd a/b`. Null for the home folder (a new terminal is there
 * already) and for any path with a piece that would need quoting; the menu then says it cannot do that.
 */
export function cdLine(folder: string): string | null {
  const parts = folder.split("/").filter(Boolean);
  if (parts.length === 0 || parts.length > 12 || parts.some((part) => !SAFE_SEGMENT.test(part))) return null;
  return `cd ${parts.join("/")}`;
}

/** `1.5 KB`, `12 B`. Sizes are shown, never guessed at. */
export function formatSize(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** What to tell a person for each way a read can fail. Nothing here names a server or a path. */
export function explain(status: number, error: string | undefined): string {
  if (error === "not_running") return "Resume the computer to browse its files.";
  if (error === "unsupported") return "This computer was made before file browsing existed. Pause and resume it to get the update, or use a terminal.";
  if (error === "signed_out" || status === 401) return "You are signed out. Sign in again.";
  if (error === "not_found") return "That file or folder is gone.";
  if (error === "too_large") return "That file is too large to show here. Open it in a terminal.";
  if (error === "binary") return "That file is not text, so it cannot be shown here. Download saves it.";
  if (error === "unsupported_media") return "This computer was made before images and downloads of other files existed. Pause and resume it to get the update.";
  if (error === "denied") return "That is not readable by your account.";
  if (error === "outside") return "That link leads outside the home folder.";
  if (error === "unreachable") return "The computer did not answer. Try again in a moment.";
  return "Could not read that. Try again.";
}

/* ── making things: a new file, a new folder, an upload ─────────────────── */

/** The biggest file that can be uploaded; the relay and the computer hold the same limit. */
export const UPLOAD_LIMIT = 5 * 1024 * 1024;
/** How many files one drop or one pick takes. */
export const UPLOAD_BATCH = 20;

/**
 * Why a name cannot be made, in a sentence; empty when it can. The computer checks again and is the one that decides:
 * this only saves a round trip and says it kindly.
 */
export function newNameProblem(name: string, existing: readonly string[]): string {
  if (name === "") return "Give it a name.";
  if (name === "." || name === "..") return "That name is not allowed.";
  if (name !== name.trim()) return "A name cannot start or end with a space.";
  if (new TextEncoder().encode(name).length > 255) return "That name is too long.";
  for (const ch of name) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) return "A name cannot hold control characters.";
    if (ch === "/" || ch === "\\") return "A name cannot hold a slash. Make the folder first, then the file in it.";
  }
  if (existing.includes(name)) return `${name} is already here.`;
  return "";
}

/** What to tell a person for each way making something can fail. Nothing here names a server or a path. */
export function explainMake(status: number, error: string | undefined, what: "make" | "rename" | "delete" = "make"): string {
  if (error === "exists") return "Something with that name is already there. Nothing was changed.";
  if (error === "no_space") return "The computer's disk is full.";
  if (error === "denied") return what === "delete" ? "Your account cannot delete that." : what === "rename" ? "Your account cannot rename that." : "That folder cannot be written to by your account.";
  if (error === "too_large") return `That file is over ${formatSize(UPLOAD_LIMIT)}. Use a terminal to bring it in.`;
  if (error === "unsupported") return what === "make" ? "This computer was made before uploads existed. Pause it and start it again to use them." : "This computer was made before renaming and deleting existed. Pause it and start it again to use them.";
  if (error === "slow_down") return "That is a lot of files at once. Wait a moment and try again.";
  if (error === "not_running") return "Resume the computer first.";
  if (error === "signed_out" || status === 401) return "You are signed out. Sign in again.";
  if (error === "not_found") return what === "make" ? "That folder is gone." : "That is already gone.";
  if (error === "outside") return "That link leads outside the home folder.";
  if (error === "bad_path" || error === "not_a_directory") return "That name or place is not allowed.";
  if (error === "unreachable") return "The computer did not answer. Try again in a moment.";
  return what === "make" ? "Could not make that. Try again." : "Could not do that. Try again.";
}

/** Make a new file (with these bytes, or empty) or a new folder. The computer never makes it over something that is there. */
export async function makeEntry(computerId: string, kind: "file" | "folder", path: string, bytes?: ArrayBuffer): Promise<{ status: number; body: { ok: boolean; error?: string } }> {
  try {
    const response = await fetch(await relayHttp(computerId, `/${kind}?path=${encodeURIComponent(path)}`), {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/octet-stream" },
      ...(kind === "file" && bytes && bytes.byteLength > 0 ? { body: bytes } : {}),
    });
    const body = (await response.json().catch(() => ({ ok: false, error: "failed" }))) as { ok: boolean; error?: string };
    return { status: response.status, body };
  } catch {
    return { status: 0, body: { ok: false, error: "unreachable" } };
  }
}

/** One thing a right-click menu offers. A dangerous one is drawn apart, last. */
interface MenuItem {
  label: string;
  run: () => void;
  danger?: boolean;
}

/** Is `path` `from` itself or something inside it? */
export function isUnder(path: string, from: string): boolean {
  return path === from || path.startsWith(`${from}/`);
}

/** Where `path` is after `from` was renamed to `to`: the same path when it was not in `from`. */
export function moveUnder(path: string, from: string, to: string): string {
  return isUnder(path, from) ? to + path.slice(from.length) : path;
}

/** Rename a file or folder in the folder it is in (`to` is the new name only), or delete it, for good, with what is in it. */
export async function changeEntry(computerId: string, what: "rename" | "delete", path: string, to = ""): Promise<{ status: number; body: { ok: boolean; error?: string } }> {
  try {
    const query = `path=${encodeURIComponent(path)}${what === "rename" ? `&to=${encodeURIComponent(to)}` : ""}`;
    const response = await fetch(await relayHttp(computerId, `/${what}?${query}`), {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    });
    const body = (await response.json().catch(() => ({ ok: false, error: "failed" }))) as { ok: boolean; error?: string };
    return { status: response.status, body };
  } catch {
    return { status: 0, body: { ok: false, error: "unreachable" } };
  }
}

interface Entry {
  name: string;
  kind: "dir" | "file" | "link" | "other";
  size: number | null;
  modified: number;
}

export interface Answer {
  ok: boolean;
  error?: string;
  entries?: Entry[];
  truncated?: boolean;
  text?: string;
  size?: number;
  /** What `media` found: an image, a PDF or anything else, its type, and its bytes as base64. */
  kind?: "image" | "pdf" | "other";
  mime?: string;
  data?: string;
}

export async function ask(computerId: string, operation: "files" | "file" | "media", path: string): Promise<{ status: number; body: Answer }> {
  try {
    const response = await fetch(await relayHttp(computerId, `/${operation}?path=${encodeURIComponent(path)}`), {
      credentials: "same-origin",
      cache: "no-store",
    });
    const body = (await response.json().catch(() => ({ ok: false, error: "failed" }))) as Answer;
    return { status: response.status, body };
  } catch {
    return { status: 0, body: { ok: false, error: "unreachable" } };
  }
}

/** A name that starts with a dot is hidden in the tree unless the person asks to see it. */
export const isHidden = (name: string): boolean => name.startsWith(".");

/** The small drawing before a name: a folder (shut or open) or a page. Made with DOM calls, never from text. */
function icon(kind: "folder" | "folder-open" | "file"): SVGElement {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.3");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("class", "files__icon");
  svg.setAttribute("aria-hidden", "true");
  const shapes =
    kind === "file"
      ? ["M4 2h5l3 3v9H4z", "M9 2v3h3"]
      : kind === "folder"
        ? ["M2 4.5a1 1 0 0 1 1-1h3l1.5 1.5H13a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"]
        : ["M2 12.5v-8a1 1 0 0 1 1-1h3l1.5 1.5H12a1 1 0 0 1 1 1V7", "M2 12.5l1.6-5a1 1 0 0 1 .95-.7H14a.6.6 0 0 1 .57.78l-1.5 4.6a1 1 0 0 1-.95.7H3a1 1 0 0 1-1-.38z"];
  for (const d of shapes) {
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

/** Lines drawn in the file pane. A text file can be 256 KB, which is far more lines than a person reads; Download has all of it. */
export const MAX_LINES = 5000;

/** A file's text split for drawing: the lines to show, and how many there are in all. */
export function linesOf(text: string): { shown: string[]; total: number } {
  const all = text.replace(/\r\n/g, "\n").split("\n");
  /* A final newline ends the last line; it does not start another. */
  if (all.length > 1 && all[all.length - 1] === "") all.pop();
  return { shown: all.slice(0, MAX_LINES), total: all.length };
}

/** The lines of a file, drawn into `host` with the colours its name calls for; plain text when there is no table for it. */
export function drawCodeInto(host: HTMLElement, text: string, path: string): void {
  const { shown: lines, total } = linesOf(text);
  /* Colours: the shown lines sorted into tokens, one `<span>` each with `textContent`. A language with no table, or a
     file that is not code, is drawn as plain text exactly as before. */
  const lang = langFor(baseName(path));
  const coloured = lang ? splitLines(highlight(lines.join("\n"), lang)) : null;
  host.replaceChildren(
    ...lines.map((line, at) => {
      const node = document.createElement("div");
      node.className = "fileview__line";
      const tokens = coloured?.[at];
      if (!tokens) node.textContent = line;
      else {
        for (const token of tokens) {
          if (token.kind === "plain") node.append(document.createTextNode(token.text));
          else {
            const span = document.createElement("span");
            span.className = `tok tok--${token.kind}`;
            span.textContent = token.text;
            node.append(span);
          }
        }
      }
      return node;
    }),
  );
  if (total > lines.length) {
    const more = document.createElement("div");
    more.className = "fileview__more";
    more.textContent = `Showing the first ${lines.length.toLocaleString("en")} of ${total.toLocaleString("en")} lines. Download has all of it.`;
    host.append(more);
  }
  host.scrollTop = 0;
}

/** Give a text to the person as a file. */
function saveBlob(path: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = baseName(path) || "file.txt";
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Give bytes to the person as a file. */
function saveBytes(path: string, bytes: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = baseName(path) || "file";
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** An HTML file can be shown as a page as well as read as code. */
export const isHtmlFile = (path: string): boolean => /\.html?$/i.test(path);

/** The kinds the file pane draws itself instead of reading as text. Decided by the name here; the computer decides again from the bytes. */
export function mediaKindOf(path: string): "image" | "pdf" | null {
  if (/\.(png|jpe?g|gif|webp|avif|bmp|ico|svg)$/i.test(path)) return "image";
  if (/\.pdf$/i.test(path)) return "pdf";
  return null;
}

/** Image types the page will put in an `<img>`. Anything else the computer reports is treated as a plain download. */
const IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp", "image/x-icon", "image/svg+xml"]);
export const isShownImage = (mime: unknown): mime is string => typeof mime === "string" && IMAGE_MIMES.has(mime);

/** Bytes from base64, or null when the text is not valid base64. */
export function bytesFromBase64(data: string): Uint8Array | null {
  try {
    const raw = atob(data);
    const out = new Uint8Array(raw.length);
    for (let at = 0; at < raw.length; at += 1) out[at] = raw.charCodeAt(at);
    return out;
  } catch {
    return null;
  }
}


/**
 * The Preview / Code switch for an HTML file. The page is drawn in a frame with every restriction on (`sandbox` with no
 * allowances): its scripts do not run, its forms do nothing, and files it links to are not loaded. What is shown is the
 * markup and the styles in that one file, which is what is on screen and nothing the file could reach.
 * Returns what to call when a file is shown: it hides the switch for any other kind of file and puts the code back.
 */
export function wirePreview(button: HTMLButtonElement, code: HTMLElement): (path: string, text: string) => void {
  let current = { path: "", text: "" };
  let frame: HTMLIFrameElement | null = null;
  const back = () => {
    frame?.remove();
    frame = null;
    code.hidden = false;
    button.textContent = "Preview";
    button.setAttribute("aria-pressed", "false");
  };
  button.title = "Shows this page's HTML and styles. Scripts do not run and linked files are not loaded.";
  button.addEventListener("click", () => {
    if (frame) return back();
    frame = document.createElement("iframe");
    frame.className = "fileview__frame";
    frame.setAttribute("sandbox", "");
    frame.referrerPolicy = "no-referrer";
    frame.title = `Preview of ${baseName(current.path)}`;
    frame.srcdoc = current.text;
    code.after(frame);
    code.hidden = true;
    button.textContent = "Code";
    button.setAttribute("aria-pressed", "true");
  });
  return (path, text) => {
    current = { path, text };
    back();
    button.hidden = !isHtmlFile(path);
  };
}

/** A file kept in a pane of its own ("Open as pane"). Everything in it is data: set with `textContent`, never markup. */
export interface PinData {
  path: string;
  /** The path as it is on the computer, for Copy path. */
  full: string;
  text: string;
  size: number | null;
}

/** The most file panes kept open at once, beside the one that follows the tree. */
export const MAX_PINS = 4;

/** The pane for one kept file. The workspace adds it to the grid and gives it its own menu. */
export function buildPinPane(id: string, data: PinData): HTMLElement {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const name = baseName(data.path);
  const article = make("article", "pane");
  article.dataset.pane = `pin:${id}`;
  article.hidden = true;
  article.setAttribute("aria-label", `File ${name}`);
  const head = make("header", "pane__head");
  const ico = make("span", "pane__ico");
  ico.setAttribute("aria-hidden", "true");
  ico.append(icon("file"));
  const title = make("h3", "pane__title mono", name);
  title.title = data.full;
  const tools = document.createElement("span");
  tools.setAttribute("data-pane-tools", "");
  head.append(ico, title, make("span", "pane__spacer"), tools);
  const body = make("div", "pane__body pane__body--code");
  const bar = make("div", "fileview__bar");
  bar.append(make("span", "fileview__meta mono", `${formatSize(data.size)} · read-only`));
  const preview = make("button", "ws-btn ws-btn--quiet", "Preview");
  preview.type = "button";
  preview.hidden = true;
  const copy = make("button", "ws-btn ws-btn--quiet", "Copy path");
  copy.type = "button";
  const copyBody = make("button", "ws-btn ws-btn--quiet", "Copy text");
  copyBody.type = "button";
  const save = make("button", "ws-btn ws-btn--quiet", "Download");
  save.type = "button";
  bar.append(preview, copy, copyBody, save);
  const code = make("div", "fileview__code mono");
  code.tabIndex = 0;
  code.setAttribute("role", "region");
  code.setAttribute("aria-label", `Contents of ${name}`);
  drawCodeInto(code, data.text, data.path);
  wirePreview(preview, code)(data.path, data.text);
  body.append(bar, code);
  article.append(head, body);
  const flash = (button: HTMLButtonElement, text: string) => {
    const was = button.dataset.was ?? button.textContent ?? "";
    button.dataset.was = was;
    button.textContent = text;
    setTimeout(() => {
      button.textContent = was;
    }, 1600);
  };
  copy.addEventListener("click", () => {
    copyToClipboard(data.full).then(
      () => flash(copy, "Copied"),
      () => flash(copy, "Could not copy"),
    );
  });
  copyBody.addEventListener("click", () => {
    copyToClipboard(data.text).then(
      () => flash(copyBody, "Copied"),
      () => flash(copyBody, "Could not copy"),
    );
  });
  save.addEventListener("click", () => {
    saveBlob(data.path, data.text);
    flash(save, "Downloaded");
  });
  return article;
}

export function wireFiles(): void {
  const panel = document.querySelector<HTMLElement>("[data-files-panel]");
  if (!panel) return;
  const computerId = panel.dataset.computerId ?? "";
  const home = panel.dataset.home ?? "";
  const section = panel.closest<HTMLElement>("[data-pane='files']");
  const found = {
    crumbs: panel.querySelector<HTMLElement>("[data-files-crumbs]"),
    list: panel.querySelector<HTMLElement>("[data-files-list]"),
    status: panel.querySelector<HTMLElement>("[data-files-status]"),
    refresh: panel.querySelector<HTMLButtonElement>("[data-files-refresh]"),
    up: panel.querySelector<HTMLButtonElement>("[data-files-up]"),
    sort: panel.querySelector<HTMLSelectElement>("[data-files-sort]"),
    hidden: panel.querySelector<HTMLButtonElement>("[data-files-hidden]"),
    /* The file pane is a pane of its own, beside the tree, so it is looked for on the page. */
    title: document.querySelector<HTMLElement>("[data-file-title]"),
    meta: document.querySelector<HTMLElement>("[data-file-meta]"),
    code: document.querySelector<HTMLElement>("[data-file-code]"),
    media: document.querySelector<HTMLElement>("[data-file-media]"),
    copy: document.querySelector<HTMLButtonElement>("[data-file-copy]"),
    save: document.querySelector<HTMLButtonElement>("[data-file-download]"),
    copyBody: document.querySelector<HTMLButtonElement>("[data-file-copytext]"),
    preview: document.querySelector<HTMLButtonElement>("[data-file-preview]"),
  };
  if (!computerId || !section) return;
  /* A closure declared later does not keep the narrowing of a variable checked here, so the checked elements are
     rebound as constants (the same reason `terminal.ts` does it). */
  const { crumbs: crumbHost, list, status, refresh, up, sort, hidden, title, meta, code, media, copy, save, copyBody, preview } = found;
  if (!crumbHost || !list || !status || !refresh || !up || !sort || !hidden || !title || !meta || !code || !media || !copy || !save || !copyBody || !preview) return;
  const el = { crumbHost, list, status, refresh, up, sort, hidden, title, meta, code, media, copy, save, copyBody };
  const syncPreview = wirePreview(preview, code);
  /* Making things is offered only when the page has the parts for it. */
  const addButton = panel.querySelector<HTMLButtonElement>("[data-files-add]");
  const picker = panel.querySelector<HTMLInputElement>("[data-files-upload]");
  const newDialog = panel.querySelector<HTMLDialogElement>("[data-new-dialog]");
  const delDialog = panel.querySelector<HTMLDialogElement>("[data-del-dialog]");
  /* The tree's own pane: its title says which folder the tree starts from. */
  const paneTitle = section.querySelector<HTMLElement>(".pane__title");
  const paneMeta = section.querySelector<HTMLElement>(".pane__meta");

  /** The folder the tree starts from. Folders under it open and close in place. */
  let folder = "";
  const expanded = new Set<string>();
  const listings = new Map<string, { entries: Entry[]; truncated: boolean }>();
  /** The file shown in the file pane, and its text (kept so Download needs no second read). */
  let shown = "";
  let shownText = "";
  /** What the file pane holds when the file is not text: its bytes, kept so Download needs no second read. */
  let shownBytes: Uint8Array | null = null;
  let sortKey: SortKey = "name";
  try {
    if (localStorage.getItem("cubs.files.sort") === "modified") sortKey = "modified";
  } catch {
    /* A blocked store: the order is just not remembered. */
  }
  el.sort.value = sortKey;
  /* The search box, shown by the bar's magnifier. While it holds words, the list shows what was found and not the tree. */
  const findButton = panel.querySelector<HTMLButtonElement>("[data-files-find]");
  const findRow = panel.querySelector<HTMLElement>("[data-files-findrow]");
  const findBox = panel.querySelector<HTMLInputElement>("[data-files-query]");
  let query = "";
  let searchTicket = 0;
  let showHidden = false;
  try {
    showHidden = localStorage.getItem("cubs.files.hidden") === "1";
  } catch {
    /* A blocked store: the choice is just not remembered. */
  }
  el.hidden.setAttribute("aria-pressed", showHidden ? "true" : "false");
  const visible = (entries: Entry[]) => (showHidden ? entries : entries.filter((entry) => !isHidden(entry.name)));
  /* A slow answer for a folder the person has already left must not overwrite the one they are looking at. */
  let ticket = 0;
  let fileTicket = 0;

  const say = (text: string) => {
    el.status.textContent = text;
  };

  /** What a person would type to reach it: the home folder's path, then the path under it. */
  const fullPath = (path: string) => (path ? `${home || "~"}/${path}` : home || "~");

  /* ── the right-click menu ───────────────────────────────────────────── */

  const menu = document.createElement("div");
  menu.className = "files__menu";
  menu.setAttribute("role", "menu");
  menu.setAttribute("data-files-menu", "");
  menu.hidden = true;
  panel.append(menu);

  const closeMenu = (restore = false) => {
    if (menu.hidden) return;
    const from = menu.dataset.from;
    const fromAdd = menu.dataset.opener === "add";
    menu.hidden = true;
    menu.replaceChildren();
    delete menu.dataset.opener;
    if (restore && fromAdd) addButton?.focus();
    else if (restore && from) panel.querySelector<HTMLElement>(`[data-files-path="${CSS.escape(from)}"]`)?.focus();
  };

  async function copyText(text: string, done: string) {
    try {
      await copyToClipboard(text);
      say(done);
    } catch {
      say("Could not copy. Select the path in the file's name instead.");
    }
  }

  function saveAs(path: string, text: string) {
    saveBlob(path, text);
    say(`Downloaded ${baseName(path)}`);
  }

  /** Read a file again and hand it to the workspace, which keeps it in a pane of its own. */
  async function pin(path: string) {
    if (mediaKindOf(path)) {
      say("Images and PDFs open beside the tree. They cannot be kept as a pane.");
      return;
    }
    say("Loading…");
    const { status: code, body } = await ask(computerId, "file", path);
    if (!body.ok || typeof body.text !== "string") {
      say(explain(code, body.error));
      return;
    }
    document.dispatchEvent(new CustomEvent<PinData>("cubs:pin", { detail: { path, full: fullPath(path), text: body.text, size: body.size ?? null } }));
    say(path);
  }

  async function download(path: string) {
    if (path === shown && shownText !== "") {
      saveAs(path, shownText);
      return;
    }
    if (path === shown && shownBytes) {
      saveBytes(path, shownBytes);
      say(`Downloaded ${baseName(path)}`);
      return;
    }
    const mine = ++fileTicket;
    say("Loading…");
    const { status: code, body } = await ask(computerId, "file", path);
    if (mine !== fileTicket) return;
    if (body.ok && typeof body.text === "string") {
      saveAs(path, body.text);
      return;
    }
    /* Not text, or too big to read as text: whatever it is, up to the upload limit, can still be saved. */
    if (body.error === "binary" || body.error === "too_large") {
      const media = await ask(computerId, "media", path);
      if (mine !== fileTicket) return;
      const bytes = media.body.ok && typeof media.body.data === "string" ? bytesFromBase64(media.body.data) : null;
      if (bytes) {
        saveBytes(path, bytes);
        say(`Downloaded ${baseName(path)}`);
        return;
      }
      say(media.status === 501 || media.body.error === "unsupported" ? explain(501, "unsupported_media") : explain(media.status, media.body.error));
      return;
    }
    say(explain(code, body.error));
  }

  function terminalHere(directory: string) {
    const line = cdLine(directory);
    if (directory && line === null) {
      say("This folder's name has characters that cannot be typed safely. Open a terminal and cd there yourself.");
      return;
    }
    document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: line ? { act: "terminal", folder: directory } : { act: "terminal" } }));
  }

  /** Open the file in nano in a terminal of its own, in its folder, named for the file. Only a name that can be typed without quoting. */
  function editInTerminal(path: string) {
    const name = baseName(path);
    const folder = parentOf(path);
    document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", run: `nano ${name}`, title: name, folder: folder === "" ? undefined : folder, numberIfTaken: true } }));
  }

  /** What the menu offers for an entry. Nothing here changes a file: the computer's files are written in a terminal. */
  function menuItems(entry: Entry, path: string): MenuItem[] {
    const items: MenuItem[] = [];
    if (entry.kind === "dir") items.push({ label: "Open as root", run: () => void setRoot(path) }, ...makeItems(path));
    else items.push({ label: "View", run: () => void view(path) }, { label: "Open as pane", run: () => void pin(path) });
    if (delDialog && newDialog) items.push({ label: "Rename…", run: () => askRename(path) });
    items.push({ label: "Copy file path", run: () => void copyText(fullPath(path), "Path copied") });
    if (entry.kind === "file") items.push({ label: "Download…", run: () => void download(path) });
    items.push({ label: "New terminal here", run: () => terminalHere(entry.kind === "dir" ? path : parentOf(path)) });
    /* On a file, "here" is the folder it is in. */
    const agentFolder = entry.kind === "dir" ? path : parentOf(path);
    if (agentFolder === "" || cdLine(agentFolder)) items.push({ label: "New agent here", run: () => document.dispatchEvent(new CustomEvent("cubs:new-terminal", { detail: { kind: "agent", folder: agentFolder } })) });
    if (entry.kind === "file" && SAFE_SEGMENT.test(entry.name) && (parentOf(path) === "" || cdLine(parentOf(path)))) items.push({ label: "Edit in terminal", run: () => editInTerminal(path) });
    if (delDialog) items.push({ label: "Delete…", danger: true, run: () => askDelete(entry, path) });
    return items;
  }

  function openMenu(entry: Entry, path: string, x: number, y: number) {
    showMenu(menuItems(entry, path), path, x, y);
  }

  function showMenu(items: MenuItem[], from: string, x: number, y: number) {
    closeMenu();
    menu.dataset.from = from;
    for (const item of items) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = item.danger ? "files__menu-item files__menu-item--danger" : "files__menu-item";
      button.setAttribute("role", "menuitem");
      button.textContent = item.label;
      button.addEventListener("click", () => {
        closeMenu(true);
        item.run();
      });
      menu.append(button);
    }
    menu.hidden = false;
    /* Beside the pointer, kept inside the window. */
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - box.width - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - box.height - 4))}px`;
    menu.querySelector<HTMLElement>("button")?.focus();
  }

  menu.addEventListener("keydown", (event) => {
    const items = [...menu.querySelectorAll<HTMLElement>("button")];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu(true);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      items[(at + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
    } else if (event.key === "Tab") closeMenu();
  });
  document.addEventListener("pointerdown", (event) => {
    if (!menu.hidden && !menu.contains(event.target as Node)) closeMenu();
  });
  window.addEventListener("resize", () => closeMenu());
  section.addEventListener("scroll", () => closeMenu(), true);

  /* ── making things: New file, New folder, Upload ────────────────────── */

  const names = (path: string): string[] => listings.get(path)?.entries.map((entry) => entry.name) ?? [];

  /** After something was made in a folder: show that folder (opened, if it is not the top) with what is in it now. */
  async function showFolder(path: string) {
    if (path !== folder) expanded.add(path);
    await load(path);
    drawTree();
  }

  const nameForm = newDialog?.querySelector<HTMLFormElement>("[data-new-form]") ?? null;
  const nameInput = newDialog?.querySelector<HTMLInputElement>("[data-new-name]") ?? null;
  const nameTitle = newDialog?.querySelector<HTMLElement>("[data-new-title]") ?? null;
  const nameLead = newDialog?.querySelector<HTMLElement>("[data-new-lead]") ?? null;
  const nameNote = newDialog?.querySelector<HTMLElement>("[data-new-status]") ?? null;
  const nameGo = newDialog?.querySelector<HTMLButtonElement>("[data-new-go]") ?? null;
  const nameCancel = newDialog?.querySelector<HTMLElement>("[data-new-cancel]") ?? null;
  let naming: { kind: "file" | "folder" | "rename"; target: string; from?: string } | null = null;
  let busy = false;

  /** Why the name in the box cannot be used; empty when it can. A rename to the name it already has is its own reason. */
  const nameWhy = (job: NonNullable<typeof naming>, value: string): string =>
    job.kind === "rename" && value === baseName(job.from ?? "") ? "That is already its name." : newNameProblem(value, names(job.target));

  const paintName = (showWhy: boolean) => {
    if (!nameInput || !nameNote || !nameGo || !naming) return;
    const why = nameWhy(naming, nameInput.value);
    nameGo.disabled = why !== "" || busy;
    nameNote.textContent = showWhy || nameInput.value !== "" ? why : "";
  };

  function askName(kind: "file" | "folder", target: string) {
    if (!newDialog || !nameInput || !nameTitle || !nameLead || !nameNote || !nameGo) return;
    naming = { kind, target };
    busy = false;
    nameTitle.textContent = kind === "file" ? "New file" : "New folder";
    nameLead.textContent = `In ${fullPath(target)} on this computer. Nothing that is already there is changed.`;
    nameGo.textContent = kind === "file" ? "Create file" : "Create folder";
    nameInput.value = "";
    nameNote.textContent = "";
    paintName(false);
    newDialog.showModal();
    nameInput.focus();
  }

  /** Rename: the same window, with the name in the box and its first part selected, so typing replaces it. */
  function askRename(path: string) {
    if (!newDialog || !nameInput || !nameTitle || !nameLead || !nameNote || !nameGo) return;
    const old = baseName(path);
    naming = { kind: "rename", target: parentOf(path), from: path };
    busy = false;
    nameTitle.textContent = "Rename";
    nameLead.textContent = `${old} in ${fullPath(parentOf(path))}. It stays where it is; only its name changes, and a name that is taken is refused.`;
    nameGo.textContent = "Rename";
    nameInput.value = old;
    paintName(false);
    nameNote.textContent = "";
    newDialog.showModal();
    nameInput.focus();
    const dot = old.lastIndexOf(".");
    nameInput.setSelectionRange(0, dot > 0 ? dot : old.length);
  }

  nameInput?.addEventListener("input", () => paintName(false));
  nameCancel?.addEventListener("click", () => newDialog?.close());
  newDialog?.addEventListener("close", () => {
    /* The event comes a moment after the window shuts; a window opened again in between must keep its job. */
    if (!newDialog.open) naming = null;
  });
  nameForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const job = naming;
    if (!job || !nameInput || !nameNote || !nameGo || busy) return;
    const value = nameInput.value;
    const why = nameWhy(job, value);
    if (why !== "") {
      paintName(true);
      nameInput.focus();
      return;
    }
    busy = true;
    nameGo.disabled = true;
    nameNote.textContent = job.kind === "rename" ? "Renaming…" : "Creating…";
    const from = job.from ?? "";
    const request = job.kind === "rename" ? changeEntry(computerId, "rename", from, value) : makeEntry(computerId, job.kind, joinPath(job.target, value));
    void request.then(async ({ status, body }) => {
      busy = false;
      if (!body.ok) {
        nameNote.textContent = explainMake(status, body.error, job.kind === "rename" ? "rename" : "make");
        nameGo.disabled = false;
        nameInput.focus();
        return;
      }
      newDialog?.close();
      const made = joinPath(job.target, value);
      if (job.kind === "rename") {
        /* What was open under the old name is closed (it is read again when opened), and the file pane follows its file. */
        for (const key of [...expanded]) if (isUnder(key, from)) expanded.delete(key);
        for (const key of [...listings.keys()]) if (isUnder(key, from)) listings.delete(key);
        if (isUnder(shown, from)) {
          shown = moveUnder(shown, from, made);
          el.title.textContent = baseName(shown);
          el.title.title = fullPath(shown);
        }
        await showFolder(job.target);
        say(`Renamed ${baseName(from)} to ${value}`);
        return;
      }
      await showFolder(job.target);
      say(`Made ${made}`);
      /* A new file is opened in the file pane, so the next thing to do with it is in front of the person. */
      if (job.kind === "file") void view(made);
    });
  });

  /* ── delete: asked first, said plainly, and for a folder the person types its name ───────────────── */

  const delForm = delDialog?.querySelector<HTMLFormElement>("[data-del-form]") ?? null;
  const delTitle = delDialog?.querySelector<HTMLElement>("[data-del-title]") ?? null;
  const delLead = delDialog?.querySelector<HTMLElement>("[data-del-lead]") ?? null;
  const delTypeRow = delDialog?.querySelector<HTMLElement>("[data-del-type-row]") ?? null;
  const delTypeLabel = delDialog?.querySelector<HTMLElement>("[data-del-type-label]") ?? null;
  const delType = delDialog?.querySelector<HTMLInputElement>("[data-del-type]") ?? null;
  const delNote = delDialog?.querySelector<HTMLElement>("[data-del-status]") ?? null;
  const delGo = delDialog?.querySelector<HTMLButtonElement>("[data-del-go]") ?? null;
  const delCancel = delDialog?.querySelector<HTMLButtonElement>("[data-del-cancel]") ?? null;
  let deleting: { path: string; kind: "dir" | "file" } | null = null;
  let deleteBusy = false;

  const paintDelete = () => {
    if (!deleting || !delGo || !delType) return;
    delGo.disabled = deleteBusy || (deleting.kind === "dir" && delType.value !== baseName(deleting.path));
  };

  function askDelete(entry: Entry, path: string) {
    if (!delDialog || !delTitle || !delLead || !delTypeRow || !delTypeLabel || !delType || !delNote || !delGo || !delCancel) return;
    const kind = entry.kind === "dir" ? "dir" : "file";
    const name = baseName(path);
    deleting = { path, kind };
    deleteBusy = false;
    delTitle.textContent = `Delete ${name}?`;
    delLead.textContent =
      kind === "dir"
        ? `This removes the folder ${name} and everything in it from ${fullPath(parentOf(path))}. There is no trash: it cannot be brought back.`
        : `This removes ${name} from ${fullPath(parentOf(path))}. There is no trash: it cannot be brought back.`;
    delTypeRow.hidden = kind !== "dir";
    delTypeLabel.textContent = `Type ${name} to confirm`;
    delType.value = "";
    delNote.textContent = "";
    delGo.textContent = kind === "dir" ? "Delete folder" : "Delete file";
    paintDelete();
    delDialog.showModal();
    /* The safe button has the focus: pressing Enter does not delete. */
    (kind === "dir" ? delType : delCancel).focus();
  }

  delType?.addEventListener("input", paintDelete);
  delCancel?.addEventListener("click", () => delDialog?.close());
  delDialog?.addEventListener("close", () => {
    if (!delDialog.open) deleting = null;
  });
  delForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const job = deleting;
    if (!job || !delType || !delNote || !delGo || deleteBusy) return;
    if (job.kind === "dir" && delType.value !== baseName(job.path)) {
      delNote.textContent = `Type ${baseName(job.path)} exactly, to be sure.`;
      delType.focus();
      return;
    }
    deleteBusy = true;
    delGo.disabled = true;
    delNote.textContent = "Deleting…";
    void changeEntry(computerId, "delete", job.path).then(async ({ status, body }) => {
      deleteBusy = false;
      /* Already gone is not a failure to explain: the tree is read again and shows it. */
      if (!body.ok && body.error !== "not_found") {
        delNote.textContent = explainMake(status, body.error, "delete");
        delGo.disabled = false;
        return;
      }
      delDialog?.close();
      for (const key of [...expanded]) if (isUnder(key, job.path)) expanded.delete(key);
      for (const key of [...listings.keys()]) if (isUnder(key, job.path)) listings.delete(key);
      if (shown !== "" && isUnder(shown, job.path)) {
        /* The file pane must not go on showing text that is no longer there. */
        fileTicket += 1;
        shown = "";
        shownText = "";
        el.title.textContent = "Deleted";
        el.title.title = "";
        el.meta.textContent = `${baseName(job.path)} was deleted`;
        el.code.replaceChildren();
      }
      await showFolder(parentOf(job.path));
      say(body.ok ? `Deleted ${job.path}` : `${job.path} was already gone`);
    });
  });

  /** Put these files in a folder, one at a time, never over a name that is taken. Says what happened in the end. */
  async function upload(target: string, chosen: File[]) {
    const files = chosen.slice(0, UPLOAD_BATCH);
    const problems: string[] = [];
    if (chosen.length > files.length) problems.push(`only the first ${UPLOAD_BATCH} were taken`);
    let made = 0;
    for (const file of files) {
      if (file.size > UPLOAD_LIMIT) {
        problems.push(`${file.name} is over ${formatSize(UPLOAD_LIMIT)}`);
        continue;
      }
      const why = newNameProblem(file.name, names(target));
      if (why !== "") {
        problems.push(`${file.name}: ${why}`);
        continue;
      }
      say(`Uploading ${file.name}…`);
      let bytes: ArrayBuffer;
      try {
        bytes = await file.arrayBuffer();
      } catch {
        problems.push(`${file.name} could not be read`);
        continue;
      }
      const { status, body } = await makeEntry(computerId, "file", joinPath(target, file.name), bytes);
      if (body.ok) {
        made += 1;
        listings.get(target)?.entries.push({ name: file.name, kind: "file", size: file.size, modified: Math.floor(Date.now() / 1000) });
        continue;
      }
      problems.push(`${file.name}: ${explainMake(status, body.error)}`);
      /* These will not get better with the next file. */
      if (["unsupported", "signed_out", "not_running", "slow_down", "no_space", "unreachable"].includes(body.error ?? "") || status === 401) break;
    }
    await showFolder(target);
    const head = `Uploaded ${made} of ${chosen.length} ${chosen.length === 1 ? "file" : "files"}`;
    say(problems.length === 0 ? `${head} to ${fullPath(target)}.` : `${head}. ${problems.slice(0, 3).join("; ")}${problems.length > 3 ? `; and ${problems.length - 3} more` : ""}.`);
  }

  /** The three things a folder offers for making and bringing things in. */
  function makeItems(target: string): MenuItem[] {
    if (!newDialog || !picker) return [];
    return [
      { label: "New file…", run: () => askName("file", target) },
      { label: "New folder…", run: () => askName("folder", target) },
      {
        label: "Upload files…",
        run: () => {
          uploadTarget = target;
          picker.click();
        },
      },
    ];
  }
  let uploadTarget = "";

  if (picker) {
    picker.addEventListener("change", () => {
      const chosen = [...(picker.files ?? [])];
      picker.value = "";
      if (chosen.length > 0) void upload(uploadTarget, chosen);
    });
  }

  /* "New" in the bar, and a right-click on the empty part of the pane, make things in the folder the tree starts from. */
  if (addButton) {
    addButton.addEventListener("click", () => {
      if (!menu.hidden && menu.dataset.opener === "add") {
        closeMenu(true);
        return;
      }
      const box = addButton.getBoundingClientRect();
      showMenu(makeItems(folder), "", box.left, box.bottom + 4);
      menu.dataset.opener = "add";
    });
  }
  panel.addEventListener("contextmenu", (event) => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-files-path], .files__bar, .files__menu, dialog")) return;
    event.preventDefault();
    showMenu(makeItems(folder), "", event.clientX, event.clientY);
  });

  /* Dropping files from the laptop: onto a folder's row puts them in that folder, onto a file's row in the folder that file
     is in, anywhere else in the pane in the folder the tree starts from. Folders dropped whole are not taken yet. */
  const carriesFiles = (event: DragEvent) => [...(event.dataTransfer?.types ?? [])].includes("Files");
  const dropFolder = (event: DragEvent): { path: string; row: HTMLElement | null } => {
    const rowEl = (event.target as HTMLElement).closest<HTMLElement>("[data-files-path]");
    if (!rowEl) return { path: folder, row: null };
    const path = rowEl.dataset.filesPath ?? "";
    return rowEl.hasAttribute("aria-expanded") ? { path, row: rowEl } : { path: parentOf(path), row: null };
  };
  const clearDrop = () => {
    for (const mark of panel.querySelectorAll(".is-drop")) mark.classList.remove("is-drop");
  };
  panel.addEventListener("dragover", (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    clearDrop();
    const { row: over } = dropFolder(event);
    (over ?? el.list).classList.add("is-drop");
  });
  panel.addEventListener("dragleave", (event) => {
    if (!panel.contains(event.relatedTarget as Node | null)) clearDrop();
  });
  panel.addEventListener("drop", (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    clearDrop();
    const { path } = dropFolder(event);
    const items = [...(event.dataTransfer?.items ?? [])];
    const wholeFolders = items.some((item) => item.kind === "file" && item.webkitGetAsEntry?.()?.isDirectory);
    const chosen = [...(event.dataTransfer?.files ?? [])].filter((file, index) => !(items[index]?.webkitGetAsEntry?.()?.isDirectory));
    if (chosen.length === 0) {
      say(wholeFolders ? "Folders cannot be uploaded yet. Drop the files in them, or use a terminal." : "Nothing to upload.");
      return;
    }
    void upload(path, chosen).then(() => {
      if (wholeFolders) say("Folders cannot be uploaded yet; the files that were dropped were.");
    });
  });

  /* ── the bar ────────────────────────────────────────────────────────── */

  function drawCrumbs() {
    el.crumbHost.replaceChildren();
    const make = (label: string, target: string, current: boolean) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "files__crumb mono";
      button.textContent = label;
      if (current) button.setAttribute("aria-current", "page");
      else button.addEventListener("click", () => void setRoot(target));
      return button;
    };
    const parts = crumbs(folder);
    el.crumbHost.append(make("~", "", parts.length === 0));
    parts.forEach((part, index) => {
      const sep = document.createElement("span");
      sep.className = "files__sep";
      sep.textContent = "/";
      sep.setAttribute("aria-hidden", "true");
      el.crumbHost.append(sep, make(part.name, part.path, index === parts.length - 1));
    });
    el.up.disabled = folder === "";
    if (paneTitle) paneTitle.textContent = folder ? baseName(folder) : "Files";
    if (paneMeta) paneMeta.textContent = fullPath(folder);
  }

  /* ── the tree ───────────────────────────────────────────────────────── */

  function row(entry: Entry, target: string, depth: number): HTMLLIElement {
    const item = document.createElement("li");
    if (entry.kind === "dir" || entry.kind === "file") {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "files__row";
      button.style.setProperty("--d", String(depth));
      button.setAttribute("data-files-path", target);
      const open = entry.kind === "dir" && expanded.has(target);
      if (entry.kind === "dir") button.setAttribute("aria-expanded", open ? "true" : "false");
      else if (target === shown) button.setAttribute("aria-current", "true");
      const mark = icon(entry.kind === "dir" ? (open ? "folder-open" : "folder") : "file");
      const name = document.createElement("span");
      name.className = "files__name";
      name.textContent = entry.name;
      const size = document.createElement("span");
      size.className = "files__size mono";
      size.textContent = entry.kind === "file" ? formatSize(entry.size) : "";
      button.append(mark, name, size);
      button.addEventListener("click", () => void (entry.kind === "dir" ? toggle(target) : view(target)));
      button.addEventListener("dblclick", () => {
        if (entry.kind === "dir") void setRoot(target);
      });
      button.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        /* From the keyboard (the menu key) the event has no pointer position: use the row's corner. */
        const box = button.getBoundingClientRect();
        const fromKeyboard = event.clientX === 0 && event.clientY === 0;
        openMenu(entry, target, fromKeyboard ? box.left + 16 : event.clientX, fromKeyboard ? box.bottom : event.clientY);
      });
      item.append(button);
    } else {
      /* A link that leaves the home folder, a socket, a device: named, not openable. */
      const still = document.createElement("div");
      still.className = "files__row files__row--still";
      still.style.setProperty("--d", String(depth));
      const name = document.createElement("span");
      name.className = "files__name";
      name.textContent = entry.name;
      const size = document.createElement("span");
      size.className = "files__size mono";
      size.textContent = entry.kind === "link" ? "link" : "";
      still.append(icon("file"), name, size);
      item.append(still);
    }
    return item;
  }

  /** The rows for one folder, and, under each folder that is open, its own list. */
  function branch(path: string, depth: number): HTMLElement[] {
    const found = listings.get(path);
    if (!found) return [];
    const items: HTMLElement[] = [];
    for (const entry of sortEntries(visible(found.entries), sortKey)) {
      const target = joinPath(path, entry.name);
      const item = row(entry, target, depth);
      if (entry.kind === "dir" && expanded.has(target)) {
        const inner = listings.get(target);
        const sub = document.createElement("ul");
        sub.className = "files__sub";
        if (!inner) {
          const wait = document.createElement("li");
          wait.className = "files__note";
          wait.style.setProperty("--d", String(depth + 1));
          wait.textContent = "Loading…";
          sub.append(wait);
        } else if (visible(inner.entries).length === 0) {
          const none = document.createElement("li");
          none.className = "files__note";
          none.style.setProperty("--d", String(depth + 1));
          none.textContent = "Empty";
          sub.append(none);
        } else {
          sub.append(...branch(target, depth + 1));
          if (inner.truncated) {
            const more = document.createElement("li");
            more.className = "files__note";
            more.style.setProperty("--d", String(depth + 1));
            more.textContent = "More entries are not shown";
            sub.append(more);
          }
        }
        item.append(sub);
      }
      items.push(item);
    }
    return items;
  }

  function drawTree() {
    closeMenu();
    /* A sort, a rename, a delete or Refresh while searching: the results are found again, from folders already read where they are. */
    if (query !== "") return void search();
    el.list.replaceChildren(...branch(folder, 0));
    const top = listings.get(folder);
    if (!top) return;
    const count = visible(top.entries).length;
    /* Quiet when there is something to see: the list says it. An empty folder gets one line on what to do. */
    if (count === 0) say("Empty. Drop files here or press New.");
    else say(top.truncated ? `Showing the first ${count} entries.` : "");
  }

  /** The rows for what was found: the entry's own row, with the folder it is in under its name. */
  function drawHits(hits: readonly Hit[]) {
    el.list.replaceChildren(
      ...sortHits(hits, query).map(({ entry, path }) => {
        const item = row(entry, path, 0);
        const place = document.createElement("span");
        place.className = "files__place mono";
        const parent = parentOf(path);
        const from = folder && parent.startsWith(`${folder}/`) ? parent.slice(folder.length + 1) : parent === folder ? "" : parent;
        place.textContent = from ? `${from}/` : "this folder";
        item.querySelector(".files__name")?.append(place);
        /* In the results a folder is a place to go, so one press goes there instead of opening it in the list. */
        const button = item.querySelector<HTMLButtonElement>("button");
        if (entry.kind === "dir" && button) button.removeAttribute("aria-expanded");
        return item;
      }),
    );
  }

  /** Look for the words in the box, from the folder the tree starts at. */
  async function search() {
    const mine = ++searchTicket;
    ticket += 1;
    const words = query;
    let drawnAt = 0;
    say("Searching…");
    const end = await searchTree({
      root: folder,
      query: words,
      hidden: showHidden,
      cancelled: () => mine !== searchTicket,
      list: async (path): Promise<Listing | null | string> => {
        const known = listings.get(path);
        if (known) return known;
        const { status: code, body } = await ask(computerId, "files", path);
        if (body.ok && body.entries) {
          const found = { entries: body.entries, truncated: body.truncated === true };
          listings.set(path, found);
          return found;
        }
        /* One folder that is gone or closed to this account is passed over; anything else would fail for the next one too. */
        return ["not_found", "denied", "outside", "not_a_directory"].includes(body.error ?? "") ? null : explain(code, body.error);
      },
      progress: (hits, folders) => {
        if (mine !== searchTicket || Date.now() - drawnAt < 200) return;
        drawnAt = Date.now();
        drawHits(hits);
        say(`Searching… ${folders} ${folders === 1 ? "folder" : "folders"}, ${hits.length} found`);
      },
    });
    if (mine !== searchTicket) return;
    drawHits(end.hits);
    say(searchLine(end, words));
  }

  /** Empty the box and hide it. The caller draws what comes next. */
  function endSearch() {
    query = "";
    searchTicket += 1;
    if (findBox) findBox.value = "";
    if (findRow) findRow.hidden = true;
    findButton?.setAttribute("aria-expanded", "false");
  }

  /** Read one folder into the tree. False, with the reason said, when it could not be read. */
  async function load(path: string): Promise<boolean> {
    const { status: code, body } = await ask(computerId, "files", path);
    if (!body.ok || !body.entries) {
      say(explain(code, body.error));
      return false;
    }
    listings.set(path, { entries: body.entries, truncated: body.truncated === true });
    return true;
  }

  /** Make a folder the top of the tree. */
  async function setRoot(path: string) {
    const mine = ++ticket;
    say("Loading…");
    const ok = await load(path);
    if (mine !== ticket) return;
    if (!ok) {
      if (!listings.has(folder)) el.list.replaceChildren();
      return;
    }
    folder = path;
    /* Going somewhere ends a search: the person has chosen what to look at. */
    endSearch();
    drawCrumbs();
    drawTree();
  }

  /** Open a folder where it is, or close it. */
  async function toggle(path: string) {
    if (query !== "") return setRoot(path);
    if (expanded.has(path)) {
      expanded.delete(path);
      drawTree();
      return;
    }
    expanded.add(path);
    const mine = ++ticket;
    if (listings.has(path)) {
      drawTree();
    } else {
      drawTree();
      say("Loading…");
      const ok = await load(path);
      if (mine !== ticket) return;
      if (!ok) expanded.delete(path);
    }
    drawTree();
  }

  /** Read the root again, and every folder that is open. */
  async function reload() {
    const mine = ++ticket;
    say("Loading…");
    listings.clear();
    if (!(await load(folder))) {
      el.list.replaceChildren();
      return;
    }
    for (const path of [...expanded]) {
      if (mine !== ticket) return;
      if (!(await load(path))) expanded.delete(path);
    }
    if (mine !== ticket) return;
    drawCrumbs();
    drawTree();
  }

  /* ── the file pane ──────────────────────────────────────────────────── */

  function drawCode(text: string, path: string) {
    drawCodeInto(el.code, text, path);
  }

  /** Mark the row of the file now shown, and put the pane on the screen beside the tree. */
  function showPane(path: string) {
    for (const found of el.list.querySelectorAll<HTMLElement>("[data-files-path]")) {
      if (found.dataset.filesPath === path) found.setAttribute("aria-current", "true");
      else found.removeAttribute("aria-current");
    }
    document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "file" } }));
    say(`${path}`);
  }

  /** What the file pane shows for text. */
  function showText(path: string, text: string, size: number | null) {
    shown = path;
    shownText = text;
    shownBytes = null;
    releasePdf();
    el.title.textContent = baseName(path);
    el.title.title = fullPath(path);
    el.meta.textContent = `${formatSize(size)} · read-only`;
    el.media.replaceChildren();
    el.media.hidden = true;
    el.copyBody.hidden = false;
    drawCode(text, path);
    syncPreview(path, text);
  }

  /** The address a drawn PDF lives at; given back when the pane shows something else, so a large file is not kept in memory. */
  let pdfUrl: string | null = null;
  function releasePdf() {
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    pdfUrl = null;
  }

  /** What the file pane shows for anything else: an image drawn as an image, or a card that says what it is and offers Download. */
  function showMedia(path: string, answer: Answer) {
    const bytes = typeof answer.data === "string" ? bytesFromBase64(answer.data) : null;
    if (!bytes) {
      say("The computer sent that file in a form this page cannot read.");
      return;
    }
    shown = path;
    shownText = "";
    shownBytes = bytes;
    releasePdf();
    el.title.textContent = baseName(path);
    el.title.title = fullPath(path);
    const size = answer.size ?? bytes.length;
    const image = answer.kind === "image" && isShownImage(answer.mime);
    el.meta.textContent = `${formatSize(size)} · ${image ? "image" : answer.kind === "pdf" ? "PDF" : "not text"} · read-only`;
    syncPreview(path, "");
    el.code.replaceChildren();
    el.code.hidden = true;
    el.copyBody.hidden = true;
    el.media.hidden = false;
    if (image) {
      const picture = document.createElement("img");
      picture.className = "fileview__image";
      picture.alt = baseName(path);
      picture.decoding = "async";
      picture.src = `data:${answer.mime};base64,${answer.data}`;
      /* A picture the browser cannot decode (a damaged file) is said so, not left as an empty box. */
      picture.addEventListener("error", () => {
        const note = document.createElement("p");
        note.className = "fileview__note";
        note.textContent = "This image could not be drawn. Download saves it.";
        el.media.replaceChildren(note);
      });
      el.media.replaceChildren(picture);
    } else if (answer.kind === "pdf" && navigator.pdfViewerEnabled !== false) {
      /* The browser's own viewer, in a frame, from bytes this page already holds. The type is set here, never taken from the machine,
         and the machine's answer was only called a PDF because the file starts with the PDF signature. */
      pdfUrl = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const frame = document.createElement("iframe");
      frame.className = "fileview__pdf";
      frame.title = baseName(path);
      frame.src = pdfUrl;
      el.media.replaceChildren(frame);
    } else {
      const card = document.createElement("div");
      card.className = "fileview__card";
      const head = document.createElement("p");
      head.className = "fileview__card-title";
      head.textContent = answer.kind === "pdf" ? "A PDF" : "Not a text file";
      const line = document.createElement("p");
      line.className = "fileview__note";
      line.textContent = answer.kind === "pdf" ? "This browser does not show PDFs here. Download saves it to open on your own computer." : "This kind of file cannot be read as text. Download saves it.";
      card.append(head, line);
      el.media.replaceChildren(card);
    }
    showPane(path);
  }

  async function view(path: string) {
    const mine = ++fileTicket;
    say("Loading…");
    /* An image or a PDF is asked for as what it is; anything else is read as text first, and a file that turns out not to be
       text (or is too big for that) is asked for as bytes, so it is named and can be saved. */
    if (mediaKindOf(path)) {
      const media = await ask(computerId, "media", path);
      if (mine !== fileTicket) return;
      if (media.body.ok) return showMedia(path, media.body);
      say(media.status === 501 || media.body.error === "unsupported" ? explain(501, "unsupported_media") : explain(media.status, media.body.error));
      return;
    }
    const { status: code, body } = await ask(computerId, "file", path);
    if (mine !== fileTicket) return;
    if (!body.ok && (body.error === "binary" || body.error === "too_large")) {
      const media = await ask(computerId, "media", path);
      if (mine !== fileTicket) return;
      if (media.body.ok) return showMedia(path, media.body);
      say(media.status === 501 || media.body.error === "unsupported" ? explain(code, body.error) : explain(media.status, media.body.error));
      return;
    }
    if (!body.ok || typeof body.text !== "string") {
      say(explain(code, body.error));
      return;
    }
    showText(path, body.text, body.size ?? null);
    showPane(path);
  }

  el.copy.addEventListener("click", () => void (shown && copyText(fullPath(shown), "Path copied")));
  el.copyBody.addEventListener("click", () => void (shown && copyText(shownText, "Text copied")));
  el.save.addEventListener("click", () => void (shown && download(shown)));
  /* Sort, hidden files and Refresh sit behind the bar's options button, so the bar keeps to Up, the path and New. */
  const optsButton = panel.querySelector<HTMLButtonElement>("[data-files-opts]");
  const optsMenu = panel.querySelector<HTMLElement>("[data-files-opts-menu]");
  const setOpts = (open: boolean) => {
    if (!optsButton || !optsMenu) return;
    optsMenu.hidden = !open;
    optsButton.setAttribute("aria-expanded", String(open));
  };
  optsButton?.addEventListener("click", () => setOpts(Boolean(optsMenu?.hidden)));
  document.addEventListener("pointerdown", (event) => {
    if (optsMenu && !optsMenu.hidden && !(event.target instanceof Node && optsButton?.parentElement?.contains(event.target))) setOpts(false);
  });
  optsMenu?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    setOpts(false);
    optsButton?.focus();
  });
  findButton?.addEventListener("click", () => {
    if (!findRow || !findBox) return;
    if (findRow.hidden) {
      findRow.hidden = false;
      findButton.setAttribute("aria-expanded", "true");
      findBox.focus();
      return;
    }
    endSearch();
    drawTree();
  });
  let typing: ReturnType<typeof setTimeout> | undefined;
  findBox?.addEventListener("input", () => {
    clearTimeout(typing);
    /* A moment after the last key, so each letter does not start a walk of its own. */
    typing = setTimeout(() => {
      const next = findBox.value.trim();
      if (next === query) return;
      query = next;
      searchTicket += 1;
      drawTree();
    }, 250);
  });
  findBox?.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      clearTimeout(typing);
      endSearch();
      drawTree();
      findButton?.focus();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      el.list.querySelector<HTMLElement>("button")?.focus();
    }
  });
  el.refresh.addEventListener("click", () => {
    setOpts(false);
    void reload();
  });
  el.hidden.addEventListener("click", () => {
    showHidden = !showHidden;
    el.hidden.setAttribute("aria-pressed", showHidden ? "true" : "false");
    try {
      localStorage.setItem("cubs.files.hidden", showHidden ? "1" : "0");
    } catch {
      /* The choice is just not remembered. */
    }
    drawTree();
  });
  el.up.addEventListener("click", () => void (folder && setRoot(parentOf(folder))));
  el.sort.addEventListener("change", () => {
    sortKey = el.sort.value === "modified" ? "modified" : "name";
    try {
      localStorage.setItem("cubs.files.sort", sortKey);
    } catch {
      /* The order is just not remembered. */
    }
    drawTree();
  });

  /* The listing is read when the view is first shown, not when the page loads: most visits never look at it. */
  let started = false;
  const start = () => {
    if (started || section.hidden) return;
    started = true;
    void setRoot("");
  };
  new MutationObserver(start).observe(section, { attributes: true, attributeFilter: ["hidden"] });
  start();

  /* A repo in the sidebar asks for the tree to start from its folder. */
  document.addEventListener("cubs:browse", (event) => {
    const path = (event as CustomEvent<{ path?: unknown }>).detail?.path;
    if (typeof path !== "string" || path.length > 300 || path.split("/").some((part) => part === ".." || part === ".")) return;
    started = true;
    void setRoot(path.split("/").filter(Boolean).join("/"));
    document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "files" } }));
  });

  /* A repo cloned, made or removed changes ~/repos: the tree shows it without a Refresh. The sidebar sends its list on
     every redraw, so only a different list reloads. */
  let repos: string | null = null;
  document.addEventListener("cubs:repos-list", (event) => {
    const names = ((event as CustomEvent<{ names?: string[] }>).detail?.names ?? []).join("\n");
    const changed = repos !== null && names !== repos;
    repos = names;
    if (changed && started) void reload();
  });
}
