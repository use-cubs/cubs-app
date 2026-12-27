/**
 * The Race page: one task for several agents at once, each on its own copy of the repo, and the best result kept.
 *
 * The race runs on the computer (src/lib/workbench/race-programs.ts). While one is going this page asks how it stands every
 * three seconds, only while it is on screen. Task, output and file names are drawn as text, never parsed.
 */
import { clock, firstHome, isGoing, money, result, STEP, verdict, type Lane, type Race } from "./race-core.ts";
import { drawDiff } from "./wb-changes.ts";
import { busy, button, call, copyRow, el, page, plural, say } from "./wb-core.ts";
import { goTo } from "./shell.ts";
import type { SharedRace } from "../lib/workbench/race-share.ts";

type Agent = Lane["agent"];
interface Setup {
  repos: { path: string; name: string; branch: string; empty: boolean; changed: number; check: string }[];
  agents: Record<Agent, { installed: boolean; signedIn: boolean }>;
  ramGb: number;
}
interface Look { data: SharedRace; secrets: { where: string; what: string }[]; print: string }
interface Shared { id: string; raceId: string; title: string; path: string; createdAt: string }
interface Changed { files: { path: string; kind: "added" | "changed" | "deleted"; added?: number; removed?: number; binary?: boolean }[]; total: number }

const NAME: Record<Agent, string> = { claude: "Claude Code", codex: "Codex" };
const KIND = { added: "New", changed: "Changed", deleted: "Deleted" } as const;
const MAX_LANES = 4;
const POLL_MS = 3000;
/* A task taken from a shared race (/r/<id>/), waiting for this form. Kept a day. */
const AGAIN = "cubs-race";

/** "Run this race on Cubs" was pressed on a shared race, and no computer is open yet: open the only one, or say why to choose. */
export function continueSharedRace(): void {
  const title = document.querySelector<HTMLElement>("[data-home-choose]");
  if (!title || !localStorage.getItem(AGAIN)) return;
  const computers = [...document.querySelectorAll<HTMLAnchorElement>("a.citem")];
  if (computers.length === 1) location.replace(`${computers[0]!.href}#race`);
  else title.textContent = "Choose a computer for the race";
}

export function wireRace(): void {
  page("race", ({ root, id, running, note }) => {
    const api = `/api/machines/${id}/races`;
    const at = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-rc-${name}]`)!;
    const form = at<HTMLFormElement>("form"), repoSelect = at<HTMLSelectElement>("repo"), task = at<HTMLTextAreaElement>("task"), checkInput = at<HTMLInputElement>("check");
    const lanesBox = at("lanes"), addLane = at<HTMLButtonElement>("add"), status = at("status"), start = at<HTMLButtonElement>("start"), hint = at("hint"), stage = at("stage"), past = at("past"), fresh = at<HTMLButtonElement>("new");
    const email = form.elements.namedItem("emailMe") as HTMLInputElement;

    let setup: Setup | null = null;
    let races: Race[] = [];
    /** The race on screen; null while the form is. */
    let shown: string | null = null;
    let lanes: { agent: Agent; model: string }[] = [{ agent: "claude", model: "" }, { agent: "codex", model: "" }];
    let suggested = "";
    let timer = 0, ticks = 0, asked = 0;
    const cards = new Map<string, { draw(race: Race, lane: Lane): void; root: HTMLElement }>();

    const mark = (agent: Agent): Node => {
      const tile = el("span", "rc-mark");
      const drawn = root.querySelector<HTMLTemplateElement>(`template[data-rc-mark="${agent}"]`)?.content.cloneNode(true);
      if (drawn) tile.append(drawn);
      tile.setAttribute("aria-hidden", "true");
      return tile;
    };

    /* ── the form ──────────────────────────────────────────────────────── */
    function drawForm(): void {
      if (!setup) return;
      const usable = setup.repos.filter((repo) => !repo.empty && repo.branch !== "");
      const before = repoSelect.value;
      repoSelect.replaceChildren(...usable.map((repo) => new Option(`${repo.path.replace(/^repos\//, "")} (${repo.branch})`, repo.path)));
      if (usable.some((repo) => repo.path === before)) repoSelect.value = before;
      start.disabled = usable.length === 0;
      if (usable.length === 0) say(status, setup.repos.length === 0 ? "There is no git repo in the home folder yet. Add one with Add Repo in the sidebar." : "Your repos have no commits yet. Make a first one, so the agents have something to start from.");
      drawRepo();
      drawLanes();
    }
    function drawRepo(): void {
      const repo = setup?.repos.find((one) => one.path === repoSelect.value);
      if (!repo) return;
      if (checkInput.value === suggested) checkInput.value = repo.check;
      suggested = repo.check;
      hint.textContent = repo.changed > 0 ? `Agents start from the last commit. ${plural(repo.changed, "file")} you changed since then ${repo.changed === 1 ? "is" : "are"} not in their copies.` : "";
      hint.hidden = hint.textContent === "";
    }
    function drawLanes(): void {
      lanesBox.replaceChildren(
        ...lanes.map((lane, i) => {
          const pick = el("select");
          for (const agent of Object.keys(NAME) as Agent[]) {
            const here = setup?.agents[agent];
            const option = new Option(here && !here.installed ? `${NAME[agent]} (not installed)` : NAME[agent], agent);
            pick.append(option);
          }
          pick.value = lane.agent;
          pick.setAttribute("aria-label", `Agent ${i + 1}`);
          pick.addEventListener("change", () => { lane.agent = pick.value as Agent; lane.model = ""; drawLanes(); });
          const model = el("input", "wb-mono");
          model.value = lane.model;
          model.maxLength = 80;
          model.placeholder = lane.agent === "claude" ? "Model: opus, sonnet…" : "Model";
          model.autocapitalize = "off";
          model.autocomplete = "off";
          model.spellcheck = false;
          model.setAttribute("aria-label", `Model for agent ${i + 1}, optional`);
          model.addEventListener("input", () => (lane.model = model.value));
          const drop = button("Remove", "wb-btn--small", () => { lanes.splice(i, 1); drawLanes(); });
          drop.setAttribute("aria-label", `Remove agent ${i + 1}`);
          drop.hidden = lanes.length === 1;
          return el("div", "rc-pick", mark(lane.agent), el("div", "wb-field rc-pick__agent", pick), el("div", "wb-field rc-pick__model", model), drop);
        }),
      );
      addLane.hidden = lanes.length >= MAX_LANES;
      start.textContent = lanes.length === 1 ? "Start" : `Start ${lanes.length} agents`;
      const signIn = [...new Set(lanes.map((lane) => lane.agent))].filter((agent) => setup?.agents[agent].installed && !setup.agents[agent].signedIn).map((agent) => NAME[agent]);
      const tight = setup && lanes.length > Math.max(2, setup.ramGb);
      const words = [
        signIn.length > 0 ? `No sign-in found for ${signIn.join(" and ")}. Run it once in a terminal first.` : "",
        tight ? `This computer has ${setup!.ramGb} GB of memory, which is little for ${lanes.length} agents at once.` : "",
      ].filter(Boolean);
      const warn = at("warn");
      warn.textContent = words.join(" ");
      warn.hidden = words.length === 0;
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (task.value.trim() === "") { say(status, "Write what the agents should do.", "bad"); return task.focus(); }
      say(status, "");
      const got = await busy(start, "Making the copies…", () => call<Race>(api, "POST", { action: "start", repo: repoSelect.value, task: task.value, check: checkInput.value, lanes, emailMe: email.checked }));
      if (!got.ok) return say(status, got.error.message, "bad");
      task.value = "";
      take([got.data, ...races]);
      show(got.data.id);
    });
    repoSelect.addEventListener("change", drawRepo);
    task.addEventListener("input", () => say(status, ""));
    addLane.addEventListener("click", () => { lanes.push({ agent: lanes.at(-1)!.agent === "claude" ? "codex" : "claude", model: "" }); drawLanes(); });
    fresh.addEventListener("click", () => { show(null); task.focus(); });

    /* ── one race ──────────────────────────────────────────────────────── */
    function show(which: string | null): void {
      shown = which;
      cards.clear();
      stage.replaceChildren();
      form.hidden = which !== null;
      fresh.hidden = which === null;
      note("");
      if (which === null && !setup) void loadSetup();
      draw();
      poll();
    }

    let head: { sum: HTMLElement; stop: HTMLButtonElement; share: HTMLButtonElement; drop: HTMLButtonElement; time: HTMLElement } | null = null;
    function draw(): void {
      const race = races.find((one) => one.id === shown);
      drawPast();
      if (!race) return;
      if (cards.size === 0) {
        const sum = el("span", "rc-head__sum"), time = el("span", "rc-head__time wb-mono");
        sum.setAttribute("role", "status");
        const stop = button("Stop all", "", (self) => void act(self, "Stopping…", { action: "stop", race: race.id }));
        const drop = button("Delete race", "wb-btn--danger", (self) => void remove(self, race.id));
        const share = button("Share", "", () => void look(race.id));
        head = { sum, stop, share, drop, time };
        const about = el("p", "rc-head__about", el("span", "wb-mono", race.repo.replace(/^repos\//, "")), ` on ${race.branch}, from commit `, el("span", "wb-mono", race.base), ...(race.check ? [", checked with ", el("span", "wb-mono", race.check)] : []));
        const words = race.task === race.title ? "" : el("details", "rc-task", el("summary", "", "The whole task"), el("p", "", race.task));
        const grid = el("div", "rc-grid");
        for (const lane of race.lanes) {
          const card = laneCard(race, lane);
          cards.set(`${lane.n}`, card);
          grid.append(card.root);
        }
        stage.replaceChildren(el("header", "rc-head", el("div", "rc-head__main", el("h3", "rc-head__title", race.title), about, el("p", "rc-head__line", time, sum)), el("div", "rc-head__acts", stop, share, drop)), words, grid);
      }
      head!.sum.textContent = result(race);
      head!.stop.hidden = !race.going;
      head!.drop.hidden = race.going;
      head!.share.hidden = race.going;
      tick();
      for (const lane of race.lanes) cards.get(`${lane.n}`)!.draw(race, lane);
    }

    function laneCard(first: Race, made: Lane): { root: HTMLElement; draw(race: Race, lane: Lane): void } {
      const tag = el("span", "wb-tag rc-tag"), time = el("span", "rc-lane__time wb-mono"), badge = el("span", "rc-first", "First");
      time.dataset.lane = String(made.n);
      const feed = el("ul", "rc-feed"), summary = el("p", "rc-lane__say"), why = el("p", "rc-lane__why"), facts = el("p", "rc-facts"), acts = el("div", "rc-lane__acts"), more = el("div", "rc-more");
      const output = el("details", "rc-out", el("summary", "", "What the check printed"), el("pre", "wb-mono"));
      more.hidden = true;
      let current = made, open = false;

      const use = button("Use this", "wb-btn--main wb-btn--small", (self) => void act(self, "Bringing it in…", { action: "pick", race: first.id, lane: made.n }));
      const see = button("See changes", "wb-btn--small", async (self) => {
        open = !open;
        more.hidden = !open;
        self.setAttribute("aria-expanded", String(open));
        self.textContent = open ? "Hide changes" : "See changes";
        card.classList.toggle("rc-lane--open", open);
        if (!open) return;
        more.replaceChildren(el("p", "wb-status", "Reading…"));
        const got = await call<Changed>(`${api}?race=${first.id}&lane=${made.n}`);
        more.replaceChildren(...(got.ok ? drawFiles(first.id, made.n, got.data) : [el("p", "wb-note", got.error.message)]));
      });
      see.setAttribute("aria-expanded", "false");
      const terminal = button("Terminal", "wb-btn--small", () => document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", run: `cd ~/${current.folder}`, title: `Race ${made.n}`, numberIfTaken: true } })));
      const stop = button("Stop", "wb-btn--small", (self) => void act(self, "Stopping…", { action: "stop", race: first.id, lane: made.n }));
      terminal.setAttribute("aria-label", `Open ${made.label}’s copy in a terminal`);
      acts.append(use, see, terminal, stop);

      const card = el(
        "article", "rc-lane",
        el("header", "rc-lane__head", mark(made.agent), el("div", "rc-lane__name", el("h4", "", made.label), made.model ? el("span", "wb-mono", made.model) : null), badge, time),
        tag, feed, why, summary, facts, output, acts, more,
      );
      return {
        root: card,
        draw(race, lane) {
          current = lane;
          const live = isGoing(lane), state = verdict(lane);
          tag.textContent = state.text;
          tag.dataset.tone = state.tone;
          card.dataset.live = String(live);
          card.dataset.picked = String(race.picked === lane.n);
          badge.hidden = firstHome(race) !== lane.n;
          feed.hidden = !live;
          if (live) {
            const steps = lane.feed.slice(-5);
            feed.replaceChildren(...(steps.length === 0 ? [el("li", "", "Starting…")] : steps.map((step) => el("li", step.kind === "say" ? "" : "wb-mono", STEP[step.kind] ? el("b", "", `${STEP[step.kind]} `) : null, step.text))));
          }
          why.textContent = live ? "" : (lane.note ?? "");
          why.hidden = why.textContent === "";
          summary.textContent = live ? "" : (lane.summary ?? "").slice(0, 700);
          summary.hidden = summary.textContent === "" || summary.textContent === why.textContent;
          const has = Boolean(lane.commit) && !live;
          facts.replaceChildren(
            ...(has ? [el("span", "", plural(lane.files ?? 0, "file")), el("span", "wb-plus", `+${lane.added ?? 0}`), el("span", "wb-minus", `−${lane.removed ?? 0}`)] : []),
            ...(!live && typeof lane.costUsd === "number" && lane.costUsd > 0 ? [el("span", "", money(lane.costUsd))] : []),
          );
          facts.hidden = facts.childElementCount === 0;
          const printed = !live && lane.check && !lane.check.ok ? lane.check.tail : "";
          output.hidden = printed === "";
          if (output.lastElementChild!.textContent !== printed) output.lastElementChild!.textContent = printed;
          use.hidden = !has || race.picked !== null;
          use.disabled = race.going;
          use.title = race.going ? "Wait for the others, or stop them first." : "";
          see.hidden = !has;
          terminal.hidden = live || lane.folder === null;
          stop.hidden = !live;
        },
      };
    }

    function drawFiles(race: string, lane: number, got: Changed): HTMLElement[] {
      const list = el("div", "wb-files");
      for (const file of got.files) {
        const open = el(
          "button", "wb-file__open",
          el("span", "wb-file__kind", KIND[file.kind]), el("span", "wb-file__path", file.path),
          file.binary ? el("span", "wb-row__sub", "Not text") : el("span", "wb-file__n", file.added ? el("span", "wb-plus", `+${file.added}`) : null, file.removed ? el("span", "wb-minus", `−${file.removed}`) : null),
        );
        open.type = "button";
        open.setAttribute("aria-expanded", "false");
        const diff = el("div", "wb-diff");
        diff.hidden = true;
        let read = false;
        open.addEventListener("click", async () => {
          diff.hidden = !diff.hidden;
          open.setAttribute("aria-expanded", String(!diff.hidden));
          if (read || diff.hidden) return;
          read = true;
          diff.replaceChildren(el("p", "wb-diff__say", "Reading…"));
          const text = await call<{ diff: string; cut: boolean }>(`${api}?race=${race}&lane=${lane}&file=${encodeURIComponent(file.path)}`);
          if (!text.ok) read = false;
          diff.replaceChildren(...(text.ok ? drawDiff(text.data.diff, text.data.cut) : [el("p", "wb-diff__say", text.error.message)]));
        });
        list.append(el("div", "wb-file", el("div", "wb-file__row", open), diff));
      }
      return got.total > got.files.length ? [list, el("p", "wb-fine", `Showing the first ${got.files.length} of ${got.total.toLocaleString("en-US")} files.`)] : [list];
    }

    async function act(self: HTMLButtonElement, label: string, body: Record<string, unknown>): Promise<void> {
      const got = await busy(self, label, () => call<Race>(api, "POST", body));
      if (!got.ok) return note(got.error.message, "bad");
      note(body.action === "pick" ? `Done. The result is on ${got.data.branch} as commit ${got.data.pickedAs}. Push it from Changes when you are ready.` : "");
      asked += 1;
      take(races.map((race) => (race.id === got.data.id ? got.data : race)));
      draw();
      poll();
    }

    async function remove(self: HTMLButtonElement, race: string): Promise<void> {
      if (self.dataset.sure !== "1") {
        self.dataset.sure = "1";
        self.textContent = "Delete it all?";
        setTimeout(() => { delete self.dataset.sure; if (!self.disabled) self.textContent = "Delete race"; }, 4000);
        return;
      }
      const got = await busy(self, "Deleting…", () => call(api, "POST", { action: "delete", race }));
      if (!got.ok) return note(got.error.message, "bad");
      asked += 1;
      races = races.filter((one) => one.id !== race);
      show(null);
    }

    /* ── sharing by link ───────────────────────────────────────────────── */
    const dialog = at<HTMLDialogElement>("share"), withCode = at<HTMLInputElement>("share-code"), see = at("share-see"), shareNote = at("share-note"), shareLink = at("share-link"), publish = at<HTMLButtonElement>("share-go");
    let looking: { race: string; print: string } | null = null;
    const shareSay = (text: string, tone: "" | "bad" = ""): void => { say(shareNote, text, tone); shareNote.hidden = text === ""; };
    /** The same figures the page's table has. */
    const figures = (lane: SharedRace["lanes"][number], picked: number | null): string =>
      [
        lane.status === "failed" || lane.status === "lost" ? "Did not finish" : lane.status === "stopped" ? "Stopped" : !lane.changed ? "No changes" : !lane.check ? "Done" : lane.check.ok ? "Check passed" : "Check failed",
        lane.n === picked ? "Kept" : "",
        lane.agentMs === null ? "" : clock(lane.agentMs),
        lane.changed ? `${plural(lane.files, "file")}, +${lane.added} \u2212${lane.removed}` : "",
        lane.costUsd !== null && lane.costUsd > 0 ? money(lane.costUsd) : "cost not given",
      ].filter(Boolean).join(" · ");
    async function look(race: string): Promise<void> {
      looking = null;
      publish.disabled = true;
      publish.hidden = false;
      shareLink.replaceChildren();
      shareSay("");
      see.replaceChildren(el("p", "wb-status", "Reading…"));
      if (!dialog.open) { withCode.checked = false; dialog.showModal(); }
      const code = withCode.checked;
      const got = await call<Look>(api, "POST", { action: "look", race, code });
      if (code !== withCode.checked) return;
      if (!got.ok) { see.replaceChildren(); return shareSay(got.error.message, "bad"); }
      const { data, secrets, print } = got.data;
      see.dataset.race = race;
      see.replaceChildren(
        el("p", "rc-share__title", data.title), el("p", "rc-share__text", data.task),
        el("p", "wb-fine", `Repo name: ${data.repo}${data.check ? ` · Check: ${data.check}` : ""}`),
        ...data.lanes.map((lane) => el("div", "rc-share__lane", el("p", "rc-share__name", `${lane.label}${lane.model ? ` ${lane.model}` : ""}`), el("p", "wb-fine", figures(lane, data.picked)), el("p", "rc-share__text", lane.summary || "No summary."), lane.diff ? el("pre", "wb-mono", lane.diff) : null)),
      );
      if (secrets.length > 0) return shareSay(`This cannot be shared: there may be ${secrets.map((s) => `${s.what} in ${s.where}`).join(", ")}.${code ? " Try it without the code." : ""}`, "bad");
      if (code) shareSay("Read the code before you publish it. Lock files and files that usually hold secrets, such as .env, are left out, but nothing can find every secret.");
      looking = { race, print };
      publish.disabled = false;
    }
    withCode.addEventListener("change", () => void look(see.dataset.race ?? shown ?? ""));
    publish.addEventListener("click", async () => {
      if (!looking) return;
      const got = await busy(publish, "Publishing…", () => call<{ path: string }>(api, "POST", { action: "share", race: looking!.race, code: withCode.checked, print: looking!.print }));
      if (!got.ok) return shareSay(got.error.message, "bad");
      publish.hidden = true;
      const url = `${location.origin}${got.data.path}`;
      const open = el("a", "wb-btn wb-btn--small", "Open the page");
      open.href = got.data.path;
      open.target = "_blank";
      const post = el("a", "wb-btn wb-btn--small", "Post on X");
      post.href = `https://x.com/intent/post?text=${encodeURIComponent(`${see.querySelector(".rc-share__title")?.textContent ?? ""}\n`)}&url=${encodeURIComponent(url)}`;
      post.target = "_blank";
      open.rel = post.rel = "noopener";
      shareLink.replaceChildren(copyRow(url), el("div", "rc-share__acts", open, post));
      shareSay("It is online.");
      void loadShared();
    });
    async function loadShared(): Promise<void> {
      const got = await call<{ shares: Shared[] }>("/api/races");
      if (!got.ok) return;
      at("shared").hidden = got.data.shares.length === 0;
      at("shared-list").replaceChildren(
        ...got.data.shares.map((share) => {
          const link = el("a", "wb-row__name", share.title);
          link.href = share.path;
          link.target = "_blank";
          link.rel = "noopener";
          const off = button("Take offline", "wb-btn--small wb-btn--danger", async (self) => {
            const gone = await busy(self, "Taking it offline…", () => call(`/api/races/${share.id}`, "DELETE"));
            if (!gone.ok) return note(gone.error.message, "bad");
            void loadShared();
          });
          return el("div", "wb-row", el("span", "wb-row__main", link, el("span", "wb-row__sub", new Date(share.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }))), off);
        }),
      );
    }

    /* ── a task taken from a shared race ───────────────────────────────── */
    function again(): boolean {
      let from: { task?: unknown; check?: unknown; lanes?: unknown; at?: unknown } | null = null;
      try { from = JSON.parse(localStorage.getItem(AGAIN) ?? "null"); } catch { /* not ours */ }
      if (!from) return false;
      localStorage.removeItem(AGAIN);
      if (typeof from.at !== "number" || Date.now() - from.at > 86_400_000 || typeof from.task !== "string") return false;
      task.value = from.task;
      /* Its check is only a suggestion: it runs here, so the person sees it in the form before pressing Start. */
      if (typeof from.check === "string") checkInput.value = from.check.slice(0, 500);
      if (Array.isArray(from.lanes)) {
        const same = from.lanes.slice(0, MAX_LANES).filter((l): l is { agent: Agent; model: string } => (l?.agent === "claude" || l?.agent === "codex") && typeof l.model === "string").map(({ agent, model }) => ({ agent, model: model.slice(0, 80) }));
        if (same.length > 0) { lanes = same; fromShare = true; }
      }
      drawLanes();
      say(status, "This task comes from a shared race. Read it and the check, then choose a repo of your own.");
      return true;
    }
    let fromShare = false;

    function drawPast(): void {
      const others = races.filter((race) => race.id !== shown);
      past.hidden = others.length === 0;
      at("past-list").replaceChildren(
        ...others.map((race) => {
          const row = el("button", "wb-row rc-past", el("span", "wb-row__main", el("span", "wb-row__name", race.title), el("span", "wb-row__sub", `${race.repo.replace(/^repos\//, "")} · ${new Date(race.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`)), el("span", "wb-tag", result(race)));
          row.type = "button";
          row.querySelector<HTMLElement>(".wb-tag")!.dataset.tone = race.picked !== null ? "good" : race.going ? "live" : "";
          row.addEventListener("click", () => { show(race.id); root.scrollTo({ top: 0 }); });
          return row;
        }),
      );
    }

    /* ── keeping up ────────────────────────────────────────────────────── */
    /* The clocks run on this browser's time from when each answer came, so a computer with another clock shows no jump. */
    let heard = Date.now();
    function tick(): void {
      const race = races.find((one) => one.id === shown);
      if (!race || !head) return;
      const now = Date.now();
      const spent = (lane: Lane) => lane.workedMs + (lane.status === "working" ? now - heard : 0);
      let longest = 0;
      for (const lane of race.lanes) {
        const ms = spent(lane);
        longest = Math.max(longest, ms);
        stage.querySelector(`[data-lane="${lane.n}"]`)!.textContent = lane.startedAt === null ? "" : clock(ms);
      }
      head.time.textContent = clock(longest);
    }
    function take(answer: Race[]): void {
      heard = Date.now();
      races = answer;
    }

    const visible = () => !root.hidden && document.visibilityState === "visible";
    function poll(): void {
      window.clearTimeout(timer);
      window.clearInterval(ticks);
      if (!races.some((race) => race.going)) return;
      ticks = window.setInterval(tick, 1000);
      timer = window.setTimeout(() => void (visible() ? refresh() : poll()), POLL_MS);
    }
    async function refresh(): Promise<void> {
      const mine = ++asked;
      const got = await call<{ races: Race[] }>(api);
      if (mine !== asked) return;
      if (!got.ok) { note(got.error.message, "bad"); return poll(); }
      take(got.data.races);
      if (shown !== null && !races.some((race) => race.id === shown)) return show(null);
      draw();
      poll();
    }
    async function loadSetup(): Promise<void> {
      const got = await call<Setup>(`${api}?setup=1`);
      if (!got.ok) return note(got.error.message, "bad");
      setup = got.data;
      const { claude, codex } = setup.agents;
      if (fromShare) return drawForm();
      if (!codex.signedIn && claude.signedIn) lanes = [{ agent: "claude", model: "" }, { agent: "claude", model: "" }];
      else if (!claude.signedIn && codex.signedIn) lanes = [{ agent: "codex", model: "" }, { agent: "codex", model: "" }];
      drawForm();
    }

    let first = true;
    async function load(): Promise<void> {
      if (!running) return;
      if (!first) return refresh();
      first = false;
      const filled = again();
      const ready = loadSetup();
      void loadShared();
      const got = await call<{ races: Race[] }>(api);
      if (got.ok) {
        take(got.data.races);
        /* Coming back to a race that is going, or one that finished while nobody looked: that is what the person is here for. */
        const latest = races[0];
        if (latest && !(filled && !latest.going) && (latest.going || (latest.picked === null && Date.now() - latest.createdAt < 12 * 3600_000))) show(latest.id);
        else draw();
        poll();
      } else note(got.error.message, "bad");
      await ready;
    }
    for (const field of form.querySelectorAll<HTMLInputElement>("input, select, textarea, button")) field.disabled = !running;
    drawLanes();
    if (running && localStorage.getItem(AGAIN)) queueMicrotask(() => goTo("race"));
    return { load: () => void load() };
  });
}
