/**
 * The Crew page: one agent leads, up to three others build their parts at the same time, and there is one result.
 *
 * The crew runs on the computer (src/lib/workbench/crew-programs.ts). While one is at work this page asks how it stands every
 * three seconds, only while it is on screen. The goal, what agents write and file names are drawn as text, never parsed.
 */
import { agentRow, changesButton, feedLines, markOf, signInFirst, sureButton, wireRepo, type AgentSetup } from "./agent-parts.ts";
import { flow, isAtWork, next, partOf, says, standing, steps, totalCost } from "./crew-core.ts";
import { clock, money } from "./race-core.ts";
import { busy, button, call, el, page, plural, say } from "./wb-core.ts";
import { plain } from "../lib/plain.ts";
import type { CrewAgent, CrewLane, CrewView } from "../lib/workbench/crew.ts";

interface Member { agent: CrewAgent; model: string }
interface Card { root: HTMLElement; draw(crew: CrewView, lane: CrewLane): void }

const MAX_HELPERS = 3;
const POLL_MS = 3000;

export function wireCrew(): void {
  page("crew", ({ root, id, running, note }) => {
    const api = `/api/machines/${id}/crew`;
    const at = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-cw-${name}]`)!;
    const form = at<HTMLFormElement>("form"), goal = at<HTMLTextAreaElement>("task"), repoSelect = at<HTMLSelectElement>("repo"), checkInput = at<HTMLInputElement>("check");
    const status = at("status"), start = at<HTMLButtonElement>("start"), add = at<HTMLButtonElement>("add"), stage = at("stage"), fresh = at<HTMLButtonElement>("new");
    const showPlan = form.elements.namedItem("showPlan") as HTMLInputElement, email = form.elements.namedItem("emailMe") as HTMLInputElement;

    let setup: AgentSetup | null = null;
    let crews: CrewView[] = [];
    /** The crew on screen; null while the form is. */
    let shown: string | null = null;
    let lead: Member = { agent: "claude", model: "" }, helpers: Member[] = [{ agent: "codex", model: "" }, { agent: "claude", model: "" }];
    let timer = 0, ticks = 0, asked = 0;

    /* ── the form ──────────────────────────────────────────────────────── */
    const drawRepos = wireRepo({ select: repoSelect, check: checkInput, hint: at("hint"), start, status });
    /** Who joins next: of those with an account here, the one that has the least to do so far. Without any account, the free AI. */
    function another(among: Member[]): Member {
      const here = (["claude", "codex"] as const).filter((agent) => setup?.agents[agent].signedIn);
      const count = (agent: CrewAgent) => among.filter((one) => one.agent === agent).length;
      return { agent: here.length === 0 ? "free" : here.reduce((best, one) => (count(one) < count(best) ? one : best)), model: "" };
    }
    function drawWho(): void {
      const row = (one: Member, title: string, called: string, remove: (() => void) | null) => agentRow<CrewAgent>(one, { agents: ["claude", "codex", "free"], setup, title, called, changed: drawWho, remove });
      at("lead").replaceChildren(row(lead, "Lead", "the lead", null));
      at("helpers").replaceChildren(...helpers.map((one, i) => row(one, `Helper ${i + 1}`, `helper ${i + 1}`, helpers.length === 1 ? null : () => { helpers.splice(i, 1); drawWho(); })));
      add.hidden = helpers.length >= MAX_HELPERS;
      const all = [lead, ...helpers].map((one) => one.agent), warn = at("warn");
      warn.textContent = [
        signInFirst(all, setup),
        setup && helpers.length > Math.max(2, setup.ramGb) ? `This computer has ${setup.ramGb} GB of memory, which is little for ${helpers.length} helpers at once.` : "",
      ].filter(Boolean).join(" ");
      warn.hidden = warn.textContent === "";
      at("free").hidden = !all.includes("free");
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (goal.value.trim() === "") { say(status, "Write what they should build.", "bad"); return goal.focus(); }
      say(status, "");
      const got = await busy(start, "Making the copies…", () => call<CrewView>(api, "POST", { action: "start", repo: repoSelect.value, task: goal.value, check: checkInput.value, lead, helpers, showPlan: showPlan.checked, emailMe: email.checked }));
      if (!got.ok) return say(status, got.error.message, "bad");
      goal.value = "";
      asked += 1;
      take([got.data, ...crews]);
      show(got.data.id);
    });
    goal.addEventListener("input", () => say(status, ""));
    add.addEventListener("click", () => { helpers.push(another([lead, ...helpers])); drawWho(); });
    fresh.addEventListener("click", () => { show(null); goal.focus(); });

    /* ── one crew ──────────────────────────────────────────────────────── */
    let cards: Card[] = [];
    let head: { says: HTMLElement; time: HTMLElement; cost: HTMLElement; track: HTMLElement; go: HTMLButtonElement; stop: HTMLButtonElement; drop: HTMLButtonElement } | null = null;

    function show(which: string | null): void {
      shown = which;
      cards = [];
      stage.replaceChildren();
      form.hidden = which !== null;
      fresh.hidden = which === null;
      note("");
      if (which === null && !setup) void loadSetup();
      draw();
      poll();
    }

    function frame(crew: CrewView): void {
      const line = el("span", ""), time = el("span", "rc-head__time wb-mono"), cost = el("span", "cw-cost"), track = el("ol", "fk-steps");
      line.setAttribute("role", "status");
      track.setAttribute("aria-label", "How far they are");
      const go = button("", "wb-btn--main", (self) => void act(self, next(current(crew))?.busy ?? "Starting…", { action: "go", crew: crew.id }));
      const stop = button("Stop", "", (self) => void act(self, "Stopping…", { action: "stop", crew: crew.id }));
      const drop = sureButton("Delete crew", "Delete it all?", (self) => void remove(self, crew.id));
      head = { says: line, time, cost, track, go, stop, drop };
      const about = el("p", "rc-head__about", el("span", "wb-mono", crew.repo.replace(/^repos\//, "")), ` on ${crew.branch}, from commit `, el("span", "wb-mono", crew.base), ...(crew.check ? [", checked with ", el("span", "wb-mono", crew.check)] : []));
      cards = crew.lanes.map((lane) => seat(crew, lane));
      const team = el("div", "cw-team", ...cards.slice(1).map((card) => el("div", "cw-seat", el("span", "cw-line"), card.root)));
      team.style.setProperty("--cw-n", String(cards.length - 1));
      stage.replaceChildren(
        el("header", "rc-head", el("div", "rc-head__main", el("h3", "rc-head__title", crew.title), about, el("p", "rc-head__line", time, line, cost)), el("div", "rc-head__acts", go, stop, drop)),
        ...(crew.task === crew.title ? [] : [el("details", "rc-task", el("summary", "", "The whole goal"), el("p", "", crew.task))]),
        track,
        el("div", "cw-room", cards[0]!.root, team),
      );
    }
    const current = (crew: CrewView): CrewView => crews.find((one) => one.id === crew.id) ?? crew;

    function draw(): void {
      drawPast();
      const crew = crews.find((one) => one.id === shown);
      if (!crew) return;
      if (cards.length === 0) frame(crew);
      const todo = next(crew), usd = totalCost(crew);
      head!.says.textContent = says(crew);
      head!.cost.textContent = !crew.going && usd !== null ? ` ${money(usd)} in all.` : "";
      head!.go.hidden = todo === null;
      if (todo && !head!.go.disabled) head!.go.textContent = todo.label;
      head!.stop.hidden = !crew.going;
      head!.drop.hidden = crew.going;
      head!.track.replaceChildren(
        ...steps(crew).map(({ label, state }) => {
          const step = el("li", "", label);
          if (state === "now") { step.dataset.now = ""; step.setAttribute("aria-current", "step"); }
          if (state === "done") step.dataset.done = "";
          if (state === "off") step.dataset.off = "";
          return step;
        }),
      );
      crew.lanes.forEach((lane, i) => cards[i]!.draw(crew, lane));
      tick();
    }

    /** One of them: the lead with the result, or a helper with its part. */
    function seat(first: CrewView, made: CrewLane): Card {
      const leads = made.n === 1;
      const tag = el("span", "wb-tag rc-tag"), time = el("span", "rc-lane__time wb-mono"), model = el("span", "wb-mono"), part = el("p", "cw-part");
      time.dataset.lane = String(made.n);
      const feed = el("ul", "rc-feed"), said = el("p", "rc-lane__say"), why = el("p", "rc-lane__why"), facts = el("p", "rc-facts"), acts = el("div", "rc-lane__acts"), more = el("div", "rc-more");
      const fold = (label: string) => el("details", "rc-task cw-brief", el("summary", "", label), el("p"));
      const brief = fold(leads ? "What it told everyone" : "What it has to do"), told = fold("What it told the lead");
      const output = el("details", "rc-out", el("summary", "", "What the check printed"), el("pre", "wb-mono"));
      let lane = made, was = "";
      const use = button(`Bring it into ${first.branch}`, "wb-btn--main wb-btn--small", (self) => void act(self, "Bringing it in…", { action: "pick", crew: first.id }));
      const stop = button("Stop", "wb-btn--small", (self) => void act(self, "Stopping…", { action: "stop", crew: first.id, lane: made.n }));
      const terminal = button("Terminal", "wb-btn--small", () => document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", run: `cd ~/${lane.folder}`, title: `Crew ${made.n}`, numberIfTaken: true } })));
      terminal.setAttribute("aria-label", `Open ${made.label}’s copy in a terminal`);
      stop.setAttribute("aria-label", `Stop ${made.label}`);
      const changes = changesButton(`${api}?crew=${first.id}&lane=${made.n}`, more, () => (leads ? card : (card.parentElement ?? card)));
      acts.append(...(leads ? [use] : [stop]), changes.button, terminal);
      const card = el(
        "article", `rc-lane${leads ? " cw-lead" : ""}`,
        el("header", "rc-lane__head", markOf(made.agent), el("div", "rc-lane__name", el("h4", "", made.label), model), leads ? el("span", "cw-role", "Lead") : null, time),
        leads ? null : part, tag, feed, why, said, facts, brief, told, output, acts, more,
      );
      return {
        root: card,
        draw(crew, now) {
          lane = now;
          const live = isAtWork(lane), state = standing(crew, lane), task = partOf(crew, lane), result = leads ? !crew.going : !live;
          tag.textContent = state.text;
          tag.dataset.tone = state.tone;
          card.dataset.live = String(live);
          card.dataset.picked = String(leads && crew.picked !== null);
          card.dataset.off = String(!leads && !live && task === undefined);
          if (!leads) card.parentElement!.dataset.flow = flow(crew, lane);
          model.textContent = lane.model;
          model.hidden = lane.model === "";
          part.textContent = task?.title ?? "";
          part.hidden = task === undefined;
          feed.hidden = !live;
          if (live) { feed.replaceChildren(...feedLines(lane.feed)); changes.close(); }
          /* What stopped the whole crew stands above it already. */
          why.textContent = live || (leads && lane.note === crew.note) ? "" : (lane.note ?? "");
          why.hidden = why.textContent === "";
          said.textContent = leads && crew.ended === "done" ? plain(crew.report) : "";
          said.hidden = said.textContent === "";
          const message = leads || live || lane.summary === why.textContent ? "" : plain(lane.summary ?? "");
          told.hidden = message === "";
          if (told.lastElementChild!.textContent !== message) told.lastElementChild!.textContent = message;
          const has = Boolean(lane.commit) && result;
          facts.replaceChildren(
            ...(has ? [el("span", "", plural(lane.files ?? 0, "file")), el("span", "wb-plus", `+${lane.added ?? 0}`), el("span", "wb-minus", `−${lane.removed ?? 0}`)] : []),
            ...(has && leads && crew.conflicts > 0 ? [el("span", "", `${plural(crew.conflicts, "conflict")} solved`)] : []),
            ...(has && leads && crew.repairs > 0 ? [el("span", "", plural(crew.repairs, "repair"))] : []),
            ...((leads ? has : !live) && typeof lane.costUsd === "number" && lane.costUsd > 0 ? [el("span", "", money(lane.costUsd))] : []),
          );
          facts.hidden = facts.childElementCount === 0;
          const words = leads ? crew.notes : task ? task.task + (task.files.length > 0 ? `\n\nOnly this one changes: ${task.files.join(", ")}` : "") : "";
          brief.hidden = words === "";
          if (brief.lastElementChild!.textContent !== words) brief.lastElementChild!.textContent = words;
          /* A plan that waits for a yes is there to be read. */
          if (was !== crew.ended && (was = crew.ended ?? "") === "ready") (brief as HTMLDetailsElement).open = true;
          const printed = leads && result && lane.check && !lane.check.ok ? lane.check.tail : "";
          output.hidden = printed === "";
          if (output.lastElementChild!.textContent !== printed) output.lastElementChild!.textContent = printed;
          use.hidden = !has || crew.picked !== null;
          changes.button.hidden = !has;
          terminal.hidden = live || lane.folder === null || (leads ? crew.going : lane.startedAt === null);
          stop.hidden = !live;
        },
      };
    }

    async function act(self: HTMLButtonElement, label: string, body: Record<string, unknown>): Promise<void> {
      const got = await busy(self, label, () => call<CrewView>(api, "POST", body));
      if (!got.ok) return note(got.error.message, "bad");
      note(body.action === "pick" ? `Done. The result is on ${got.data.branch} as commit ${got.data.pickedAs}. Push it from Changes when you are ready.` : "");
      asked += 1;
      take(crews.map((crew) => (crew.id === got.data.id ? got.data : crew)));
      draw();
      poll();
    }

    async function remove(self: HTMLButtonElement, crew: string): Promise<void> {
      const got = await busy(self, "Deleting…", () => call(api, "POST", { action: "delete", crew }));
      if (!got.ok) return note(got.error.message, "bad");
      asked += 1;
      crews = crews.filter((one) => one.id !== crew);
      show(null);
    }

    function drawPast(): void {
      const others = crews.filter((crew) => crew.id !== shown);
      at("past").hidden = others.length === 0;
      at("past-list").replaceChildren(
        ...others.map((crew) => {
          const state = crew.picked !== null ? { text: `On ${crew.branch}`, tone: "good" } : crew.going ? { text: "At work", tone: "live" } : standing(crew, crew.lanes[0]!);
          const tag = el("span", "wb-tag", state.text);
          tag.dataset.tone = state.tone;
          const row = el("button", "wb-row rc-past", el("span", "wb-row__main", el("span", "wb-row__name", crew.title), el("span", "wb-row__sub", `${crew.repo.replace(/^repos\//, "")} · ${new Date(crew.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`)), tag);
          row.type = "button";
          row.addEventListener("click", () => { show(crew.id); root.scrollTo({ top: 0 }); });
          return row;
        }),
      );
    }

    /* ── keeping up ────────────────────────────────────────────────────── */
    /* The clocks run on this browser's time from when each answer came, so a computer with another clock shows no jump. */
    let heard = Date.now();
    function tick(): void {
      const crew = crews.find((one) => one.id === shown);
      if (!crew || !head) return;
      const since = Date.now() - heard;
      for (const lane of crew.lanes) stage.querySelector(`[data-lane="${lane.n}"]`)!.textContent = lane.startedAt === null ? "" : clock(lane.workedMs + (lane.status === "working" ? since : 0));
      head.time.textContent = clock(crew.workedMs + (crew.going ? since : 0));
    }
    function take(answer: CrewView[]): void {
      heard = Date.now();
      crews = answer;
    }

    const visible = () => !root.hidden && document.visibilityState === "visible";
    function poll(): void {
      window.clearTimeout(timer);
      window.clearInterval(ticks);
      const going = crews.find((crew) => crew.going);
      if (!going) return;
      ticks = window.setInterval(tick, 1000);
      timer = window.setTimeout(() => void (visible() ? refresh(going.id) : poll()), POLL_MS);
    }
    /** Ask again: about the one at work, or about all of them. */
    async function refresh(only?: string): Promise<void> {
      const mine = ++asked;
      const got = await call<{ races: CrewView[] }>(only ? `${api}?crew=${only}` : api);
      if (mine !== asked) return;
      if (!got.ok) { note(got.error.message, "bad"); return poll(); }
      const fresh = got.data.races;
      take(!only ? fresh : crews.flatMap((crew) => (crew.id === only ? fresh : [crew])));
      if (shown !== null && !crews.some((crew) => crew.id === shown)) return show(null);
      draw();
      poll();
    }
    async function loadSetup(): Promise<void> {
      const got = await call<AgentSetup>(`${api}?setup=1`);
      if (!got.ok) return note(got.error.message, "bad");
      setup = got.data;
      lead = another([]);
      helpers = [another([lead])];
      helpers.push(another([lead, ...helpers]));
      drawRepos(setup);
      drawWho();
    }

    let first = true;
    async function load(): Promise<void> {
      if (!running) return;
      if (!first) return refresh();
      first = false;
      const ready = loadSetup();
      const got = await call<{ races: CrewView[] }>(api);
      if (got.ok) {
        take(got.data.races);
        /* Coming back to a crew that is at work, or to one that waits for the person: that is what they are here for. */
        const latest = crews[0];
        if (latest && (latest.going || (latest.picked === null && Date.now() - latest.createdAt < 12 * 3600_000))) show(latest.id);
        else draw();
        poll();
      } else note(got.error.message, "bad");
      await ready;
    }
    for (const field of form.querySelectorAll<HTMLInputElement>("input, select, textarea, button")) field.disabled = !running;
    drawWho();
    return { load: () => void load() };
  });
}
