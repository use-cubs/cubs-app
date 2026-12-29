/**
 * The Backup agent page: switch it on, choose who may take over, hand over a conversation that is open, and follow what was
 * handed over.
 *
 * All of it happens at the computer (src/lib/workbench/backup-programs.ts), also with this page closed. While a backup is at
 * work the page asks how it goes every few seconds, and otherwise now and then, only while it is on screen.
 */
import { about, chain, CODEX_TROUBLE, cover, earlier, fileWords, isGoing, missedWords, NAME, readiness, standing, type Backup, type Light, type Run, type Talk, type View } from "./backup-core.ts";
import { clock, STEP } from "./race-core.ts";
import { busy, button, call, el, page, plural, say } from "./wb-core.ts";

const GOING_MS = 3000, QUIET_MS = 15_000;
const WHO: readonly Backup[] = ["claude", "codex", "free"];

export function wireBackupAgent(): void {
  page("backup-agent", ({ root, id, running, note }) => {
    const api = `/api/machines/${id}/backup-agent`;
    const at = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-bk-${name}]`)!;
    const form = at<HTMLFormElement>("form"), status = at("status"), missed = at("missed"), codex = at("codex"), dialog = at<HTMLDialogElement>("dialog");
    const boxes = [...form.querySelectorAll<HTMLInputElement>("input")], box = (name: string) => boxes.find((one) => one.name === name)!;

    let view: View | null = null, timer = 0, asked = 0;
    /** How far the computer's clock is ahead of this one. */
    let ahead = 0;
    /** Each handover's card, and what was drawn on it: one that did not change is left as it is, with whatever has the focus. */
    const cards = new Map<string, { node: HTMLElement; drawn: string }>();
    let talksDrawn = "";

    const mark = (who: Backup): Node => root.querySelector<HTMLTemplateElement>(`[data-bk-mark="${who}"]`)!.content.cloneNode(true);

    function drawForm(now: View): void {
      form.hidden = false;
      box("on").checked = now.on;
      at("word").textContent = now.on ? "Backup agent is on" : "Backup agent is off";
      at("what").textContent = now.on ? cover(now) : "Switch it on, and the work goes on when a limit is reached, also when you are asleep.";
      for (const who of WHO) {
        box(who).checked = now.may[who];
        const state = readiness(now, who);
        at(`state-${who}`).textContent = state.text;
        at(`state-${who}`).dataset.ready = String(state.ready);
      }
      codex.hidden = !now.on || now.codex === "";
      if (now.codex) say(codex, CODEX_TROUBLE[now.codex], "bad");
    }

    function talkRow(talk: Talk): HTMLElement {
      const hand = button("Hand over", "wb-btn--small", async (self) => {
        say(status, "");
        const got = await busy(self, "Handing over…", () => call<{ id: string }>(api, "POST", { action: "hand", session: talk.session }));
        if (!got.ok) return note(got.error.message, "bad");
        note("");
        await load();
        cards.get(got.data.id)?.node.scrollIntoView({ block: "nearest" });
      });
      const taken = view!.runs.some((run) => isGoing(run) && run.session === talk.session);
      hand.disabled = talk.busy || taken;
      hand.setAttribute("aria-label", `Hand over ${talk.title || `the conversation in ${talk.folder}`}`);
      const now = taken ? "a backup is at work on it" : talk.busy ? "at work or waiting for your answer: press Esc there first" : "";
      const where = [NAME[talk.agent], talk.terminal && `terminal ${talk.terminal}`, talk.folder, now].filter(Boolean).join(" · ");
      const early = talk.early && !taken ? el("span", "wb-row__sub", "It began before Backup agent was switched on, so it can't hand over by itself. Type /new there to begin one that can, or hand it over here.") : null;
      return el("div", "wb-row", el("span", "bk-mark", mark(talk.agent)), el("span", "wb-row__main", el("span", "wb-row__name", talk.title || "Nothing was asked yet"), el("span", "wb-row__sub", where), early), hand);
    }
    function drawTalks(now: View): void {
      const next = JSON.stringify([now.talks, now.runs.filter(isGoing).map((run) => run.session)]);
      if (next === talksDrawn) return;
      talksDrawn = next;
      at("talks").replaceChildren(...now.talks.map(talkRow));
      at("none").hidden = now.talks.length > 0;
    }

    function runCard(run: Run): HTMLElement {
      const live = isGoing(run), last = run.rounds.at(-1), state = standing(run), all = chain(run);
      const pass = el("span", "bk-pass", ...all.flatMap((who, i) => [...(i > 0 ? [el("span", "bk-pass__line")] : []), el("span", "bk-mark", mark(who))]));
      pass.setAttribute("role", "img");
      pass.setAttribute("aria-label", all.map((who) => NAME[who]).join(", then "));
      const tag = el("span", "wb-tag", state.text);
      if (state.tone) tag.dataset.tone = state.tone;
      const time = el("span", "rc-lane__time");
      if (last) {
        time.dataset.from = String(last.startedAt);
        time.textContent = clock((last.endedAt ?? Date.now() + ahead) - last.startedAt);
        if (live) time.dataset.running = "";
      }
      const card = el("article", "bk-run", el("div", "bk-run__head", pass, tag, time), el("div", "", el("h4", "bk-run__title", run.title || "A conversation"), el("p", "wb-row__sub", about(run))));
      card.dataset.live = String(live);

      if (live) {
        const steps = run.feed.slice(-5);
        card.append(el("ul", "rc-feed", ...(steps.length === 0 ? [el("li", "", run.status === "waiting" ? "Another backup is at work. This one is next." : "Starting…")] : steps.map((step) => el("li", step.kind === "say" ? "" : "wb-mono", STEP[step.kind] ? el("b", "", `${STEP[step.kind]} `) : null, step.text)))));
      } else {
        for (const line of earlier(run)) card.append(el("p", "rc-lane__why", line));
        if (last?.note && last.status !== "stopped") card.append(el("p", "rc-lane__why", `${NAME[last.agent]} stopped. ${last.note}`));
        if (last?.summary) card.append(el("p", "rc-lane__say", last.summary.slice(0, 900)));
        if (last && last.files.length > 0) card.append(el("p", "bk-run__files", el("b", "", `${plural(last.files.length + last.more, "file")} changed`), el("span", "wb-mono", fileWords(last))));
        if (last && last.left.length > 0) card.append(el("p", "bk-run__files", el("b", "", "Left for you, because it needs your yes"), el("span", "wb-mono", last.left.join("\n"))));
        if (last) card.append(el("p", "wb-row__sub", run.told ? `${NAME[run.from]} has heard what was done.` : `${NAME[run.from]} hears what was done as soon as it goes on.`));
      }

      const acts = el("div", "rc-lane__acts");
      if (run.open) acts.append(button("Open terminal", "wb-btn--small", () => document.dispatchEvent(new CustomEvent("cubs:show-terminal", { detail: { name: run.terminal } }))));
      if (live) acts.append(button("Stop", "wb-btn--small wb-btn--danger", (self) => void act(self, "Stopping…", { action: "stop", id: run.id })));
      else {
        acts.append(button("What it was told", "wb-btn--small", (self) => void brief(self, run)));
        acts.append(button("Delete", "wb-btn--small wb-btn--danger", (self) => {
          if (self.dataset.sure === "1") return void act(self, "Deleting…", { action: "delete", id: run.id });
          self.dataset.sure = "1";
          self.textContent = "Delete this record?";
          setTimeout(() => { delete self.dataset.sure; if (!self.disabled) self.textContent = "Delete"; }, 4000);
        }));
      }
      card.append(acts);
      return card;
    }

    function drawRuns(now: View): void {
      drawTalks(now);
      missed.hidden = now.missed === null;
      if (now.missed) say(missed, missedWords(now.missed), now.missed.back ? "" : "bad");
      for (const old of cards.keys()) if (!now.runs.some((run) => run.id === old)) cards.delete(old);
      for (const run of now.runs) {
        const drawn = JSON.stringify(run);
        if (cards.get(run.id)?.drawn !== drawn) cards.set(run.id, { node: runCard(run), drawn });
      }
      const nodes = now.runs.map((run) => cards.get(run.id)!.node), list = at("runs");
      if (nodes.length !== list.childElementCount || nodes.some((node, i) => node !== list.children[i])) list.replaceChildren(...nodes);
      at("past").hidden = nodes.length === 0;
    }

    function draw(): void {
      if (!view) return;
      drawForm(view);
      at("open").hidden = !view.on;
      drawRuns(view);
    }

    function take<T extends Light>(got: T): T {
      ahead = got.now - Date.now();
      return got;
    }
    async function brief(self: HTMLButtonElement, run: Run): Promise<void> {
      const got = await busy(self, "Reading…", () => call<{ text: string }>(`${api}?brief=${run.id}`));
      if (!got.ok) return note(got.error.message, "bad");
      at("brief").textContent = got.data.text || "Nothing was kept.";
      dialog.showModal();
    }
    async function act(self: HTMLButtonElement, label: string, body: Record<string, unknown>): Promise<void> {
      asked += 1;
      const got = await busy(self, label, () => call<Light>(api, "POST", body));
      if (!got.ok) return note(got.error.message, "bad");
      note("");
      if (view) Object.assign(view, take(got.data));
      if (view) drawRuns(view);
      wait();
    }

    form.addEventListener("submit", (event) => event.preventDefault());
    form.addEventListener("change", async () => {
      if (!view) return;
      asked += 1;
      const wanted = Object.fromEntries(boxes.map((one) => [one.name, one.checked]));
      for (const one of boxes) one.disabled = true;
      say(status, "Saving…");
      const got = await call<View>(api, "POST", { action: "set", ...wanted });
      for (const one of boxes) one.disabled = false;
      say(status, got.ok ? "" : got.error.message, got.ok ? "" : "bad");
      if (got.ok) view = take(got.data);
      draw();
      wait();
    });

    async function load(): Promise<void> {
      if (!running) return;
      const mine = (asked += 1);
      if (!view) note("Reading how it stands on this computer…");
      const got = await call<View>(api);
      if (mine !== asked) return;
      if (!got.ok) { note(got.error.message, "bad"); return wait(); }
      note("");
      view = take(got.data);
      draw();
      wait();
    }
    async function look(): Promise<void> {
      if (root.hidden || document.hidden || !view) return wait();
      const mine = asked, going = () => view!.runs.filter(isGoing).map((run) => run.id).join(), was = going();
      const got = await call<Light>(`${api}?light=1`);
      if (mine !== asked) return;
      if (got.ok) {
        Object.assign(view, take(got.data));
        /* What is open, and who is at a limit, has changed too when a backup begins or ends. */
        if (going() !== was) return load();
        drawRuns(view);
      }
      wait();
    }
    function wait(): void {
      clearTimeout(timer);
      timer = window.setTimeout(() => void look(), view?.runs.some(isGoing) ? GOING_MS : QUIET_MS);
    }
    setInterval(() => {
      for (const time of root.querySelectorAll<HTMLElement>(".rc-lane__time[data-running]")) time.textContent = clock(Date.now() + ahead - Number(time.dataset.from));
    }, 1000);

    return { load: () => void load() };
  });
}
