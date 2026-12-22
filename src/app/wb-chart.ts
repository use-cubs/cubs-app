/** Two small charts for the Usage page: a line of percentages over time, and one bar a day. Drawn as SVG, no library. */
import { el } from "./wb-core.ts";

const NS = "http://www.w3.org/2000/svg";
const MARK = "var(--wb-mark)", CARD = "var(--a-card)", GRID = "var(--a-line)", SOFT = "var(--color-ink-soft)";

function shape(tag: string, attributes: Record<string, string | number>, text?: string): SVGElement {
  const node = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Shows `value` over `label` beside a point, inside the chart's own card. */
function tooltip(card: HTMLElement): { show(svg: SVGElement, x: number, width: number, value: string, label: string): void; hide(): void } {
  const tip = el("div", "wb-tip");
  tip.hidden = true;
  card.append(tip);
  return {
    show(svg, x, width, value, label) {
      tip.replaceChildren(el("b", "", value), label);
      tip.hidden = false;
      const at = svg.getBoundingClientRect(), home = card.getBoundingClientRect();
      const left = at.left - home.left + (x / width) * at.width;
      tip.style.top = `${at.top - home.top}px`;
      tip.style.left = `${Math.max(4, Math.min(home.width - tip.offsetWidth - 4, left > home.width / 2 ? left - tip.offsetWidth - 10 : left + 10))}px`;
    },
    hide: () => void (tip.hidden = true),
  };
}

export interface Point { at: number; value: number | null }

/** A percentage over time. The line breaks where there is no reading, which is when the computer was off. */
export function lineChart(card: HTMLElement, points: Point[], from: number, to: number, gap: number, when: (at: number) => string, name: string): SVGElement {
  const W = 280, H = 110, LEFT = 4, RIGHT = 272, TOP = 8, BASE = 88;
  const x = (at: number) => LEFT + ((at - from) / (to - from)) * (RIGHT - LEFT);
  const y = (value: number) => BASE - (value / 100) * (BASE - TOP);
  const known = points.filter((point): point is { at: number; value: number } => point.value !== null && point.at >= from);
  const last = known.at(-1);
  const svg = shape("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", tabindex: 0, "aria-label": last ? `${name}: ${last.value}% at ${when(last.at)}. Use the arrow keys to read other times.` : `${name}: no readings yet.` });
  for (const level of [0, 50, 100]) svg.append(shape("line", { x1: LEFT, x2: RIGHT, y1: y(level), y2: y(level), stroke: GRID, "stroke-width": 1, "vector-effect": "non-scaling-stroke" }));
  svg.append(shape("text", { x: LEFT, y: TOP + 11 }, "100%"), shape("text", { x: LEFT, y: H - 6 }, when(from)), shape("text", { x: RIGHT, y: H - 6, "text-anchor": "end" }, "Now"));

  const runs: { at: number; value: number }[][] = [];
  for (const point of known) {
    const run = runs.at(-1);
    if (run && point.at - run.at(-1)!.at <= gap) run.push(point);
    else runs.push([point]);
  }
  for (const run of runs) {
    const line = run.map((point, i) => `${i === 0 ? "M" : "L"}${x(point.at).toFixed(1)} ${y(point.value).toFixed(1)}`).join("");
    if (run.length > 1) svg.append(shape("path", { d: `${line}L${x(run.at(-1)!.at).toFixed(1)} ${BASE}L${x(run[0]!.at).toFixed(1)} ${BASE}Z`, fill: MARK, "fill-opacity": 0.1 }));
    svg.append(shape("path", { d: run.length > 1 ? line : `${line}h0.01`, fill: "none", stroke: MARK, "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke" }));
  }
  const dot = shape("circle", { r: 4, fill: MARK, stroke: CARD, "stroke-width": 2 });
  const hair = shape("line", { y1: TOP, y2: BASE, stroke: SOFT, "stroke-width": 1, "vector-effect": "non-scaling-stroke", visibility: "hidden" });
  const rest = () => {
    if (!last) return dot.setAttribute("visibility", "hidden");
    dot.setAttribute("cx", String(x(last.at)));
    dot.setAttribute("cy", String(y(last.value)));
  };
  rest();
  svg.append(hair, dot);
  if (!last) return svg;

  const tip = tooltip(card);
  let on = known.length - 1;
  const read = (index: number) => {
    on = Math.max(0, Math.min(known.length - 1, index));
    const point = known[on]!;
    const px = x(point.at);
    hair.setAttribute("x1", String(px));
    hair.setAttribute("x2", String(px));
    hair.setAttribute("visibility", "visible");
    dot.setAttribute("cx", String(px));
    dot.setAttribute("cy", String(y(point.value)));
    tip.show(svg, px, W, `${point.value}%`, when(point.at));
  };
  const leave = () => {
    hair.setAttribute("visibility", "hidden");
    tip.hide();
    rest();
  };
  svg.addEventListener("pointermove", (event) => {
    const box = svg.getBoundingClientRect();
    const at = from + ((((event as PointerEvent).clientX - box.left) / box.width) * W - LEFT) / (RIGHT - LEFT) * (to - from);
    let best = 0;
    for (const [i, point] of known.entries()) if (Math.abs(point.at - at) < Math.abs(known[best]!.at - at)) best = i;
    read(best);
  });
  svg.addEventListener("pointerleave", leave);
  svg.addEventListener("focus", () => read(on));
  svg.addEventListener("blur", leave);
  svg.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[(event as KeyboardEvent).key];
    if (!step) return;
    event.preventDefault();
    read(on + step);
  });
  return svg;
}

/** The next round amount at or above `value`, for the top of the axis. */
export function roundUp(value: number): number {
  if (value <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 2.5, 5, 10].find((step) => step * unit >= value * 0.999999) ?? 10) * unit;
}

export interface Day { label: string; value: number; tip: string }

/** One bar a day, with the daily limit as a dashed line when there is one. */
export function barChart(card: HTMLElement, days: Day[], limit: number | null, money: (value: number) => string, width: number): SVGElement {
  const W = Math.max(280, width), H = 190, LEFT = 46, TOP = 18, BASE = 162;
  const top = roundUp(Math.max(...days.map((day) => day.value), limit ?? 0));
  const y = (value: number) => BASE - (value / top) * (BASE - TOP);
  const band = (W - LEFT) / days.length, bar = Math.min(24, band * 0.62);
  const svg = shape("svg", { viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": "What you spent each day" });
  for (const level of [0, top / 2, top]) svg.append(shape("line", { x1: LEFT, x2: W, y1: y(level), y2: y(level), stroke: GRID, "stroke-width": 1 }), shape("text", { x: LEFT - 8, y: y(level) + 3, "text-anchor": "end" }, money(level)));
  const tip = tooltip(card);
  /* Every other day is named when there is no room for all of them, counted from today. */
  const every = band < 42 ? Math.ceil(42 / band) : 1;
  for (const [i, day] of days.entries()) {
    const middle = LEFT + band * (i + 0.5), left = middle - bar / 2, height = BASE - y(day.value);
    const mark = shape("g", { tabindex: 0, role: "img", "aria-label": `${day.label}: ${day.tip}` });
    mark.append(shape("rect", { x: LEFT + band * i, y: TOP, width: band, height: BASE - TOP, fill: "transparent" }));
    const r = Math.min(4, height);
    if (height > 0.4) mark.append(shape("path", { d: `M${left} ${BASE}V${BASE - height + r}q0 ${-r} ${r} ${-r}H${left + bar - r}q${r} 0 ${r} ${r}V${BASE}Z`, fill: MARK }));
    const show = () => tip.show(svg, middle, W, day.tip, day.label);
    mark.addEventListener("pointerenter", show);
    mark.addEventListener("focus", show);
    mark.addEventListener("pointerleave", tip.hide);
    mark.addEventListener("blur", tip.hide);
    svg.append(mark);
    if ((days.length - 1 - i) % every === 0) svg.append(shape("text", { x: middle, y: H - 10, "text-anchor": "middle" }, day.label));
  }
  if (limit !== null) svg.append(shape("line", { x1: LEFT, x2: W, y1: y(limit), y2: y(limit), stroke: SOFT, "stroke-width": 1.5, "stroke-dasharray": "6 4", "pointer-events": "none" }), shape("text", { x: W, y: y(limit) - 5, "text-anchor": "end" }, `Daily limit ${money(limit)}`));
  return svg;
}
