/**
 * The Raise page: take a cub home, and look after the ones you have (src/lib/raise/).
 *
 * Everything a cub does happens on the server and its computer. This page asks how it is every few seconds, only while it is on screen.
 */
import type { OwnThing } from "../lib/raise/raise.ts";
import type { OwnCub } from "../lib/raise/run.ts";
import type { MakeAgent } from "../lib/workbench/make.ts";
import { cubSvg, looksOf } from "./cub-figure.ts";
import { CubHome, type AtHome } from "./cub-home.ts";
import { anySeed, dropCub, keptCub } from "./cub-kept.ts";
import { foodSvg, type Food } from "./cub-room.ts";
import { atTime, doing, intro, inTheWay } from "./cub-words.ts";
import { play, type Player } from "./made-frame.ts";
import { clock } from "./race-core.ts";
import { goTo } from "./shell.ts";
import { ago, busy, button, call, copyRow, el, page, plural, say } from "./wb-core.ts";

interface Mine { cubs: OwnCub[]; most: number }
type Agents = Record<"claude" | "codex", { installed: boolean; signedIn: boolean }>;

const THINKS: Record<MakeAgent, string> = { free: "The free AI", claude: "Claude Code", codex: "Codex" };
const FREE_MOST = 8, WENT = "cubs.raise.went";
const newborn = (seed: number): AtHome => ({ seed, age: 0, made: 0, state: { is: "soon" }, pantry: {}, things: [] });
/** What visitors see on its walls. */
const atHome = (cub: OwnCub): AtHome => ({ ...cub, things: cub.things.filter((thing) => thing.shown === "yes") });

/** A cub was chosen on /raise/, and no computer is open yet: open the only one, or say why to choose. */
export function continueCub(): void {
  const title = document.querySelector<HTMLElement>("[data-home-choose]");
  if (!title || !keptCub()) return;
  const computers = [...document.querySelectorAll<HTMLAnchorElement>("a.citem")];
  if (computers.length === 1) location.replace(`${computers[0]!.href}#raise`);
  else title.textContent = "Choose a computer for your cub";
}

/** Press twice for what cannot be taken back. */
function twice(node: HTMLButtonElement, sure: string, run: () => void): void {
  const before = node.textContent;
  node.addEventListener("click", () => {
    if (node.dataset.sure === "1") { delete node.dataset.sure; node.textContent = before; return run(); }
    node.dataset.sure = "1";
    node.textContent = sure;
    setTimeout(() => { if (node.dataset.sure) { delete node.dataset.sure; node.textContent = before; } }, 4000);
  });
}

export function wireRaise(): void {
  page("raise", ({ root, id, running, note }) => {
    const at = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-rz-${name}]`)!;
    const form = at<HTMLFormElement>("new"), status = at("status"), take = at<HTMLButtonElement>("take"), cancel = at<HTMLButtonElement>("cancel"), another = at<HTMLButtonElement>("another"), strip = at("strip");
    const care = at("care"), settings = at<HTMLFormElement>("settings"), settingsStatus = at("settings-status"), way = at("way"), wayDo = at<HTMLButtonElement>("do"), teach = at<HTMLFormElement>("teach"), teachStatus = at("teach-status");
    const look = at<HTMLDialogElement>("look"), lookStatus = at("look-status"), hide = at<HTMLButtonElement>("show");
    const field = <T extends HTMLElement = HTMLInputElement>(of: HTMLFormElement, name: string) => of.elements.namedItem(name) as unknown as T;

    let cubs: OwnCub[] = [], most = 1, shown: string | null = null, adding = false, loaded = false, agents: Agents | null = null;
    let timer = 0, drawn = "", filled = "";
    let open: { thing: OwnThing; player: Player | null } | null = null;

    /* ── a new one ───────────────────────────────────────────────────── */
    const kept = keptCub();
    let seed = kept?.seed ?? anySeed();
    const nursery = new CubHome(at("nursery"), newborn(seed)), dress = (): void => form.style.setProperty("--fur", looksOf(seed).coat.fur);
    dress();
    if (kept) {
      field(form, "name").value = kept.name;
      form.querySelector<HTMLInputElement>(`input[name="nature"][value="${kept.nature}"]`)!.checked = true;
    }
    at("other").addEventListener("click", () => { seed = anySeed(); dress(); nursery.show(newborn(seed)); nursery.glad(1000); });
    another.addEventListener("click", () => { adding = true; draw(); field(form, "name").focus(); });
    cancel.addEventListener("click", () => { adding = false; draw(); });
    form.addEventListener("change", () => { form.querySelector<HTMLElement>("[data-rz-own]")!.hidden = field<HTMLElement & { value: string }>(form, "agent").value === "free"; });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const got = new FormData(form), name = String(got.get("name")).trim();
      if (name === "") { say(status, "Give it a name first.", "bad"); return field(form, "name").focus(); }
      say(status, "");
      const born = await busy(take, "Taking it home…", () => call<OwnCub>("/api/raise/mine", "POST", { computerId: id, seed, name, nature: got.get("nature"), loves: got.get("loves"), agent: got.get("agent"), wake: got.has("wake"), open: got.has("open") }));
      if (!born.ok) return say(status, born.error.message, "bad");
      dropCub();
      cubs = [born.data, ...cubs];
      shown = born.data.id;
      adding = false;
      seed = anySeed();
      dress();
      nursery.show(newborn(seed));
      field(form, "name").value = field(form, "loves").value = "";
      draw();
      home!.glad(3000);
      root.scrollIntoView({ block: "start" });
      next();
    });

    /* ── the one on screen ───────────────────────────────────────────── */
    let home: CubHome | null = null;
    const current = (): OwnCub | undefined => cubs.find((cub) => cub.id === shown);
    const put = (cub: OwnCub): void => { cubs = cubs.map((one) => (one.id === cub.id ? cub : one)); draw(); };
    /** Ask something of the one on screen, and draw what came back. */
    async function act(self: HTMLButtonElement, label: string, line: HTMLElement, method: string, body: Record<string, unknown>): Promise<boolean> {
      say(line, "");
      const got = await busy(self, label, () => call<OwnCub>(`/api/raise/mine/${shown}`, method, body));
      if (!got.ok) { say(line, got.error.message, "bad"); return false; }
      put(got.data);
      return true;
    }

    /** What keeps it from working, and what would help. */
    function drawWay(cub: OwnCub): void {
      const away = cub.computerId !== id, why = cub.state.is === "held" ? cub.state.why : null;
      const text = why ? inTheWay(cub.name, why, THINKS[cub.agent]) : away && cub.home ? `${cub.name} lives on ${cub.home}, another computer of yours.` : null;
      way.hidden = text === null;
      if (text === null) return;
      way.querySelector("p")!.textContent = text;
      const [label, body] = away ? ["Move it here", { computerId: id }] : why === "off" ? ["Let it turn the computer on", { wake: true }] : why === "day" || why === "limit" ? ["", null] : ["Try again now", null];
      wayDo.hidden = label === "";
      wayDo.textContent = label;
      wayDo.onclick = () => void (body ? act(wayDo, "One moment…", settingsStatus, "PATCH", body) : act(wayDo, "One moment…", settingsStatus, "POST", { action: "now" }));
    }

    function drawThings(cub: OwnCub): void {
      at("where").textContent = cub.things.length === 0 ? `Nothing yet. ${cub.name} makes one thing for every meal.` : `Everything is an ordinary page on its computer, in ~/made/${cub.slug.replace(/-[^-]*$/, "")}.`;
      at("things").replaceChildren(...cub.things.map((thing) => {
        const pic = el("span", "rz-pic"), told = { new: "Being checked", yes: "", no: "Not shown", off: "Hidden by you" }[thing.shown];
        if (thing.cover) pic.append(Object.assign(new Image(), { src: thing.cover, alt: "", loading: "lazy", decoding: "async" }));
        else pic.innerHTML = foodSvg(thing.food);
        const more = el("span", "rz-things__m", told || `${ago(thing.at)}, opened ${plural(thing.plays, "time")}`);
        if (thing.shown === "no") more.dataset.tone = "bad";
        const go = el("button", "", pic, el("span", "rz-things__t", thing.title), more);
        go.type = "button";
        go.addEventListener("click", () => void lookAt(cub, thing));
        return el("li", "", go);
      }));
    }

    function drawNotes(cub: OwnCub): void {
      at("notes").replaceChildren(...[...cub.notebook].reverse().map((one) => {
        const back = button("Take back", "wb-btn--small", (self) => void act(self, "One moment…", teachStatus, "POST", { action: "forget", text: one.text }));
        back.setAttribute("aria-label", `Take back: ${one.text}`);
        return el("li", "", el("span", "", one.text, el("small", "", one.by === "you" ? "You taught it" : "It noted this down itself, and its page shows it")), back);
      }));
    }

    function fill(cub: OwnCub): void {
      for (const name of ["name", "loves", "nature", "agent"] as const) field(settings, name).value = cub[name];
      field(settings, "aDay").value = String([1, 2, 4, 8, 12, 24].findLast((n) => n <= cub.aDay) ?? 1);
      for (const name of ["wake", "open", "tell"] as const) field(settings, name).checked = cub[name];
      chosen();
    }
    /** With an AI that is shared with everybody it works less often. */
    function chosen(): void {
      const free = field(settings, "agent").value === "free", day = field<HTMLSelectElement>(settings, "aDay");
      settings.querySelector<HTMLElement>("[data-rz-own]")!.hidden = free;
      for (const option of day.options) option.disabled = free && Number(option.value) > FREE_MOST;
      if (day.selectedOptions[0]?.disabled) day.value = String(FREE_MOST);
    }

    function tick(): void {
      const cub = current();
      if (!cub) return;
      const line = doing(cub.name, cub.state, cub.step, atTime), now = at("now");
      if (now.textContent !== line) now.textContent = line;
      at("lamp").dataset.on = cub.state.is === "making" ? "1" : "0";
      at("clock").textContent = cub.state.is === "making" ? clock(Date.now() - cub.state.since) : "";
    }
    setInterval(() => { if (!root.hidden) tick(); }, 1000);

    function draw(): void {
      const cub = current();
      form.hidden = !loaded || (cubs.length > 0 && !adding);
      cancel.hidden = cubs.length === 0;
      care.hidden = !cub || adding;
      another.hidden = cubs.length === 0 || cubs.length >= most || adding;
      at("most").hidden = !loaded || cubs.length < most || most >= 10;
      strip.hidden = cubs.length < 2 || adding;
      if (!strip.hidden) strip.replaceChildren(...cubs.map((one) => {
        const go = el("button");
        go.type = "button";
        go.innerHTML = cubSvg(one.seed, one.age);
        go.append(one.name);
        go.setAttribute("aria-pressed", String(one.id === shown));
        go.addEventListener("click", () => { shown = one.id; draw(); next(); });
        return go;
      }));
      if (!cub) return;
      if (home) home.show(atHome(cub));
      else home = new CubHome(at("home"), atHome(cub));
      care.style.setProperty("--fur", looksOf(cub.seed).coat.fur);
      tick();
      drawWay(cub);
      /* Only what changed, so nothing that somebody is reading or pressing is replaced under their hands. */
      const key = JSON.stringify([cub.id, cub.name, cub.loves, cub.nature, cub.made, cub.pantry, cub.fed, cub.notebook, cub.open, cub.words, cub.hidden, cub.things.map((thing) => [thing.id, thing.shown, thing.version, thing.plays, thing.title])]);
      if (key === drawn) return;
      drawn = key;
      at("name").textContent = cub.name;
      at("intro").textContent = intro(cub);
      for (const has of root.querySelectorAll<HTMLElement>("[data-rz-has]")) {
        const many = cub.pantry[has.dataset.rzHas as Food] ?? 0;
        has.textContent = String(many);
        has.parentElement!.toggleAttribute("data-none", many === 0);
      }
      at("fed").textContent = cub.fed.meals > 0 ? `Fed ${plural(cub.fed.meals, "meal")} so far, for ${cub.fed.tokens.toLocaleString("en-US")} $CUBS. Half of that was burned, and half became credit of yours.` : "";
      const url = `${location.origin}${cub.path}`, visible = cub.open && cub.words === "fine" && !cub.hidden, link = at("link");
      link.hidden = !visible;
      if (visible) {
        const see = el("a", "wb-btn wb-btn--small", "Open its page"), post = el("a", "wb-btn wb-btn--small", "Post on X");
        see.href = cub.path;
        post.href = `https://x.com/intent/post?text=${encodeURIComponent(`This is ${cub.name}. It makes something for every meal.\n`)}&url=${encodeURIComponent(url)}`;
        see.target = post.target = "_blank";
        see.rel = post.rel = "noopener";
        link.replaceChildren(copyRow(url), el("div", "wb-card__row", see, post));
      }
      const closed = at("closed");
      if (cub.hidden) say(closed, "We took its page down. Write to us if you think that is a mistake.", "bad");
      else if (cub.words === "refused") say(closed, `Nobody else can see its page. ${cub.reason} Change its name or what it loves in the settings.`, "bad");
      else say(closed, !cub.open ? "Its page is closed. Only you can see it." : cub.words === "new" ? "Its page opens as soon as its name has been checked. That takes a minute." : "");
      drawThings(cub);
      drawNotes(cub);
      const saved = JSON.stringify([cub.id, cub.name, cub.loves, cub.nature, cub.agent, cub.aDay, cub.wake, cub.open, cub.tell]);
      if (saved !== filled && !settings.contains(document.activeElement)) { filled = saved; fill(cub); }
    }

    teach.addEventListener("submit", async (event) => {
      event.preventDefault();
      const input = teach.querySelector("input")!;
      if (input.value.trim() === "") { say(teachStatus, "Write what it should learn.", "bad"); return input.focus(); }
      if (await act(at<HTMLButtonElement>("teach-go"), "Teaching…", teachStatus, "POST", { action: "teach", text: input.value })) input.value = "";
    });
    settings.addEventListener("change", chosen);
    settings.addEventListener("submit", async (event) => {
      event.preventDefault();
      const got = new FormData(settings), body = { name: got.get("name"), nature: got.get("nature"), loves: got.get("loves"), agent: got.get("agent"), aDay: Number(got.get("aDay")), wake: got.has("wake"), open: got.has("open"), tell: got.has("tell") };
      if (await act(at<HTMLButtonElement>("save"), "Saving…", settingsStatus, "PATCH", body)) say(settingsStatus, "Saved.");
    });
    twice(at<HTMLButtonElement>("go"), "Press again to let it go", async () => {
      const gone = shown, done = await busy(at<HTMLButtonElement>("go"), "Letting it go…", () => call(`/api/raise/mine/${gone}`, "DELETE"));
      if (!done.ok) return say(settingsStatus, done.error.message, "bad");
      const name = current()?.name;
      cubs = cubs.filter((cub) => cub.id !== gone);
      shown = cubs[0]?.id ?? null;
      note(`${name} is gone, and so is its page. What it made is still on the computer.`);
      draw();
    });

    /* ── one thing it made ───────────────────────────────────────────── */
    async function lookAt(cub: OwnCub, thing: OwnThing): Promise<void> {
      const now = { thing, player: null as Player | null };
      open = now;
      at("look-title").textContent = thing.title;
      at("line").textContent = thing.line ? `“${thing.line}”` : "";
      say(lookStatus, thing.shown === "no" ? `Nobody else can see this. ${thing.reason}` : thing.shown === "new" ? "An AI is checking it. Until then only you can see it." : "", thing.shown === "no" ? "bad" : "");
      hide.hidden = thing.shown === "new";
      hide.textContent = thing.shown === "yes" ? "Hide it" : "Show it";
      const link = at<HTMLAnchorElement>("page");
      link.href = thing.path;
      link.hidden = thing.shown !== "yes" || !cub.open || cub.words !== "fine" || cub.hidden;
      look.showModal();
      const got = await fetch(`/api/raise/${cub.slug}/${thing.n}`, { credentials: "same-origin" }).catch(() => null), html = got?.ok ? await got.text() : null;
      if (open !== now) return;
      if (html === null) return say(lookStatus, "It could not be opened. Try again.", "bad");
      now.player = play(at("view"), html, thing.title);
    }
    look.addEventListener("close", () => { open?.player?.close(); open = null; at("view").replaceChildren(); });
    at("close").addEventListener("click", () => look.close());
    hide.addEventListener("click", async () => { if (open && await act(hide, "One moment…", lookStatus, "POST", { action: open.thing.shown === "yes" ? "hide" : "show", thing: open.thing.id })) look.close(); });
    twice(at<HTMLButtonElement>("remove"), "Press again to delete", async () => { if (open && await act(at<HTMLButtonElement>("remove"), "Deleting…", lookStatus, "POST", { action: "remove", thing: open.thing.id })) look.close(); });

    /* ── keeping up ──────────────────────────────────────────────────── */
    async function load(): Promise<void> {
      clearTimeout(timer);
      const got = await call<Mine>("/api/raise/mine");
      if (got.ok) {
        ({ cubs, most } = got.data);
        loaded = true;
        if (!current()) shown = (cubs.find((cub) => cub.computerId === id) ?? cubs[0])?.id ?? null;
        draw();
      } else note(got.error.message, "bad");
      next();
    }
    function next(): void {
      clearTimeout(timer);
      const cub = current(), soon = cub?.state.is === "making" || cub?.state.is === "soon";
      timer = window.setTimeout(() => { if (!root.hidden && !document.hidden) void load(); }, soon ? 4000 : 15_000);
    }
    document.addEventListener("visibilitychange", () => { if (!document.hidden && !root.hidden) void load(); });

    /** Which agents are ready on this computer, for the form. */
    async function whoIsHere(): Promise<void> {
      if (!running || agents) return;
      const got = await call<{ agents: Agents | null }>(`/api/machines/${id}/make?setup=1`);
      if (!got.ok || !got.data.agents) return;
      agents = got.data.agents;
      for (const line of form.querySelectorAll<HTMLElement>("[data-rz-agent]")) {
        const here = agents[line.dataset.rzAgent as keyof Agents];
        line.textContent = !here.installed ? "Not installed yet. See Agents & Tools." : here.signedIn ? "Signed in. Uses your own account." : "Sign in to it in a terminal first.";
        line.closest("label")!.querySelector("input")!.disabled = !here.installed;
      }
    }
    return { load: () => { void load().then(() => { if (!form.hidden) void whoIsHere(); }); } };
  });

  /* A cub came along from the public page, and a running computer is open: this is where it goes, once. */
  const here = document.querySelector<HTMLElement>('[data-wb="raise"]');
  if (here?.dataset.running === "1" && here.hidden && keptCub() && !sessionStorage.getItem(WENT)) {
    sessionStorage.setItem(WENT, "1");
    goTo("raise");
  }
}
