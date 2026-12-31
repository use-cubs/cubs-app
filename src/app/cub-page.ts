/**
 * The page of a cub (/raise/<slug>/): its room, what it is doing, and feeding it.
 *
 * The lists are drawn by the server alone. When something in them changed, the page is fetched again and the parts marked data-rc-part
 * are put in place of the old ones, so there is one template for each.
 */
import type { CubPage } from "../lib/raise/run.ts";
import type { Basket } from "../lib/raise/raise.ts";
import { copyText } from "./clipboard.ts";
import { CubHome } from "./cub-home.ts";
import { atTime, doing, FOODS } from "./cub-words.ts";
import type { Food } from "./cub-room.ts";
import { ExactPay } from "./exact-pay.ts";
import { clock } from "./race-core.ts";

const root = document.querySelector<HTMLElement>("[data-rc]")!, at = <T extends HTMLElement>(name: string): T => root.querySelector<T>(`[data-rc-${name}]`)!;
let page = JSON.parse(root.dataset.rc!) as CubPage;
const api = `/api/raise/${page.slug}`, home = new CubHome(at("home"), page);

async function ask<T>(path: string, method = "GET", body?: unknown): Promise<{ data: T | null; message: string }> {
  const response = await fetch(path, { method, credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }).catch(() => null);
  const json = (await response?.json().catch(() => null)) as { data?: T; error?: { message?: string } } | null;
  return { data: json?.data ?? null, message: json?.error?.message ?? "That did not work. Try again." };
}

/* ── what it is doing ───────────────────────────────────────────────── */

const now = at("now"), lamp = at("lamp"), timer = at("clock");
function draw(): void {
  const line = doing(page.name, page.state, page.step, atTime);
  if (now.textContent !== line) now.textContent = line;
  lamp.dataset.state = page.state.is === "making" ? "on" : "wait";
  timer.textContent = page.state.is === "making" ? clock(Date.now() - page.state.since) : "";
}
setInterval(draw, 1000);
draw();

/** When it was made, or when somebody fed it, in the reader's own words for a day. */
function dates(within: ParentNode): void {
  for (const time of within.querySelectorAll<HTMLTimeElement>("time[data-at]")) {
    const ms = Number(time.dataset.at), minutes = Math.round((Date.now() - ms) / 60_000);
    time.textContent = minutes < 1 ? "just now" : minutes < 60 ? `${minutes} min ago` : minutes < 24 * 60 ? `${Math.round(minutes / 60)} h ago` : new Date(ms).toLocaleDateString([], { day: "numeric", month: "short" });
  }
}
dates(root);

/* ── keeping up ─────────────────────────────────────────────────────── */

const stampOf = ({ made, name, loves, notes, fed, things, pantry }: CubPage): string => JSON.stringify([made, name, loves, notes, fed.meals, things.map((thing) => [thing.n, thing.version]), pantry]);
async function refresh(): Promise<void> {
  const response = await fetch(location.pathname + location.search, { credentials: "same-origin", cache: "no-store" }).catch(() => null);
  if (!response?.ok) return;
  const fresh = new DOMParser().parseFromString(await response.text(), "text/html");
  for (const part of root.querySelectorAll<HTMLElement>("[data-rc-part]")) {
    const other = fresh.querySelector<HTMLElement>(`[data-rc-part="${part.dataset.rcPart}"]`);
    if (!other || part.contains(document.activeElement)) continue;
    dates(other);
    if (other.innerHTML !== part.innerHTML) part.replaceWith(document.adoptNode(other));
  }
}
async function poll(): Promise<void> {
  const { data } = await ask<CubPage>(api);
  if (!data) return;
  const changed = stampOf(data) !== stampOf(page);
  page = data;
  home.show(page);
  draw();
  stock();
  if (changed) await refresh();
}
void (async () => {
  for (;;) {
    await new Promise((done) => setTimeout(done, page.state.is === "making" || page.state.is === "soon" ? 4000 : 12_000));
    if (document.visibilityState === "visible") await poll();
  }
})();
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void poll(); });

/* ── feeding it ─────────────────────────────────────────────────────── */

const form = root.querySelector<HTMLFormElement>("[data-rc-form]");
/** How much of each is waiting, and which baskets still fit. */
function stock(): void {
  for (const count of root.querySelectorAll<HTMLElement>("[data-rc-has]")) {
    const many = page.pantry[count.dataset.rcHas as Food] ?? 0;
    count.textContent = many > 0 ? `${many} in the pantry` : "";
  }
  if (!form) return;
  for (const box of form.querySelectorAll<HTMLInputElement>('input[name="meals"]')) box.disabled = Number(box.value) > page.room;
  const chosen = form.querySelector<HTMLInputElement>('input[name="meals"]:checked');
  if (!chosen || chosen.disabled) form.querySelector<HTMLInputElement>('input[name="meals"]:not(:disabled)')?.click();
  at<HTMLButtonElement>("go").disabled = page.room === 0;
  if (page.room === 0) at("hint").textContent = `The pantry of ${page.name} is full. Come back when it has eaten some.`;
}
if (form) {
  const go = at<HTMLButtonElement>("go"), hint = at("hint"), chosen = () => { const picked = new FormData(form); return { food: picked.get("food") as Food, meals: Number(picked.get("meals")) }; };
  const label = (): void => { const { food, meals } = chosen(); if (FOODS[food]) go.textContent = `Feed it ${FOODS[food].name.toLowerCase()}${meals > 1 ? `, ${meals} times` : ""}`; };
  const payment = new ExactPay<Basket>(document.querySelector<HTMLDialogElement>("#rc-pay")!, async (id) => (await ask<Basket>(`${api}/orders?id=${id}`)).data, (order) =>
    order.status === "done" ? `${order.meals === 1 ? "A meal" : `${order.meals} meals`} of ${FOODS[order.food].name.toLowerCase()} ${order.meals === 1 ? "is" : "are"} in the pantry of ${page.name}. It eats what it is given before anything it finds.` : null);
  form.addEventListener("change", label);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    go.disabled = true;
    hint.textContent = "Reading the price…";
    const got = await ask<Basket>(`${api}/orders`, "POST", chosen());
    go.disabled = false;
    hint.textContent = got.data ? "" : got.message;
    if (!got.data || !(await payment.take(got.data))) return;
    home.glad(5000);
    await poll();
  });
  stock();
  label();
}

/* ── sharing it ─────────────────────────────────────────────────────── */

const copy = at<HTMLButtonElement>("copy");
copy.addEventListener("click", async () => {
  copy.textContent = await copyText(location.origin + location.pathname).then(() => "Copied", () => "Copy failed");
  setTimeout(() => { copy.textContent = "Copy link"; }, 1600);
});
