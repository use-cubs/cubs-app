/** What the six workbench pages (wb-*.ts) share: drawing with textContent, calling the server, and loading on first view. */
import { copyText } from "./clipboard.ts";

export type Answer<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

/** An element with its class, text and children. Text is always set as text, never parsed. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", ...content: (Node | string | null)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...content.filter((part): part is Node | string => part !== null));
  return node;
}

export function button(label: string, className: string, run: (self: HTMLButtonElement) => void): HTMLButtonElement {
  const node = el("button", `wb-btn ${className}`.trim(), label);
  node.type = "button";
  node.addEventListener("click", () => run(node));
  return node;
}

export async function call<T>(path: string, method = "GET", body?: unknown): Promise<Answer<T>> {
  try {
    const response = await fetch(path, { method, credentials: "same-origin", ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
    return (await response.json()) as Answer<T>;
  } catch {
    return { ok: false, error: { code: "offline", message: "Could not reach Cubs. Check your connection and try again." } };
  }
}

export function say(node: HTMLElement, text: string, tone: "" | "bad" = ""): void {
  node.textContent = text;
  if (tone) node.dataset.tone = tone;
  else delete node.dataset.tone;
}

/** Disable a button and say what it is doing until `work` is done, so nothing is pressed twice. */
export async function busy<T>(node: HTMLButtonElement, label: string, work: () => Promise<T>): Promise<T> {
  const before = node.textContent ?? "";
  node.disabled = true;
  node.textContent = label;
  try {
    return await work();
  } finally {
    node.disabled = false;
    node.textContent = before;
  }
}

/** A value with a Copy button beside it. */
export function copyRow(value: string, shown = value): HTMLElement {
  const text = el("code", "", shown);
  const go = el("button", "", "Copy");
  go.type = "button";
  go.setAttribute("aria-label", `Copy ${shown}`);
  go.addEventListener("click", async () => {
    go.textContent = await copyText(value).then(() => "Copied", () => "Select it");
    setTimeout(() => (go.textContent = "Copy"), 1800);
  });
  return el("div", "wb-copy", text, go);
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** `just now`, `5 minutes ago`, `3 hours ago`, else the day. */
export const ago = (at: string | number) => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60_000));
  if (minutes < 60) return minutes < 2 ? "just now" : `${minutes} minutes ago`;
  if (minutes < 48 * 60) return plural(Math.round(minutes / 60), "hour") + " ago";
  return `on ${new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
};

export function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024, unit = 0;
  while (value >= 1024 && unit < 2) { value /= 1024; unit += 1; }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

export interface Page {
  root: HTMLElement;
  id: string;
  running: boolean;
  note(text: string, tone?: "" | "bad"): void;
}

/** Find a page and run `load` the first time it is on screen, then each time it is opened again. */
export function page(name: string, start: (page: Page) => { load(): void }): void {
  const root = document.querySelector<HTMLElement>(`[data-wb="${name}"]`);
  if (!root) return;
  const line = root.querySelector<HTMLElement>("[data-wb-note]")!;
  const { load } = start({
    root,
    id: root.dataset.id ?? "",
    running: root.dataset.running === "1",
    note(text, tone = "") {
      say(line, text, tone);
      line.hidden = text === "";
    },
  });
  document.addEventListener("cubs:view", (event) => {
    if ((event as CustomEvent<string>).detail === name) load();
  });
  if (!root.hidden) load();
}
