/**
 * The Make page: write an idea, watch it being built, try it, ask for changes, and put it online for anyone with the link.
 *
 * The work goes on at the computer (src/lib/workbench/make-programs.ts). While something is being made this page asks how it stands
 * every few seconds, only while it is on screen. The finished page is shown in the same locked frame visitors get.
 */
import { play, type Player } from "./made-frame.ts";
import { ideaWaiting, takeIdea } from "./made-idea.ts";
import { headline, NAME, onlineState, outcome, repairFor, stageWords, type Make, type MakeAgent } from "./make-core.ts";
import { clock, STEP } from "./race-core.ts";
import { goTo } from "./shell.ts";
import { busy, button, call, copyRow, el, page, plural, say } from "./wb-core.ts";
import type { MadePage } from "../lib/workbench/make.ts";

interface Listed { makes: Make[]; online: MadePage[]; agents: Record<"claude" | "codex", { installed: boolean; signedIn: boolean }> | null }
interface Opened { html: string; print: string }

const POLL_MS = 2500;
const CARD = { w: 1200, h: 630, most: 170 * 1024 };

/** An idea was written on a public page, and no computer is open yet: open the only one, or say why to choose. */
export function continueIdea(): void {
  const title = document.querySelector<HTMLElement>("[data-home-choose]");
  if (!title || ideaWaiting() === null) return;
  const computers = [...document.querySelectorAll<HTMLAnchorElement>("a.citem")];
  if (computers.length === 1) location.replace(`${computers[0]!.href}#make`);
  else title.textContent = "Choose a computer to make it on";
}

/** The link's preview: what the page shows right now, and where it was made. Null when the browser cannot draw it. */
async function drawCard(shot: string | null): Promise<string | null> {
  if (!shot) return null;
  try {
    const image = new Image();
    image.src = shot;
    await image.decode();
    await document.fonts.load("500 26px Geist").catch(() => undefined);
    const canvas = document.createElement("canvas"), pen = canvas.getContext("2d")!;
    canvas.width = CARD.w;
    canvas.height = CARD.h;
    const scale = Math.max(CARD.w / image.width, CARD.h / image.height), w = image.width * scale, h = image.height * scale;
    pen.drawImage(image, (CARD.w - w) / 2, (CARD.h - h) / 2, w, h);
    pen.font = "500 26px Geist, sans-serif";
    const words = "Made on Cubs", wide = pen.measureText(words).width + 44;
    pen.fillStyle = "rgb(23 22 21 / 88%)";
    pen.beginPath();
    pen.roundRect(28, CARD.h - 28 - 54, wide, 54, 27);
    pen.fill();
    pen.fillStyle = "#f4f1ee";
    pen.textBaseline = "middle";
    pen.fillText(words, 50, CARD.h - 28 - 26);
    for (const quality of [0.86, 0.7, 0.5, 0.3]) {
      const data = canvas.toDataURL("image/jpeg", quality).split(",")[1] ?? "";
      if (data.length * 0.75 < CARD.most) return data;
    }
  } catch { /* the site draws a plain one instead */ }
  return null;
}

export function wireMake(): void {
  page("make", ({ root, id, running, note }) => {
    const api = `/api/machines/${id}/make`;
    const at = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-mk-${name}]`)!;
    const form = at<HTMLFormElement>("form"), idea = at<HTMLTextAreaElement>("idea"), status = at("status"), start = at<HTMLButtonElement>("start"), another = at<HTMLButtonElement>("new");
    const stage = at("stage"), work = at("work"), result = at("result"), view = at("view"), problem = at("problem"), change = at<HTMLFormElement>("change"), ask = at<HTMLTextAreaElement>("ask"), who = at<HTMLSelectElement>("who"), changeStatus = at("change-status");
    const goOnline = at<HTMLButtonElement>("online"), undo = at<HTMLButtonElement>("undo"), stop = at<HTMLButtonElement>("stop");
    const dialog = at<HTMLDialogElement>("dialog"), name = at<HTMLInputElement>("name"), showIdea = at<HTMLInputElement>("show-idea"), dialogNote = at("note"), go = at<HTMLButtonElement>("go"), shot = at<HTMLImageElement>("shot"), link = at("link");

    let makes: Make[] = [], online: MadePage[] = [], agents: Listed["agents"] = null;
    let shown: string | null = null, timer = 0, ticking = 0, seenAt = 0, looks = 0;
    /** The page in the frame: which make, which version of it, and exactly what. */
    let open: { key: string; player: Player; page: Opened } | null = null;
    let card: string | null = null;

    const current = (): Make | undefined => makes.find((make) => make.id === shown);
    const chosen = (): MakeAgent => (form.elements.namedItem("agent") as RadioNodeList).value as MakeAgent;
    const onlineOf = (make: Make) => online.find((one) => one.makeId === make.id);
    const closeView = (): void => { open?.player.close(); open = null; };

    function put(make: Make): void {
      makes = [make, ...makes.filter((one) => one.id !== make.id)].sort((a, b) => b.createdAt - a.createdAt);
      seenAt = Date.now();
    }
    /** Do something to the one on screen and draw what came back. */
    async function act(self: HTMLButtonElement, label: string, body: Record<string, unknown>, line: HTMLElement): Promise<boolean> {
      say(line, "");
      const got = await busy(self, label, () => call<Make>(api, "POST", body));
      if (!got.ok) { say(line, got.error.message, "bad"); return false; }
      put(got.data);
      shown = got.data.id;
      draw();
      return true;
    }

    async function look(make: Make): Promise<void> {
      const key = `${make.id} ${make.endedAt}`;
      if (open?.key === key) return;
      closeView();
      problem.hidden = true;
      const got = await call<Opened>(`${api}?page=${make.id}`);
      if (current()?.id !== make.id) return;
      if (!got.ok) { say(problem.querySelector("p")!, got.error.message, "bad"); problem.hidden = false; return; }
      const player = play(view, got.data.html, headline(make), (error) => {
        problem.hidden = false;
        problem.dataset.error = error;
        say(problem.querySelector("p")!, `The page reported a mistake while it ran: ${error}`);
      });
      delete problem.dataset.error;
      open = { key, player, page: got.data };
      drawOnline(make);
    }

    function drawOnline(make: Make): void {
      const page = onlineOf(make), state = onlineState(page, open?.page.print ?? "");
      goOnline.textContent = state === "no" ? "Put it online" : state === "older" ? "Update it online" : "Change its name or picture";
      goOnline.classList.toggle("wb-btn--main", state !== "same");
      at("where").replaceChildren(...(page ? [copyRow(`${location.origin}${page.path}`)] : []));
      at("where").hidden = !page;
      say(at("older"), state === "older" && open ? "The link still shows the version from before." : "");
    }

    function draw(): void {
      const make = current();
      form.hidden = !running || make !== undefined;
      another.hidden = !running || make === undefined;
      stage.hidden = make === undefined;
      clearInterval(ticking);
      if (make) {
        /* Until the page has named itself, the idea is its name, and once is enough. */
        at("title").textContent = make.title;
        at("title").hidden = make.title === "";
        at("about").textContent = make.idea;
        work.hidden = !make.going;
        result.hidden = make.going || !make.ready;
        const ended = outcome(make), line = at("ended");
        line.hidden = ended === null;
        if (ended) say(line, ended.text, ended.tone);
        at("again").hidden = make.going || make.ready;
        if (make.going) {
          closeView();
          at("stage-words").textContent = stageWords(make);
          const tick = (): void => { at("clock").textContent = clock(make.workedMs + Date.now() - seenAt); };
          tick();
          ticking = window.setInterval(tick, 1000);
          at("feed").replaceChildren(...make.feed.slice(-6).map((step) => el("li", /^(?:run|edit|read)$/.test(step.kind) ? "wb-mono" : "", STEP[step.kind] ? el("b", "", `${STEP[step.kind]} `) : null, step.text)));
        } else if (make.ready) {
          at("by").textContent = `Made with ${make.agent === "free" ? "the free AI" : NAME[make.agent]} in ${clock(make.madeMs)}. The file is ${make.folder}/index.html on this computer.`;
          undo.hidden = !make.undo;
          who.value = make.agent;
          void look(make);
          drawOnline(make);
        }
      } else closeView();

      const past = makes.filter((one) => one.id !== shown);
      at("past").hidden = past.length === 0;
      at("past-list").replaceChildren(...past.map((one) => {
        const row = button(headline(one), "", () => { shown = one.id; draw(); root.scrollIntoView({ block: "start" }); });
        row.className = "wb-row rc-past";
        row.replaceChildren(el("span", "wb-row__main", el("span", "wb-row__name", headline(one)), el("span", "wb-row__sub", one.idea.slice(0, 140))), Object.assign(el("span", "wb-tag", one.going ? "Being made" : onlineOf(one) ? "Online" : one.ready ? "Ready" : "Not finished")));
        (row.lastElementChild as HTMLElement).dataset.tone = one.going ? "live" : onlineOf(one) ? "good" : "";
        return row;
      }));
      at("pages").hidden = online.length === 0;
      at("pages-list").replaceChildren(...online.map((one) => {
        const title = el("a", "wb-row__name", one.title);
        title.href = one.path;
        title.target = "_blank";
        title.rel = "noopener";
        const off = button("Take offline", "wb-btn--small wb-btn--danger", async (self) => {
          const done = await busy(self, "Taking it offline…", () => call(`/api/made/${one.id}`, "DELETE"));
          if (!done.ok) note(done.error.message, "bad");
          online = online.filter((other) => other.id !== one.id || !done.ok);
          draw();
        });
        off.setAttribute("aria-label", `Take ${one.title} offline`);
        return el("div", "wb-row", el("span", "wb-row__main", title, el("span", "wb-row__sub", `opened ${plural(one.plays, "time")}`)), off, copyRow(`${location.origin}${one.path}`));
      }));
      for (const input of form.querySelectorAll<HTMLInputElement>("input[name='agent']")) {
        const here = input.value === "free" ? null : agents?.[input.value as "claude" | "codex"];
        input.disabled = here !== null && here?.installed === false;
        const line = input.closest("label")!.querySelector<HTMLElement>("[data-mk-state]");
        if (line && here) line.textContent = !here.installed ? "Not installed yet. See Agents & Tools." : here.signedIn ? "Signed in. Uses your own account." : "Sign in to it in a terminal first.";
      }
    }

    async function load(setup = false): Promise<void> {
      clearTimeout(timer);
      if (!running) {
        const got = await call<{ online: MadePage[] }>("/api/made");
        if (got.ok) { online = got.data.online; draw(); }
        return;
      }
      /* A new computer installs Claude Code and Codex by itself in its first minutes, so look again for them a few times. */
      const missing = agents !== null && !(agents.claude.installed && agents.codex.installed);
      const got = await call<Listed>(`${api}${setup || agents === null || (missing && !makes.some((make) => make.going)) ? "?setup=1" : ""}`);
      if (got.ok) {
        ({ makes, online } = got.data);
        agents = got.data.agents ?? agents;
        seenAt = Date.now();
        shown ??= makes.find((make) => make.going)?.id ?? null;
        note("");
        draw();
      } else note(got.error.message, "bad");
      const next = (ms: number): void => { timer = window.setTimeout(() => { if (!root.hidden && !document.hidden) void load(); }, ms); };
      if (makes.some((make) => make.going) || !got.ok) next(POLL_MS);
      else if (agents && !(agents.claude.installed && agents.codex.installed) && looks++ < 9) next(20_000);
    }
    document.addEventListener("visibilitychange", () => { if (!document.hidden && !root.hidden && makes.some((make) => make.going)) void load(); });
    /* Leaving the page also ends what the made page is playing. */
    document.addEventListener("cubs:view", (event) => { if ((event as CustomEvent<string>).detail !== "make") { closeView(); clearInterval(ticking); } });

    for (const chip of root.querySelectorAll<HTMLButtonElement>("[data-mk-try]")) chip.addEventListener("click", () => { idea.value = chip.dataset.mkTry ?? ""; say(status, ""); idea.focus(); });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (idea.value.trim() === "") { say(status, "Write what you want to make.", "bad"); return idea.focus(); }
      if (await act(start, "Starting…", { action: "start", idea: idea.value, agent: chosen() }, status)) { idea.value = ""; void load(); }
    });
    another.addEventListener("click", () => { shown = null; draw(); idea.focus(); });
    const again = async (self: HTMLButtonElement, text: string, line: HTMLElement): Promise<void> => {
      if (await act(self, "Starting…", { action: "change", id: shown, ask: text, agent: who.value }, line)) { ask.value = ""; void load(); }
    };
    change.addEventListener("submit", (event) => {
      event.preventDefault();
      if (ask.value.trim() === "") { say(changeStatus, "Write what should change.", "bad"); return ask.focus(); }
      void again(at<HTMLButtonElement>("change-go"), ask.value, changeStatus);
    });
    at<HTMLButtonElement>("repair").addEventListener("click", (event) => {
      if (problem.dataset.error) void again(event.currentTarget as HTMLButtonElement, repairFor(problem.dataset.error), changeStatus);
      else { closeView(); draw(); }
    });
    at<HTMLButtonElement>("again").addEventListener("click", () => { const make = current(); shown = null; idea.value = make?.idea ?? ""; draw(); idea.focus(); });
    stop.addEventListener("click", () => void act(stop, "Stopping…", { action: "stop", id: shown }, at("ended")));
    undo.addEventListener("click", async () => { if (open) open.key = ""; await act(undo, "One moment…", { action: "undo", id: shown }, changeStatus); });
    at<HTMLButtonElement>("restart").addEventListener("click", () => { problem.hidden = true; open?.player.restart(); });
    at<HTMLButtonElement>("delete").addEventListener("click", async (event) => {
      const self = event.currentTarget as HTMLButtonElement;
      if (self.dataset.sure !== "1") { self.dataset.sure = "1"; self.textContent = "Press again to delete"; setTimeout(() => { delete self.dataset.sure; self.textContent = "Delete"; }, 4000); return; }
      delete self.dataset.sure;
      const gone = shown, got = await busy(self, "Deleting…", () => call(api, "POST", { action: "delete", id: gone }));
      self.textContent = "Delete";
      if (!got.ok) return say(changeStatus, got.error.message, "bad");
      makes = makes.filter((make) => make.id !== gone);
      shown = null;
      draw();
    });

    /* ── putting it online ─────────────────────────────────────────────── */
    const tell = (words: string, tone: "" | "bad" = ""): void => { say(dialogNote, words, tone); dialogNote.hidden = words === ""; };
    const takeShot = async (): Promise<void> => {
      shot.hidden = true;
      card = await drawCard((await open?.player.picture()) ?? null);
      shot.hidden = card === null;
      if (card) shot.src = `data:image/jpeg;base64,${card}`;
    };
    goOnline.addEventListener("click", async () => {
      const make = current();
      if (!make || !open) return;
      await busy(goOnline, "One moment…", takeShot);
      const page = onlineOf(make);
      name.value = page?.title ?? make.title;
      showIdea.checked = page ? page.idea !== null : true;
      at("dialog-idea").textContent = make.idea;
      at("before").hidden = false;
      link.replaceChildren();
      go.hidden = false;
      go.textContent = page ? "Update it" : "Put it online";
      at("dialog-title").textContent = page ? "Update the page online" : "Put it online";
      tell("");
      dialog.showModal();
    });
    go.addEventListener("click", async () => {
      const make = current();
      if (!make || !open) return;
      const got = await busy(go, "Putting it online…", () => call<MadePage>(api, "POST", { action: "publish", id: make.id, print: open!.page.print, title: name.value, showIdea: showIdea.checked, picture: card }));
      if (!got.ok) return tell(got.error.message, "bad");
      online = [got.data, ...online.filter((one) => one.id !== got.data.id)];
      const url = `${location.origin}${got.data.path}`;
      const see = el("a", "wb-btn wb-btn--small", "Open the page"), post = el("a", "wb-btn wb-btn--small", "Post on X");
      see.href = got.data.path;
      post.href = `https://x.com/intent/post?text=${encodeURIComponent(`${got.data.title}\n`)}&url=${encodeURIComponent(url)}`;
      see.target = post.target = "_blank";
      see.rel = post.rel = "noopener";
      at("before").hidden = true;
      go.hidden = true;
      at("dialog-title").textContent = "It is online";
      tell("");
      link.replaceChildren(el("p", "wb-dlg__text", "Anyone with the link can open it, also while this computer is paused."), copyRow(url), el("div", "rc-share__acts", see, post));
      draw();
    });

    if (running && ideaWaiting() !== null) idea.value = takeIdea() ?? "";
    draw();
    return { load: () => void load(true) };
  });

  /* An idea came along from a public page, and a running computer is open: this is where it goes. */
  const here = document.querySelector<HTMLElement>('[data-wb="make"]');
  if (here?.dataset.running === "1" && here.hidden && here.querySelector<HTMLTextAreaElement>("[data-mk-idea]")?.value) goTo("make");
}
