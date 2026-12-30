/**
 * The Point page: the site that runs on the person's computer, large, in a frame. A click on a part of it opens a note beside
 * it; what they write there goes to an agent on the computer, and the site changes in front of them.
 *
 * The site can hold anything, so what its frame says is taken from the frame's own address only and used as text, never parsed.
 * The other end of that talk is src/relay/point-client.ts; the work on the computer is src/lib/workbench/point-programs.ts.
 */
import { changesButton } from "./agent-parts.ts";
import { beside, fileLabel, firstAgent, fit, headline, lines, outcome, pathFrom, stageWords } from "./point-core.ts";
import { clock } from "./race-core.ts";
import { goTo } from "./shell.ts";
import { ago, busy, button, call, el, page, plural, say, type Answer } from "./wb-core.ts";
import type { Part, PointAgent, PointChange, Site, Startable, Written } from "../lib/workbench/point.ts";

interface Listing {
  changes: PointChange[];
  sites?: Site[];
  startable?: Startable[];
  agents?: Record<"claude" | "codex", { installed: boolean; signedIn: boolean }>;
  terminal?: { open: boolean; idle: boolean; lines: string[] };
}
/** One thing to change: a part of the page, or the page as a whole, and the words for it. */
interface Note { id: string; text: string; part: (Part & { plain?: boolean }) | null; at: string; where: Written[] | null }

const POLL_MS = 1500;
/** A page that has not answered after this long is not one that can be pointed at. */
const SILENT_MS = 6000;
/** The very first visit to a port waits while the certificate for its address is made, which took six seconds when it was measured. */
const FIRST_MS = 25_000;

export function wirePoint(): void {
  page("point", ({ root, id, running, note: pageNote }) => {
    const api = `/api/machines/${id}/point`;
    const at = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-pt-${name}]`)!;
    const choose = at("choose"), room = at("room"), stage = at("stage"), sheet = at("sheet"), dock = at("dock"), past = at("past");
    const form = at<HTMLFormElement>("note"), words = at<HTMLTextAreaElement>("words"), address = at<HTMLInputElement>("path"), who = at<HTMLSelectElement>("who");
    const tab = at<HTMLAnchorElement>("tab"), line = at("line"), acts = at("acts"), changes_ = at<HTMLButtonElement>("changes");
    const small = window.matchMedia("(max-width: 720px)");

    let sites: Site[] = [], startable: Startable[] = [], agents: Listing["agents"] | null = null, changes: PointChange[] = [];
    /** The site in the frame, and what is known of the page it shows. */
    let site: Site | null = null, origin = "", frame: HTMLIFrameElement | null = null, here = "/", live = false, heard = false, fresh = false, opening = false, silent = 0;
    let on = true, phone = small.matches, zoom = 1, trouble = "", ignored = "";
    let notes: Note[] = [], open: Note | null = null, boxes: Record<string, number[] | null> = {};
    /** The notes being worked on, the change they are, and whether the others go right after it. */
    let working: Note[] = [], current: string | null = null, passed: string | null = null, sending = false, next = false, typed: string | null = null, message: { text: string; tone: "" | "bad" } | null = null;
    let timer = 0, starting = "", glow: object[] = [];

    const keep = (name: string, value?: string): string | null => {
      try { if (value !== undefined) localStorage.setItem(`cubs:point:${name}`, value); return localStorage.getItem(`cubs:point:${name}`); } catch { return null; }
    };
    /** Only to a page that has spoken: before that the frame may hold nothing, or another address. */
    const tell = (act: string, more: object = {}): void => { if (heard) frame?.contentWindow?.postMessage({ cubs: "point", act, ...more }, origin); };
    const change = (): PointChange | undefined => changes.find((one) => one.id === current);
    const going = (): boolean => change()?.going === true;

    /* ── choosing a site ───────────────────────────────────────────────── */

    function drawChoice(): void {
      const list = (box: HTMLElement, rows: HTMLElement[]): void => { box.replaceChildren(...rows); box.parentElement!.hidden = rows.length === 0; };
      const row = (name: string, sub: string, act: HTMLElement | null) => el("div", "wb-row", el("div", "wb-row__main", el("span", "wb-row__name", name), el("span", "wb-row__sub", sub)), act);
      list(at("running"), sites.map((one) => row(one.title || one.name, one.folder === null ? `Port ${one.port}. It was started from your home folder, so its files cannot be told apart. Start it from its own folder.` : `${one.folder}, port ${one.port}`, one.folder === null ? null : button("Open", "wb-btn--main wb-btn--small", (self) => void openSite(one, self)))));
      list(at("startable"), startable.map((one) => {
        const go = button("Start", "wb-btn--small", (self) => void startSite(one, self));
        go.setAttribute("aria-label", `Start ${one.name}`);
        go.disabled = starting !== "";
        return row(one.folder, one.shows === "index.html" ? "A page without a dev server. Cubs shows it for you." : `${one.shows}${one.installs ? ", after installing its packages" : ""}`, go);
      }));
      at("empty").hidden = sites.length + startable.length > 0 || starting !== "";
    }

    async function read(what: string): Promise<Answer<Listing>> {
      const got = await call<Listing>(`${api}?${what}`);
      if (!got.ok) return got;
      changes = got.data.changes;
      if (got.data.sites) sites = got.data.sites;
      if (got.data.startable) startable = got.data.startable;
      if (got.data.agents) { agents = got.data.agents; drawWho(); }
      return got;
    }

    async function look(): Promise<void> {
      if (!running) return;
      if (sites.length + startable.length === 0) pageNote("Looking for sites on this computer…");
      const got = await read(`sites=1${agents ? "" : "&setup=1"}`);
      pageNote(got.ok ? "" : got.error.message, "bad");
      if (!got.ok) return;
      drawChoice();
      at("lists").hidden = false;
      current ??= changes.find((one) => one.going)?.id ?? null;
      if (going()) poll();
      /* The one from last time, or the only one there is. */
      const usable = sites.filter((one) => one.folder !== null), last = usable.find((one) => one.folder === keep(`site:${id}`)) ?? (usable.length === 1 ? usable[0] : undefined);
      if (!site && last && choose.dataset.asked !== "1") void openSite(last);
    }

    async function startSite(one: Startable, self: HTMLButtonElement): Promise<void> {
      const box = at("starting"), text = at("starting-line"), out = at("starting-out");
      starting = one.folder;
      drawChoice();
      box.hidden = false;
      out.textContent = "";
      say(text, `Starting ${one.name}…`);
      const got = await busy(self, "Starting…", () => call<{ terminal: string; shows: string; installs: boolean }>(api, "POST", { action: "serve", folder: one.folder }));
      const end = (words: string): void => { starting = ""; say(text, words, "bad"); drawChoice(); };
      if (!got.ok) return end(got.error.message);
      say(text, got.data.installs ? "Installing its packages, then starting it. The first time takes a few minutes." : `Running ${got.data.shows === "index.html" ? "a small web server" : got.data.shows} in the terminal ${got.data.terminal}.`);
      for (const until = Date.now() + 15 * 60_000; Date.now() < until && !root.hidden; ) {
        const now = await read(`sites=1&waiting=${encodeURIComponent(got.data.terminal)}`);
        if (!now.ok) return end(now.error.message);
        const up = sites.find((site) => site.folder === one.folder), { terminal } = now.data;
        out.textContent = (terminal?.lines ?? []).join("\n");
        if (up) { starting = ""; box.hidden = true; return void openSite(up); }
        if (!terminal?.open || terminal.idle) return end("It ended before a site came up. This is the last it said:");
        await new Promise((r) => setTimeout(r, 1200));
      }
      end(`It is still starting. Its terminal is ${got.data.terminal}: look there, then come back.`);
    }

    /* ── the site in its frame ─────────────────────────────────────────── */

    async function openSite(one: Site, self?: HTMLButtonElement): Promise<void> {
      const ask = async (): Promise<{ ok?: boolean; url?: string; address?: string; message?: string } | null> => {
        try { return await (await fetch(`/term/${encodeURIComponent(id)}/preview?port=${one.port}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: "{}" })).json(); } catch { return null; }
      };
      const got = await (self ? busy(self, "Opening…", ask) : ask());
      if (!got?.ok || !got.url || !got.address || !/^https:\/\//.test(got.url)) { closeSite(); return pageNote(got?.message ?? "The site could not be opened. Try again in a moment.", "bad"); }
      site = one;
      origin = new URL(got.address).origin;
      keep(`site:${id}`, one.folder ?? "");
      const wanted = keep(`path:${id}:${one.folder}`) ?? "/";
      choose.hidden = true;
      room.hidden = false;
      at("name").textContent = one.title || one.name;
      reset();
      frame = el("iframe", "pt-frame");
      frame.title = `Your site: ${one.name}`;
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads");
      frame.allow = "clipboard-write; fullscreen";
      let first = true;
      frame.addEventListener("load", () => {
        const opened = first;
        first = false;
        /* The ticket always lands on the first page. */
        if (opened && wanted !== "/") return go(wanted);
        /* A page of the site has said hello by the time it has loaded. One that has not is waited for once, however often it loads. */
        if (fresh) fresh = false;
        else if (heard || opened) waitForIt();
      });
      frame.src = got.url;
      opening = true;
      waitForIt(FIRST_MS);
      sheet.replaceChildren(frame);
      place();
      draw();
    }
    function reset(): void {
      notes = []; open = null; boxes = {}; glow = []; trouble = ignored = ""; here = "/"; live = heard = fresh = opening = false; message = null;
      clearTimeout(silent);
      form.hidden = true;
    }
    function closeSite(): void {
      site = null;
      frame = null;
      sheet.replaceChildren();
      reset();
      past.hidden = room.hidden = true;
      choose.hidden = false;
      choose.dataset.asked = "1";
      void look();
    }
    const go = (path: string): void => { waitForIt(); frame!.src = origin + path; };
    function waitForIt(ms = SILENT_MS): void {
      heard = fresh = false;
      clearTimeout(silent);
      silent = window.setTimeout(() => { if (!heard && site) { message = { text: "This page does not answer, so nothing on it can be pointed at. It may still be starting, or it is not a web page.", tone: "bad" }; draw(); } }, ms);
    }

    /** Fit the frame into the space there is, and the note beside its part. */
    function place(): void {
      if (!frame) return;
      const space = { width: stage.clientWidth, height: stage.clientHeight };
      if (space.width === 0) return;
      const size = fit(space, phone), left = phone ? Math.max(0, (space.width - size.width * size.zoom) / 2) : 0, top = phone ? Math.max(0, (space.height - size.height * size.zoom) / 2) : 0;
      Object.assign(frame.style, { width: `${size.width}px`, height: `${size.height}px`, transform: `translate(${left}px, ${top}px) scale(${size.zoom})` });
      if (zoom !== size.zoom) { zoom = size.zoom; settle(); }
      stage.dataset.phone = String(phone);
      if (form.hidden || small.matches) return void form.style.removeProperty("transform");
      const box = open ? boxes[open.id] : null;
      const spot = box
        ? beside({ left: left + box[0]! * zoom, top: top + box[1]! * zoom, width: box[2]! * zoom, height: box[3]! * zoom }, { width: form.offsetWidth, height: form.offsetHeight }, space)
        : { left: (space.width - form.offsetWidth) / 2, top: space.height - form.offsetHeight - 16 };
      form.style.transform = `translate(${Math.round(spot.left)}px, ${Math.round(spot.top)}px)`;
    }
    const settle = (): void => tell("set", { on: on && site !== null, zoom: 1 / zoom });
    /** The numbers on the page: every note about it, and those at work. */
    const pins = (): void => tell("pins", { pins: [...working, ...notes].filter((one) => one.part && one.at === here).map((one) => ({ id: one.id, n: number(one), path: one.part!.path, busy: working.includes(one) })) });
    const number = (one: Note): number => [...working, ...notes].indexOf(one) + 1;

    /* ── notes ─────────────────────────────────────────────────────────── */

    function write(one: Note | null): void {
      /* A note nobody wrote anything in is gone when it is left. */
      if (open && open !== one && open.text.trim() === "") notes = notes.filter((other) => other !== open);
      open = one;
      form.hidden = one === null;
      if (one) {
        passed = current;
        if (!notes.includes(one)) notes.push(one);
        words.value = one.text;
        say(at("note-status"), "");
        drawNote();
        place();
        words.focus({ preventScroll: true });
      }
      pins();
      draw();
    }
    function drawNote(): void {
      if (!open) return;
      const { part, where } = open;
      at("note-n").textContent = String(number(open));
      at("note-what").textContent = part ? part.name || part.tag : "The whole page";
      const file = at("note-file"), label = where ? fileLabel(where) : "";
      file.textContent = label;
      file.title = where?.map((one) => `${one.file}${one.line ? `:${one.line}` : ""}`).join("\n") ?? "";
      file.hidden = label === "";
      at("wider").hidden = part === null;
      at("type").hidden = !part?.plain;
      words.placeholder = part ? "What should change here?" : "What should change on this page, or in the site?";
      const others = notes.filter((one) => one !== open && one.text.trim() !== "").length;
      at("send").textContent = others > 0 ? `Change all ${others + 1}` : "Change it";
    }
    async function lookUp(one: Note): Promise<void> {
      if (!site || !one.part) return;
      const part = one.part, got = await call<{ where: Written[][] }>(api, "POST", { action: "where", port: site.port, parts: [part] });
      if (!got.ok || one.part !== part) return;
      one.where = got.data.where[0] ?? [];
      if (open === one) { drawNote(); place(); }
    }

    /** Send every note that has words. While a change is being made they wait for it. */
    async function send(): Promise<void> {
      if (open && open.text.trim() === "") { say(at("note-status"), "Write what should change.", "bad"); return words.focus(); }
      const batch = notes.filter((one) => one.text.trim() !== "");
      if (batch.length === 0 || !site) return;
      write(null);
      if (going() || sending) { next = true; return draw(); }
      next = false;
      await begin({ notes: batch.map(({ text, part, at }) => ({ text, part, at })) }, batch);
    }
    async function begin(order: object, batch: Note[]): Promise<boolean> {
      const [agent, model = ""] = who.value.split("/") as [PointAgent, string?];
      sending = true;
      message = null;
      working = batch;
      notes = notes.filter((one) => !batch.includes(one));
      pins();
      draw();
      const got = await call<PointChange>(api, "POST", { action: "start", port: site!.port, at: here, view: frame ? [frame.offsetWidth, frame.offsetHeight] : null, agent, model, ...order });
      sending = false;
      if (!got.ok) {
        notes = [...working, ...notes];
        working = [];
        message = { text: got.error.message, tone: "bad" };
        pins();
        draw();
        return false;
      }
      current = got.data.id;
      changes = [got.data, ...changes.filter((one) => one.id !== current)];
      draw();
      poll();
      return true;
    }
    function poll(): void {
      clearTimeout(timer);
      if (!going()) return;
      timer = window.setTimeout(async () => {
        /* Somebody else's page: the work goes on, and it is read when they come back. */
        if (!root.hidden && !document.hidden) { const got = await read(""); if (got.ok) { if (!going()) return ended(); draw(); } }
        poll();
      }, POLL_MS);
    }
    function ended(): void {
      const done = change();
      if (!done) return draw();
      const { status, files } = done;
      if (typed) { tell("typed", { id: typed, ok: status === "done" }); typed = null; }
      if (status === "done") glow = working.filter((one) => one.part && one.at === here).map((one) => ({ id: one.id, path: one.part!.path }));
      /* What did not work out can be sent again, with other words or by another agent. */
      else notes = [...working.filter((one) => one.text !== ""), ...notes];
      working = [];
      if (files > 0 && !live) reload();
      else light();
      pins();
      draw();
      if (next && status === "done") void send();
      else next = false;
    }

    /** Show where the page is new. After a reload that waits until the page is there again. */
    function light(): void {
      if (glow.length > 0) tell("flash", { pins: glow });
      glow = [];
    }

    /** Words typed over others in the page: done at once where they stand in the code once, else by whoever makes the changes. */
    async function retype(name: string, from: string, to: string): Promise<void> {
      const one = [...notes, ...working].find((other) => other.id === name), order = { port: site!.port, at: here, from, to, part: one?.part };
      if (!one || going() || sending) { tell("typed", { id: name, ok: false }); message = { text: "Wait for the change that is being made, then type it again.", tone: "bad" }; return draw(); }
      sending = true;
      message = { text: "Changing the words…", tone: "" };
      draw();
      const got = await call<{ places: number; change: PointChange | null }>(api, "POST", { action: "words", ...order });
      sending = false;
      message = null;
      notes = notes.filter((other) => other !== one);
      if (got.ok && got.data.change) {
        current = got.data.change.id;
        changes = [got.data.change, ...changes];
        tell("typed", { id: name, ok: true });
        pins();
        return draw();
      }
      if (!got.ok) { tell("typed", { id: name, ok: false }); message = { text: got.error.message, tone: "bad" }; pins(); return draw(); }
      /* In more than one place, or in none as it stands: somebody has to read the code. The new words stay on the page meanwhile. */
      typed = name;
      one.text = `Change the words "${from}" to "${to}". Nothing else.`;
      if (!(await begin({ notes: [{ text: one.text, part: one.part, at: one.at }] }, [one]))) { tell("typed", { id: name, ok: false }); typed = null; }
    }

    /* ── the line under the site ───────────────────────────────────────── */

    const act = async (self: HTMLButtonElement, label: string, body: object): Promise<void> => {
      const got = await busy(self, label, () => call<PointChange & { left?: string[] }>(api, "POST", body));
      if (!got.ok) { message = { text: got.error.message, tone: "bad" }; return draw(); }
      const was = going();
      changes = changes.map((one) => (one.id === got.data.id ? got.data : one));
      message = got.data.left?.length ? { text: `Left as it is, because it was changed again since: ${got.data.left.join(", ")}.`, tone: "" } : null;
      if (was && got.data.id === current) return ended();
      if (!live) reload();
      draw();
    };
    const undoButton = (one: PointChange): HTMLButtonElement => {
      const self = button(one.undone ? "Put it back" : "Undo", "wb-btn--small", (it) => void act(it, one.undone ? "Putting it back…" : "Undoing…", { action: one.undone ? "redo" : "undo", id: one.id }));
      self.disabled = going() || sending;
      return self;
    };

    function draw(): void {
      drawPast();
      if (!site) return;
      const now = change(), ready = notes.filter((one) => one.text.trim() !== ""), bar: { text: string; tone: string; time?: boolean } = { text: "", tone: "" }, buttons: HTMLElement[] = [];
      /* Why something did not work comes before the notes that are back because of it. */
      const failed = now !== undefined && now.status !== "done" && !now.undone && now.id !== passed;
      if (going() || sending) {
        Object.assign(bar, { text: message?.text ?? (now?.going ? stageWords(now) : "Keeping your files as they are now, so this can be undone"), tone: "live", time: now?.going });
        if (next) bar.text += `. ${plural(ready.length, "more note")} after this`;
        if (now?.going) buttons.push(button("Stop", "wb-btn--small", (self) => void act(self, "Stopping…", { action: "stop", id: now.id })));
      } else if (message) {
        Object.assign(bar, message);
        if (!heard) buttons.push(button("Reload", "wb-btn--small", () => { message = null; reload(); draw(); }));
      } else if (trouble && trouble !== ignored) {
        Object.assign(bar, { text: `The page reports an error: ${trouble}`, tone: "bad" });
        buttons.push(button("Fix it", "wb-btn--main wb-btn--small", () => void begin({ kind: "fix", error: trouble }, [])), button("Leave it", "wb-btn--small", () => { ignored = trouble; draw(); }));
      } else if (opening) Object.assign(bar, { text: "Opening your site. The first time, this takes a few seconds.", tone: "live" });
      else if (open) bar.text = small.matches ? "Write what should change, then press Change it." : "Enter sends it. Shift and Enter starts a new line.";
      else if (ready.length > 0 && !failed) Object.assign(bar, { text: `${plural(ready.length, "note")} written. Click another part to add to ${ready.length === 1 ? "it" : "them"}.`, tone: "" });
      else if (now) {
        const { text, tone } = outcome(now);
        Object.assign(bar, { text: lines(now) ? `${text} ${lines(now)}.` : text, tone });
        if (now.files > 0) buttons.push(button("See changes", "wb-btn--small", () => { past.hidden = false; drawPast(); past.querySelector<HTMLButtonElement>("[data-pt-see]")?.click(); }), undoButton(now));
      } else bar.text = on ? "Click a part of your site and write what should change. Double-click words to type over them." : "Your site works as usual now. Press Point to choose parts of it again.";
      if (ready.length > 0 && !open && !going() && !sending) buttons.unshift(button(failed ? "Try again" : ready.length === 1 ? "Change it" : `Change all ${ready.length}`, "wb-btn--main wb-btn--small", () => void send()));
      line.dataset.tone = bar.tone;
      const time = el("span", "wb-mono pt-dock__time");
      line.replaceChildren(el("span", "pt-dock__dot"), ...(bar.time ? [time] : []), el("span", "", bar.text));
      acts.replaceChildren(...buttons);
      tick();
      for (const one of root.querySelectorAll<HTMLButtonElement>("[data-pt-mode]")) one.setAttribute("aria-pressed", String((one.dataset.ptMode === "point") === on));
      for (const one of root.querySelectorAll<HTMLButtonElement>("[data-pt-size]")) one.setAttribute("aria-pressed", String((one.dataset.ptSize === "phone") === phone));
      if (document.activeElement !== address) address.value = here;
      tab.href = origin + here;
      /* Until the free AI has worked here once: who sees the code has to be known before, not after. */
      at("free").hidden = who.value !== "free" || changes.some((one) => one.agent === "free");
      drawNote();
      place();
    }
    function tick(): void {
      const time = line.querySelector(".pt-dock__time"), now = change();
      if (time && now?.going) time.textContent = clock(now.workedMs + (Date.now() - drawnAt));
    }
    let drawnAt = Date.now(), seen = "";
    setInterval(() => { if (!root.hidden) tick(); }, 500);

    /** What was changed before, with its files and its undo. Drawn again only when something about it is new. */
    function drawPast(): void {
      drawnAt = Date.now();
      const mine = changes.filter((one) => !site || one.folder === site.folder);
      changes_.textContent = mine.length > 0 ? `Changes ${mine.length}` : "Changes";
      changes_.setAttribute("aria-expanded", String(!past.hidden));
      const key = JSON.stringify([past.hidden, going() || sending, mine.map((one) => [one.id, one.status, one.stage, one.undone, one.files])]);
      if (key === seen) return;
      seen = key;
      if (past.hidden) return;
      const git = mine.find((one) => one.git)?.git;
      at("past-git").hidden = git === undefined;
      at("past-list").replaceChildren(...(mine.length === 0 ? [el("p", "wb-fine", "Nothing yet. What you change here is listed with its files, and can be undone one by one.")] : mine.map((one) => {
        const box = el("div", "rc-more"), card = el("article", "pt-change"), end = outcome(one), see = changesButton(`${api}?change=${one.id}`, box, () => card);
        see.button.dataset.ptSee = "";
        card.append(
          el("h4", "pt-change__title", headline(one)),
          el("p", "wb-row__sub", [one.agent ? { free: "Free AI", claude: "Claude Code", codex: "Codex" }[one.agent] : "Typed by you", ago(one.createdAt), lines(one)].filter(Boolean).join(", ")),
          ...(one.going ? [el("p", "wb-fine", "Being made now.")] : one.undone || end.tone !== "good" ? [el("p", "wb-fine", end.text)] : []),
          ...(one.files > 0 && !one.going ? [el("div", "wb-card__row", see.button, undoButton(one)), box] : []),
        );
        return card;
      })));
    }

    const drawWho = (): void => {
      const before = keep("who") ?? firstAgent(agents ?? null);
      for (const option of who.options) { const agent = option.value.split("/")[0] as PointAgent; option.disabled = agent !== "free" && agents !== null && agents !== undefined && !agents[agent].installed; }
      who.value = before;
      if (who.selectedIndex < 0 || who.selectedOptions[0]!.disabled) who.value = "free";
    };

    /* ── what the frame says ───────────────────────────────────────────── */

    window.addEventListener("message", (event: MessageEvent) => {
      if (!frame || event.source !== frame.contentWindow || event.origin !== origin || event.data?.cubs !== "point") return;
      const m = event.data as { said: string; id?: string; part?: Note["part"]; at?: string; path?: string; live?: boolean; boxes?: typeof boxes; box?: number[]; from?: string; to?: string | null; text?: string; ok?: boolean };
      if (m.said === "hello") {
        clearTimeout(silent);
        heard = fresh = true;
        opening = false;
        live = m.live === true;
        trouble = "";
        if (message?.tone === "bad" && !going()) message = null;
        if (open) write(null);
        settle();
        light();
        pins();
        draw();
      } else if (m.said === "at") {
        here = pathFrom(String(m.path ?? "/")).split("#")[0]!;
        keep(`path:${id}:${site?.folder}`, here);
        pins();
        draw();
      } else if (m.said === "picked" && m.id && m.part) {
        message = null;
        boxes[m.id] = m.box ?? null;
        const before = notes.find((one) => one.id === m.id), one: Note = before ?? { id: m.id, text: "", part: null, at: here, where: null };
        /* One that is being worked on already is left alone. */
        if (working.some((other) => other.id === m.id)) return pins();
        Object.assign(one, { part: m.part, where: null });
        write(one);
        void lookUp(one);
      } else if (m.said === "boxes" && m.boxes) { boxes = m.boxes; place(); }
      else if (m.said === "typing") { if (open?.id === m.id) { form.hidden = true; open = null; } frame.focus(); message = { text: "Type the new words, then press Enter. Escape leaves them as they were.", tone: "" }; draw(); }
      else if (m.said === "typed" && m.id) {
        message = null;
        if (typeof m.to === "string") return void retype(m.id, String(m.from ?? ""), m.to);
        notes = notes.filter((one) => one.id !== m.id || one.text.trim() !== "");
        pins();
        draw();
      } else if (m.said === "shown") { if (!m.ok) reload(); }
      else if (m.said === "trouble") { trouble = String(m.text ?? ""); draw(); }
      else if (m.said === "toggle") point(!on);
      else if (m.said === "escape") { if (open) write(null); else point(false); }
    });

    /* ── the controls ──────────────────────────────────────────────────── */

    const point = (value: boolean): void => { on = value; if (!on && open) write(null); settle(); draw(); };
    function reload(): void {
      if (heard) { tell("reload"); waitForIt(); }
      /* No page came yet, so its ticket may not have arrived either, and is good for a minute only. */
      else if (opening && site) void openSite(site);
      else if (frame) go(here);
    }
    at("look").addEventListener("click", (event) => void busy(event.currentTarget as HTMLButtonElement, "Looking…", look));
    at("sites").addEventListener("click", closeSite);
    at("back").addEventListener("click", () => tell("back"));
    at("reload").addEventListener("click", () => { message = null; reload(); draw(); });
    at("go").addEventListener("submit", (event) => { event.preventDefault(); if (frame) { here = pathFrom(address.value); address.blur(); go(here); } });
    at("whole").addEventListener("click", () => write({ id: Math.random().toString(36).slice(2, 10), text: "", part: null, at: here, where: [] }));
    at("wider").addEventListener("click", () => open && tell("wider", { id: open.id }));
    at("type").addEventListener("click", () => open && tell("type", { id: open.id }));
    at("note-close").addEventListener("click", () => { if (open) open.text = ""; write(null); });
    at("more").addEventListener("click", () => write(null));
    changes_.addEventListener("click", () => { past.hidden = !past.hidden; drawPast(); if (!past.hidden) past.querySelector<HTMLElement>("button")?.focus(); });
    at("past-close").addEventListener("click", () => { past.hidden = true; drawPast(); changes_.focus(); });
    at("past-review").addEventListener("click", () => goTo("changes"));
    at("make").addEventListener("click", () => goTo("make"));
    for (const one of root.querySelectorAll<HTMLButtonElement>("[data-pt-mode]")) one.addEventListener("click", () => point(one.dataset.ptMode === "point"));
    for (const one of root.querySelectorAll<HTMLButtonElement>("[data-pt-size]")) one.addEventListener("click", () => { phone = one.dataset.ptSize === "phone"; draw(); });
    who.addEventListener("change", () => { keep("who", who.value); draw(); });
    words.addEventListener("input", () => { if (open) open.text = words.value; say(at("note-status"), ""); });
    words.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { event.stopPropagation(); return write(null); }
      /* A phone's keyboard has no other way to a new line. */
      if (event.key !== "Enter" || event.shiftKey || event.isComposing || (small.matches && !event.ctrlKey && !event.metaKey)) return;
      event.preventDefault();
      void send();
    });
    form.addEventListener("submit", (event) => { event.preventDefault(); void send(); });
    root.addEventListener("keydown", (event) => { if (event.key === "." && (event.ctrlKey || event.metaKey) && site) { event.preventDefault(); point(!on); } });
    new ResizeObserver(place).observe(stage);

    return { load: () => { if (site) { void read("").then(draw); poll(); } else void look(); } };
  });
}
