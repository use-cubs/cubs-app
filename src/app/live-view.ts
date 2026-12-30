/**
 * Draws a terminal that is being watched (src/lib/workbench/live.ts): in the app before going live, and on /live/<id>/.
 * Everything arrives as text and colours and is set as text, so nothing a program prints can become part of the page.
 */
import type { Run, Step } from "../lib/workbench/live-screen.ts";

const BOLD = 1, DIM = 2, ITALIC = 4, UNDERLINE = 8, REVERSE = 16, STRIKE = 32;
const SIXTEEN = ["#2b2928", "#e88376", "#74bf86", "#d3a84a", "#7fa8f2", "#c78fdb", "#4fbcc4", "#cfcac5", "#7d7772", "#f5a89d", "#9ad7a8", "#e8c676", "#a7c4fa", "#dcb1ea", "#82d6dc", "#f4f1ee"];
const LEVEL = [0, 95, 135, 175, 215, 255];

function colour(value: number | string): string {
  if (typeof value === "string") return /^#[0-9a-f]{6}$/.test(value) ? value : "";
  if (value < 0) return "";
  if (value < 16) return SIXTEEN[value]!;
  if (value >= 232) { const grey = 8 + (value - 232) * 10; return `rgb(${grey} ${grey} ${grey})`; }
  const n = value - 16;
  return `rgb(${LEVEL[Math.floor(n / 36)]} ${LEVEL[Math.floor(n / 6) % 6]} ${LEVEL[n % 6]})`;
}

/* Letters the site's own fixed-width font has at exactly one column. Anything else gets a box of its own, so that a symbol
   from another font cannot push the rest of the line out of place. */
const PLAIN = /[ -~\u00a0-\u024f\u2500-\u259f]+/g;
const parts = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const WIDE = /^(?:[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60]|\p{Emoji_Presentation}|.\ufe0f)/u;

function fill(node: HTMLElement, text: string): void {
  let from = 0;
  const boxed = (odd: string): void => {
    for (const { segment } of parts.segment(odd)) {
      const box = document.createElement("span");
      box.className = WIDE.test(segment) ? "lv-odd lv-odd--wide" : "lv-odd";
      box.textContent = segment;
      node.append(box);
    }
  };
  for (const plain of text.matchAll(PLAIN)) {
    boxed(text.slice(from, plain.index));
    node.append(plain[0]);
    from = plain.index + plain[0].length;
  }
  boxed(text.slice(from));
}

/* A picture in a terminal is rows of half blocks, two pixels to a letter. The letters of a font leave gaps between the rows, so
   a stretch of them is painted: the upper pixels in one layer, the lower ones in another. */
const PIXELS = /^\u2580+$/;
function paint(runs: readonly Run[]): HTMLElement {
  const node = document.createElement("span"), upper: string[] = [], lower: string[] = [];
  let x = 0;
  for (const [text, fg = -1, bg = -1] of runs) {
    const span = `${x}ch ${(x += text.length)}ch`;
    upper.push(`${colour(fg) || "var(--lv-ink)"} ${span}`);
    lower.push(`${colour(bg) || "var(--lv-back)"} ${span}`);
  }
  node.className = "lv-pixels";
  node.style.width = `${x}ch`;
  node.style.backgroundImage = [upper, lower].map((stops) => `linear-gradient(90deg, ${stops.join(", ")})`).join(", ");
  return node;
}

function draw(row: HTMLElement, runs: readonly Run[]): void {
  const together: Run[][] = [];
  runs.forEach((run, index) => {
    if (index > 0 && PIXELS.test(run[0]) && PIXELS.test(runs[index - 1]![0])) together.at(-1)!.push(run);
    else together.push([run]);
  });
  row.replaceChildren(
    ...together.map((same) => {
      const [text, fg = -1, bg = -1, flags = 0] = same[0]!;
      if (PIXELS.test(text)) return paint(same);
      const node = document.createElement("span");
      let front = colour(fg), back = colour(bg);
      if (flags & REVERSE) [front, back] = [back || "var(--lv-back)", front || "var(--lv-ink)"];
      if (front) node.style.color = front;
      if (back) node.style.backgroundColor = back;
      if (flags & BOLD) node.style.fontWeight = "600";
      if (flags & DIM) node.style.opacity = "0.62";
      if (flags & ITALIC) node.style.fontStyle = "italic";
      if (flags & (UNDERLINE | STRIKE)) node.style.textDecoration = [flags & UNDERLINE ? "underline" : "", flags & STRIKE ? "line-through" : ""].join(" ").trim();
      fill(node, text);
      return node;
    }),
  );
}

export class LiveView {
  private readonly stage: HTMLElement;
  private readonly grid = document.createElement("div");
  private readonly cursor = document.createElement("span");
  private rows: HTMLElement[] = [];
  private cols = 80;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private waiting: Step[] = [];

  constructor(stage: HTMLElement) {
    this.stage = stage;
    this.grid.className = "lv-grid";
    this.cursor.className = "lv-cursor";
    this.grid.append(this.cursor);
    stage.replaceChildren(this.grid);
    new ResizeObserver(() => this.fit()).observe(stage);
    void document.fonts?.ready.then(() => this.fit());
  }

  /** Play a message at the pace it happened. What is left of the one before is drawn at once, so it never falls behind. */
  play(steps: readonly Step[]): void {
    for (const timer of this.timers) clearTimeout(timer);
    for (const step of this.waiting) this.apply(step);
    this.waiting = [...steps];
    this.timers = steps.map((step) =>
      setTimeout(() => {
        this.waiting = this.waiting.filter((other) => other !== step);
        this.apply(step);
      }, step.at),
    );
  }

  private apply(step: Step): void {
    if (step.size) {
      const [cols, rows] = step.size;
      this.cols = cols;
      this.rows = Array.from({ length: rows }, () => {
        const row = document.createElement("div");
        row.className = "lv-row";
        return row;
      });
      this.grid.replaceChildren(...this.rows, this.cursor);
      this.fit();
    }
    for (const [y, runs] of Object.entries(step.lines)) {
      const row = this.rows[Number(y)];
      if (row) draw(row, runs);
    }
    this.cursor.hidden = !step.on;
    this.cursor.style.translate = `${step.x}ch calc(${step.y} * var(--lv-line))`;
  }

  /** The whole width of the terminal in the room there is, down to a size that can still be read; then it scrolls. */
  private fit(): void {
    const probe = document.createElement("span");
    probe.className = "lv-probe";
    probe.textContent = "0".repeat(100);
    this.grid.append(probe);
    const one = probe.getBoundingClientRect().width / 100 / 100;
    probe.remove();
    const pad = parseFloat(getComputedStyle(this.stage).paddingLeft) * 2 || 0;
    if (one > 0 && this.stage.clientWidth > 0) this.grid.style.setProperty("--lv-size", `${Math.min(20, Math.max(6.5, (this.stage.clientWidth - pad - 1) / (this.cols * one))).toFixed(2)}px`);
  }
}
