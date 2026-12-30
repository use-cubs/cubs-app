/**
 * The page of The Den (/den/): the newest game, the live terminal, what the cubs are doing, sending an idea, and putting $CUBS behind one.
 *
 * The lists on the page are drawn by the server alone. When something in them changed, the page is fetched again and the parts
 * marked data-dn-part are put in place of the old ones, so there is one template for each.
 */
import { addr, encodeCall, fmtTokens, Wallet, walletError, word, type Provider } from "../lib/token/evm-client.ts";
import type { DenOrder } from "../lib/den/den.ts";
import type { DenView } from "../lib/den/run.ts";
import type { LiveEvent } from "../lib/workbench/live.ts";
import type { Step } from "../lib/workbench/live-screen.ts";
import { copyText } from "./clipboard.ts";
import { dropDenIdea, keepDenIdea, keptDenIdea } from "./den-idea.ts";
import { stage as gameStage, type Stage as GameStage } from "./den-stage.ts";
import { LiveView } from "./live-view.ts";

const root = document.querySelector<HTMLElement>("[data-dn]")!;
const at = <T extends HTMLElement>(name: string): T => root.querySelector<T>(`[data-dn-${name}]`)!;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

interface Answer<T> { ok: boolean; status: number; data: T | null; message: string }
async function ask<T>(path: string, method = "GET", body?: unknown): Promise<Answer<T>> {
  const response = await fetch(path, { method, credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }).catch(() => null);
  const json = (await response?.json().catch(() => null)) as { ok?: boolean; data?: T; error?: { message?: string } } | null;
  return { ok: response?.ok === true && json?.ok === true, status: response?.status ?? 0, data: json?.data ?? null, message: json?.error?.message ?? "That did not work. Try again." };
}

/* ── what they are doing ────────────────────────────────────────────── */

const cubs = root.querySelector<HTMLElement>("[data-cubs]")!, tags = [...root.querySelectorAll<HTMLElement>("[data-dn-tag]")], heads = [...cubs.querySelectorAll<HTMLElement>("[data-cub]")];
let view = JSON.parse(root.dataset.dn!) as DenView;

const two = (n: number): string => String(n).padStart(2, "0");
const clock = (ms: number): string => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? `${h}:${two(m)}` : m}:${two(s % 60)}`; };
const hour = (ms: number): string => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/**
 * The terminal knows first how far they are: its last row has the stages, with the one at hand in bold (chrome() in
 * src/lib/den/den-programs.ts). Null while it says nothing about a game.
 */
const STAGES: Record<string, { stage: Stage; who: "moss" | "birch" | "fern" }> = { Idea: { stage: "idea", who: "moss" }, Code: { stage: "code", who: "birch" }, Playtest: { stage: "play", who: "fern" }, Fixes: { stage: "fix", who: "birch" } };
type Stage = NonNullable<DenView["making"]>["stage"];
let told: { stage: Stage; who: string } | null = null, rows = 0;
function listen(step: Step): void {
  const was = told?.stage;
  if (step.size) rows = step.size[1];
  const foot = step.lines[rows - 1];
  if (!foot) return;
  const now = foot.map(([text, , , flags = 0]) => (flags & 1 ? STAGES[text.trim()] : undefined)).find((stage) => stage !== undefined);
  told = now ?? (foot.some(([text]) => text.includes("Online")) ? { stage: "online", who: "all" } : null);
  if (told?.stage !== was) { draw(); void poll(); }
}

function words(): string {
  const now = view.making, stage = told?.stage ?? now?.stage;
  if (stage) {
    const title = now?.title || (stage === "online" ? view.games[0]?.title : ""), game = title || "a new game";
    return { idea: title ? `Moss has a plan for ${game}` : "Moss is thinking up a game", code: `Birch is writing ${game}`, play: `Fern is playing ${game}`, fix: `Birch is repairing ${game}`, online: `${game} is ${now ? "going " : ""}online` }[stage];
  }
  if (!view.open) return "The cubs are away right now";
  if (!view.rest || view.rest.at <= Date.now()) return "Waking up";
  return view.rest.why === "day" ? `Asleep until ${hour(view.rest.at)}, today's AI is used up` : `Asleep until ${hour(view.rest.at)}`;
}

/** Whoever is not at work looks at the one who is. A mouse nearby is more interesting. */
let mouse: { x: number; until: number } | null = null;
function look(): void {
  const mood = cubs.dataset.mood!, busy = heads.findIndex((head) => head.dataset.cub === mood);
  heads.forEach((head, index) => {
    const box = head.getBoundingClientRect(), away = mouse && Date.now() < mouse.until ? Math.max(-1, Math.min(1, (mouse.x - box.left - box.width / 2) / 420)) : null;
    const turn = away !== null ? away * 34 : busy === -1 || index === busy ? -14 : index < busy ? 26 : -32;
    head.style.setProperty("--look", `${turn.toFixed(1)}deg`);
    head.style.setProperty("--eye-x", `${((away ?? (index === busy || busy === -1 ? 0 : index < busy ? 0.7 : -0.7)) * 5).toFixed(1)}%`);
  });
}
addEventListener("pointermove", (event) => { if (event.pointerType === "mouse") { mouse = { x: event.clientX, until: Date.now() + 2500 }; look(); } }, { passive: true });

function draw(): void {
  const now = view.making, who = told?.who ?? now?.who;
  cubs.dataset.mood = who ?? "asleep";
  for (const tag of tags) tag.classList.toggle("is-on", tag.dataset.dnTag === who);
  at("now").textContent = at("strip").textContent = words();
  at("strip-lamp").textContent = now ? "Live" : "Now";
  at("strip-lamp").dataset.state = now ? "on" : "wait";
  at("clock").textContent = now ? clock(Date.now() - now.startedAt) : "";
  const idea = at("idea");
  idea.hidden = !now?.idea;
  if (now?.idea) idea.textContent = `Somebody asked for this: “${now.idea}”${now.tokens > 0 ? `, with ${now.tokens.toLocaleString("en-US")} $CUBS behind it` : ""}`;
  look();
}
setInterval(() => { draw(); }, 1000);

/* ── the terminal ───────────────────────────────────────────────────── */

const screen = new LiveView(at("screen")), veil = at("veil"), lamp = at("lamp"), count = at("count");
let source: EventSource | null = null, watched: string | null = null;
function show(state: "on" | "wait", said = ""): void {
  lamp.dataset.state = state;
  lamp.textContent = state === "on" ? "Live" : "Connecting";
  veil.hidden = said === "";
  veil.textContent = said;
}
function watch(id: string | null): void {
  if (id === watched && source && source.readyState !== EventSource.CLOSED) return;
  source?.close();
  watched = id;
  source = null;
  told = null;
  count.hidden = true;
  if (!id) return show("wait", view.open ? "Their terminal opens in a moment." : "The cubs are away right now. Everything they made is below.");
  const mine = (source = new EventSource(`/api/live/${id}`));
  let drawn = false;
  const on = <K extends LiveEvent["kind"]>(kind: K, run: (data: Extract<LiveEvent, { kind: K }>) => void): void =>
    mine.addEventListener(kind, (event) => { if (mine === source) run(JSON.parse((event as MessageEvent<string>).data)); });
  show("wait", "Getting the picture…");
  on("screen", ({ steps }) => { screen.play(steps); for (const step of steps) setTimeout(() => { if (mine === source) listen(step); }, step.at); drawn = true; show("on"); });
  on("watching", (data) => { count.textContent = data.count === 1 ? "1 watching" : `${data.count.toLocaleString("en-US")} watching`; count.hidden = false; });
  on("state", (data) => {
    if (data.state === "on") return void (drawn && show("on"));
    /* The cubs' terminal is opened again by itself, under another name. The next look at the page finds it. */
    if (data.state === "ended") mine.close();
    show("wait", drawn && data.state !== "paused" ? "" : "Their computer is starting.");
  });
  mine.addEventListener("error", () => { if (mine === source) show("wait", mine.readyState === EventSource.CLOSED ? "Too many people are watching right now. Trying again in a moment." : drawn ? "" : "Getting the picture…"); });
}
const full = at<HTMLButtonElement>("full"), stage = at("stage");
if (!document.fullscreenEnabled) full.hidden = true;
full.addEventListener("click", () => void (document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen()));
document.addEventListener("fullscreenchange", () => { full.textContent = document.fullscreenElement === stage ? "Exit full screen" : "Full screen"; });

/* ── the newest game ────────────────────────────────────────────────── */

let newest: GameStage | null = null;
function enter(): void {
  newest?.close();
  const figure = root.querySelector<HTMLElement>('[data-dn-part="last"] [data-ds]');
  newest = figure ? gameStage(figure, { alive: true }) : null;
}
enter();

/* ── what changes on the page ───────────────────────────────────────── */

/** A game that has been opened differs from the one the server draws, but is the same game. */
const same = (a: HTMLElement, b: HTMLElement): boolean => (a.dataset.dnPart === "last" ? a.querySelector<HTMLElement>("[data-ds]")?.dataset.ds === b.querySelector<HTMLElement>("[data-ds]")?.dataset.ds : a.outerHTML === b.outerHTML);
const stampOf = (of: DenView): string => JSON.stringify([of.open, of.next, of.games.map((game) => game.n), of.making?.idea ?? null, of.making?.startedAt ?? 0]);
let stamp = stampOf(view), refreshing = false;
async function refresh(): Promise<void> {
  if (refreshing) return;
  refreshing = true;
  try {
    const response = await fetch(location.pathname + location.search, { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) return;
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    for (const part of document.querySelectorAll<HTMLElement>("[data-dn-part]")) {
      const fresh = page.querySelector<HTMLElement>(`[data-dn-part="${part.dataset.dnPart}"]`);
      if (!fresh || same(fresh, part)) continue;
      /* Somebody is playing the newest game: it stays until the next time they come. */
      if (part.dataset.dnPart === "last" && (newest?.busy() || part.contains(document.activeElement))) continue;
      part.replaceWith(document.adoptNode(fresh));
      if (part.dataset.dnPart === "last") enter();
    }
  } catch { /* the next look tries again */ } finally {
    refreshing = false;
  }
}
async function poll(): Promise<void> {
  const got = await ask<DenView>("/api/den");
  if (got.data) {
    view = got.data;
    draw();
    watch(view.live);
    if (stampOf(view) !== stamp) { stamp = stampOf(view); await refresh(); }
  }
}
void (async () => {
  for (;;) {
    if (document.visibilityState === "visible") await poll();
    await wait(view.open && !view.live ? 3000 : view.making ? 6000 : 10_000);
  }
})();
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void poll(); });
draw();
watch(view.live);

/* ── an idea ────────────────────────────────────────────────────────── */

const form = at<HTMLFormElement>("form"), box = at<HTMLTextAreaElement>("text"), hint = at("hint"), send = at<HTMLButtonElement>("send");
const kept = keptDenIdea();
if (kept !== null && box.value === "") {
  box.value = kept;
  /* Once they are back and signed in it lives in the box only, or the app would keep sending them here. */
  if (root.dataset.signed === "1") { dropDenIdea(); hint.textContent = "Your idea is still here. Send it to the cubs."; }
}
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const idea = box.value.trim();
  if (idea === "") { hint.textContent = "Write what they should make first."; return box.focus(); }
  if (root.dataset.signed !== "1") { keepDenIdea(idea); return location.assign("/app/"); }
  send.disabled = true;
  hint.textContent = "Sending it…";
  const got = await ask<{ status: string; reason: string }>("/api/den/ideas", "POST", { idea });
  send.disabled = false;
  if (got.status === 401) { keepDenIdea(idea); return location.assign("/app/"); }
  if (!got.ok || !got.data) { hint.textContent = got.message; return; }
  if (got.data.status === "refused") { hint.textContent = got.data.reason; return; }
  box.value = "";
  hint.textContent = got.data.status === "waiting" ? "It is in line. You get a mail when your game is online." : "It is being looked at, and is in line in a minute.";
  await refresh();
});
box.addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); form.requestSubmit(); } });

/* ── $CUBS behind an idea ───────────────────────────────────────────── */

const pay = document.querySelector<HTMLDialogElement>("[data-dn-pay]")!, inPay = <T extends HTMLElement>(name: string): T => pay.querySelector<T>(`[data-pay-${name}]`)!;
const amount = inPay<HTMLInputElement>("amount"), said = inPay("said"), chips = [...pay.querySelectorAll<HTMLButtonElement>("[data-pay-chip]")];
const ethereum = (window as unknown as { ethereum?: Provider }).ethereum, wallet = ethereum ? new Wallet(ethereum, pay.dataset.rpc!, pay.dataset.explorer!) : null;
let paying: { idea: string; order: DenOrder | null } | null = null;
const tokens = (): number => Number(amount.value.replace(/[^\d]/g, ""));
function step(name: "pick" | "pay" | "paid"): void {
  for (const part of pay.querySelectorAll<HTMLElement>("[data-pay-step]")) part.hidden = part.dataset.payStep !== name;
}
function choose(value: number): void {
  amount.value = value.toLocaleString("en-US");
  for (const chip of chips) chip.setAttribute("aria-pressed", String(Number(chip.dataset.payChip) === value));
}
for (const chip of chips) chip.addEventListener("click", () => choose(Number(chip.dataset.payChip)));
amount.addEventListener("input", () => choose(tokens()));

function openPay(idea: string): void {
  if (root.dataset.signed !== "1") return location.assign("/app/");
  const row = view.next.find((one) => one.id === idea), first = view.next[0];
  if (!row) return void refresh();
  paying = { idea, order: null };
  inPay("idea").textContent = `“${row.idea}”`;
  const least = Number(pay.dataset.least), ahead = first && first.id !== idea ? first.tokens - row.tokens + 1 : 0;
  inPay("first").textContent = first?.id === idea && row.tokens > 0 ? "It is first in line now. More $CUBS keep it there." : first && first.id !== idea && first.tokens > 0 ? `To be first in line now: at least ${Math.max(least, ahead).toLocaleString("en-US")} $CUBS.` : `Any amount from ${least.toLocaleString("en-US")} $CUBS puts it first in line now.`;
  choose([least, 25_000, 50_000, 100_000].find((one) => one >= Math.max(least, ahead)) ?? Math.max(least, ahead));
  said.textContent = "";
  step("pick");
  pay.showModal();
}

inPay("go").addEventListener("click", async (event) => {
  const button = event.currentTarget as HTMLButtonElement, mine = paying;
  if (!mine) return;
  button.disabled = true;
  said.textContent = "Reading the price…";
  const got = await ask<DenOrder>("/api/den/orders", "POST", { ideaId: mine.idea, tokens: tokens() });
  button.disabled = false;
  if (paying !== mine) return;
  if (!got.ok || !got.data) { said.textContent = got.message; return; }
  mine.order = got.data;
  said.textContent = "";
  inPay("exact").textContent = got.data.payAmount;
  inPay("address").textContent = got.data.payAddress;
  inPay("worth").textContent = `about $${(got.data.worthMicro / 1e6).toFixed(2)}`;
  inPay("wallet").hidden = !wallet;
  step("pay");
  void follow(mine);
});

/** Until it arrives, or its time is up. Two minutes of grace after that are the server's to give. */
async function follow(mine: NonNullable<typeof paying>): Promise<void> {
  const order = mine.order!, until = Date.parse(order.expiresAt), left = inPay("left");
  const ticking = setInterval(() => { left.textContent = clock(until - Date.now()); }, 500);
  while (paying === mine && Date.now() < until + 11 * 60_000) {
    await wait(4000);
    const got = await ask<DenOrder>(`/api/den/orders?id=${order.id}`);
    if (paying !== mine) break;
    if (got.data?.status === "paid" || got.data?.status === "returned") {
      inPay("done").textContent = got.data.status === "paid" ? `${order.tokens.toLocaleString("en-US")} $CUBS are behind this idea now. The one with the most is made next.` : "The idea was gone when your $CUBS arrived, so what they were worth is in your balance as credit.";
      const link = inPay<HTMLAnchorElement>("tx");
      link.href = `${pay.dataset.explorer}/tx/${got.data.txHash}`;
      step("paid");
      said.textContent = "";
      void poll().then(refresh);
      break;
    }
    if (got.data?.status === "expired") { said.textContent = "The time for this amount is up. Close this and start again. Do not send it now."; break; }
  }
  clearInterval(ticking);
}

inPay("wallet").addEventListener("click", async (event) => {
  const button = event.currentTarget as HTMLButtonElement, order = paying?.order;
  if (!wallet || !order) return;
  button.disabled = true;
  try {
    await wallet.connect();
    const decimals = Number(pay.dataset.decimals), [whole, tail = ""] = order.payAmount.split("."), value = BigInt(whole! + tail.padEnd(decimals, "0"));
    const has = await wallet.call(pay.dataset.token!, encodeCall("70a08231", [addr(wallet.account)]));
    if (has < value) throw new Error(`This wallet has ${fmtTokens(has, decimals)} $CUBS, which is not enough.`);
    await wallet.send(pay.dataset.token!, encodeCall("a9059cbb", [addr(order.payAddress), word(value)]), "Payment", (text) => { said.textContent = text; });
    said.textContent = "Sent. Looking for it on the chain…";
  } catch (error) {
    said.textContent = walletError(error);
    button.disabled = false;
  }
});
for (const button of pay.querySelectorAll<HTMLButtonElement>("[data-pay-copy]")) button.addEventListener("click", async () => {
  const was = button.textContent;
  button.textContent = await copyText(inPay(button.dataset.payCopy!).textContent ?? "").then(() => "Copied", () => "Select it");
  setTimeout(() => { button.textContent = was; }, 1500);
});
pay.addEventListener("close", () => { paying = null; inPay<HTMLButtonElement>("wallet").disabled = false; });
pay.addEventListener("click", (event) => { if (event.target === pay || (event.target as HTMLElement).closest("[data-pay-close]")) pay.close(); });

/* The lists are replaced as they change, so their buttons are heard here. */
document.addEventListener("click", async (event) => {
  const button = (event.target as HTMLElement).closest<HTMLElement>("[data-dn-boost], [data-dn-back]");
  if (!button) return;
  if (button.dataset.dnBoost) return openPay(button.dataset.dnBoost);
  if (button.dataset.dnBack) {
    (button as HTMLButtonElement).disabled = true;
    const got = await ask("/api/den/ideas", "DELETE", { id: button.dataset.dnBack });
    if (!got.ok) button.textContent = got.message;
    await refresh();
  }
});

