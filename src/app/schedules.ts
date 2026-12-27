/**
 * Agents & Tools → Schedules: the computer's schedules, making and changing one, Run now, and each schedule's runs.
 *
 * The server starts every run (src/lib/schedules/schedules.ts); this page only asks it. While a run is going the list is
 * read again every 15 seconds, and only while the tab is on screen. Everything is drawn with textContent: a task or its
 * output is never parsed as HTML.
 */
import { showAgentsTab } from "./agents.ts";

type Kind = "claude" | "codex" | "command" | "issues";
type Every = "hour" | "day" | "week";
type Tier = "none" | "holder" | "whale";

interface Run {
  id: string;
  trigger: "schedule" | "manual";
  status: "running" | "ok" | "failed" | "skipped" | "timed_out" | "lost";
  exitCode: number | null;
  output: string;
  note: string;
  startedAt: string;
  finishedAt: string | null;
}

interface Schedule {
  id: string;
  name: string;
  kind: Kind;
  task: string;
  folder: string;
  options: { agent: "claude" | "codex"; label: string; check: string } | null;
  every: Every;
  minute: number;
  hour: number;
  weekday: number;
  tz: string;
  emailMe: boolean;
  enabled: boolean;
  nextRunAt: string;
  lastRun: Run | null;
}

interface Listing {
  schedules: Schedule[];
  limit: number;
  used: number;
  tier: Tier;
}

type Answer<T> = { ok: true; data: T } | { ok: false; error?: { message?: string } };

const KIND_LABEL: Record<Kind, string> = { claude: "Claude Code", codex: "Codex", command: "Command", issues: "GitHub issues" };
const STATE_LABEL: Record<Run["status"], string> = { running: "Running", ok: "Done", failed: "Failed", skipped: "Skipped", timed_out: "Stopped", lost: "Lost" };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const POLL_MS = 15_000;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function call<T>(path: string, init?: RequestInit): Promise<Answer<T>> {
  try {
    const response = await fetch(path, { credentials: "same-origin", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
    return (await response.json()) as Answer<T>;
  } catch {
    return { ok: false, error: { message: "Could not reach Cubs. Check your connection and try again." } };
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "every day at 08:00", in the schedule's own zone. */
export function whenLabel(s: Pick<Schedule, "every" | "minute" | "hour" | "weekday" | "tz">): string {
  const zone = ` (${s.tz})`;
  if (s.every === "hour") return `every hour at :${pad(s.minute)}${zone}`;
  const time = `${pad(s.hour)}:${pad(s.minute)}`;
  if (s.every === "week") return `every ${DAYS[s.weekday] ?? "week"} at ${time}${zone}`;
  return `every day at ${time}${zone}`;
}

/** A moment in the reader's own clock, short. */
function localTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function wireSchedules(): void {
  const found = document.querySelector<HTMLElement>("[data-sched]");
  if (!found) return;
  const panel: HTMLElement = found;
  const computerId = panel.dataset.machineId ?? "";
  const canRun = panel.dataset.canRun === "1";
  const list = panel.querySelector<HTMLElement>("[data-sched-list]")!;
  const alertBox = panel.querySelector<HTMLElement>("[data-sched-alert]")!;
  const alertText = panel.querySelector<HTMLElement>("[data-sched-alert-text]")!;
  const limitBox = panel.querySelector<HTMLElement>("[data-sched-limit]")!;
  const limitText = panel.querySelector<HTMLElement>("[data-sched-limit-text]")!;
  const badge = panel.querySelector<HTMLElement>("[data-sched-badge]")!;
  const newButton = panel.querySelector<HTMLButtonElement>("[data-sched-new]")!;
  const dialog = panel.querySelector<HTMLDialogElement>("[data-sched-dialog]")!;
  const form = panel.querySelector<HTMLFormElement>("[data-sched-form]")!;
  const title = panel.querySelector<HTMLElement>("[data-sched-title]")!;
  const status = panel.querySelector<HTMLElement>("[data-sched-status]")!;
  const save = panel.querySelector<HTMLButtonElement>("[data-sched-save]")!;
  const kindSelect = panel.querySelector<HTMLSelectElement>("[data-sched-kind]")!;
  const everySelect = panel.querySelector<HTMLSelectElement>("[data-sched-every]")!;
  const taskLabel = panel.querySelector<HTMLElement>("[data-sched-task-label]")!;
  const agentNote = panel.querySelector<HTMLElement>("[data-sched-agent-note]")!;
  const tzNote = panel.querySelector<HTMLElement>("[data-sched-tz]")!;
  const weekdayField = panel.querySelector<HTMLElement>("[data-sched-weekday-field]")!;
  const timeField = panel.querySelector<HTMLElement>("[data-sched-time-field]")!;
  const minuteField = panel.querySelector<HTMLElement>("[data-sched-minute-field]")!;
  const runsDialog = panel.querySelector<HTMLDialogElement>("[data-sched-runs-dialog]")!;
  const runsTitle = panel.querySelector<HTMLElement>("[data-sched-runs-title]")!;
  const runsList = panel.querySelector<HTMLElement>("[data-sched-runs]")!;
  const task = form.elements.namedItem("task") as HTMLTextAreaElement;
  const issueFields = panel.querySelector<HTMLElement>("[data-sched-issues]")!;
  const issueNote = panel.querySelector<HTMLElement>("[data-sched-issues-note]")!;
  const folderLabel = panel.querySelector<HTMLElement>("[data-sched-folder-label]")!;

  let listing: Listing | null = null;
  let editing: Schedule | null = null;
  let zone = browserZone();
  let loaded = false;
  let timer: number | undefined;

  const say = (text: string) => {
    alertText.textContent = text;
    alertBox.hidden = text === "";
  };

  function shape(): void {
    const kind = kindSelect.value as Kind;
    const issues = kind === "issues";
    issueFields.hidden = issueNote.hidden = !issues;
    folderLabel.textContent = issues ? "The repo's folder (inside home)" : "In the folder (inside home, optional)";
    task.required = !issues;
    taskLabel.textContent = kind === "command" ? "The command to run" : issues ? "Rules for every issue (optional)" : "What the agent should do";
    task.placeholder =
      kind === "command"
        ? "cd ~/bot && git pull && ./restart.sh"
        : issues
        ? "Add a test for every bug you fix. Do not change the database."
        : "Check BTC, ETH and SOL prices, the biggest moves in the last 24 hours and any news behind them. Write a short brief to ~/briefs/today.md and print it.";
    task.classList.toggle("mono", kind === "command");
    agentNote.hidden = kind === "command";
    const every = everySelect.value as Every;
    weekdayField.hidden = every !== "week";
    timeField.hidden = every === "hour";
    minuteField.hidden = every !== "hour";
    tzNote.textContent = `Times are in ${zone}${editing ? "" : ", the time zone of this browser"}.`;
  }

  function openForm(schedule: Schedule | null): void {
    editing = schedule;
    form.reset();
    status.textContent = "";
    title.textContent = schedule ? `Change ${schedule.name}` : "New schedule";
    save.textContent = schedule ? "Save changes" : "Save schedule";
    zone = schedule ? schedule.tz : browserZone();
    if (schedule) {
      (form.elements.namedItem("name") as HTMLInputElement).value = schedule.name;
      kindSelect.value = schedule.kind;
      (form.elements.namedItem("folder") as HTMLInputElement).value = schedule.folder;
      task.value = schedule.task;
      if (schedule.options) {
        (form.elements.namedItem("issueAgent") as HTMLSelectElement).value = schedule.options.agent;
        (form.elements.namedItem("issueLabel") as HTMLInputElement).value = schedule.options.label;
        (form.elements.namedItem("issueCheck") as HTMLInputElement).value = schedule.options.check;
      }
      everySelect.value = schedule.every;
      (form.elements.namedItem("weekday") as HTMLSelectElement).value = String(schedule.weekday);
      (form.elements.namedItem("time") as HTMLInputElement).value = `${pad(schedule.hour)}:${pad(schedule.minute)}`;
      (form.elements.namedItem("minute") as HTMLInputElement).value = String(schedule.minute);
      (form.elements.namedItem("emailMe") as HTMLInputElement).checked = schedule.emailMe;
    }
    shape();
    dialog.showModal();
  }

  function formBody(): Record<string, unknown> {
    const every = everySelect.value as Every;
    const [h, m] = ((form.elements.namedItem("time") as HTMLInputElement).value || "08:00").split(":").map(Number);
    return {
      name: (form.elements.namedItem("name") as HTMLInputElement).value,
      kind: kindSelect.value,
      task: task.value,
      ...(kindSelect.value === "issues"
        ? { options: { agent: (form.elements.namedItem("issueAgent") as HTMLSelectElement).value, label: (form.elements.namedItem("issueLabel") as HTMLInputElement).value, check: (form.elements.namedItem("issueCheck") as HTMLInputElement).value } }
        : {}),
      folder: (form.elements.namedItem("folder") as HTMLInputElement).value,
      every,
      minute: every === "hour" ? Number((form.elements.namedItem("minute") as HTMLInputElement).value) : m,
      hour: every === "hour" ? 0 : h,
      weekday: Number((form.elements.namedItem("weekday") as HTMLSelectElement).value),
      tz: zone,
      emailMe: (form.elements.namedItem("emailMe") as HTMLInputElement).checked,
    };
  }

  function stateChip(run: Run): HTMLElement {
    return el("span", `xstate xstate--${run.status}`, STATE_LABEL[run.status]);
  }

  function row(s: Schedule): HTMLElement {
    const item = el("li", `xrow${s.enabled ? "" : " xrow--off"}`);
    const head = el("div");
    head.append(el("p", "xrow__name", s.name));
    head.append(el("p", "xrow__meta", `${KIND_LABEL[s.kind]}${s.options ? ` labelled ${s.options.label}, ${KIND_LABEL[s.options.agent]}` : ""} · ${whenLabel(s)}${s.folder ? ` · ~/${s.folder}` : ""}`));
    const actions = el("div", "xrow__actions");
    const running = s.lastRun?.status === "running";
    const runNow = el("button", "ws-btn ws-btn--primary", running ? "Running…" : "Run now");
    runNow.type = "button";
    runNow.disabled = running || !canRun;
    if (!canRun) runNow.title = "Start the computer to run a schedule.";
    runNow.addEventListener("click", () => void runIt(s, runNow));
    const runs = el("button", "ws-btn", "Runs");
    runs.type = "button";
    runs.addEventListener("click", () => void showRuns(s));
    const edit = el("button", "ws-btn", "Change");
    edit.type = "button";
    edit.addEventListener("click", () => openForm(s));
    const toggle = el("button", "ws-btn ws-btn--quiet", s.enabled ? "Turn off" : "Turn on");
    toggle.type = "button";
    toggle.addEventListener("click", () => void setEnabled(s, !s.enabled, toggle));
    const remove = el("button", "ws-btn ws-btn--quiet", "Delete");
    remove.type = "button";
    remove.addEventListener("click", () => void removeIt(s, remove));
    actions.append(runNow, runs, edit, toggle, remove);
    item.append(head, actions);
    item.append(el("p", "xrow__task", s.task.split("\n")[0] ?? ""));
    const last = el("p", "xrow__last");
    if (s.lastRun) {
      last.append(stateChip(s.lastRun), el("span", "", `${s.lastRun.trigger === "manual" ? "Run now" : "Last run"} ${localTime(s.lastRun.startedAt)}`));
    } else {
      last.append(el("span", "", "No runs yet."));
    }
    if (s.enabled) last.append(el("span", "", `· Next ${localTime(s.nextRunAt)}`));
    else last.append(el("span", "", "· Off"));
    item.append(last);
    return item;
  }

  function draw(): void {
    list.replaceChildren();
    if (!listing) return;
    const { schedules, limit, used, tier } = listing;
    limitBox.hidden = false;
    badge.hidden = tier === "none";
    badge.textContent = tier === "whale" ? "Whale" : "Holder";
    badge.className = `xbadge${tier === "whale" ? " xbadge--whale" : ""}`;
    const { symbol, holderLimit, whaleLimit, plusLimit } = panel.dataset;
    const more = tier === "none" ? ` Stake ${symbol} to hold more: ${holderLimit} for holders, ${whaleLimit} for whales.` : tier === "holder" ? ` Whales can hold ${whaleLimit}.` : "";
    const plus = limit < Number(plusLimit) ? ` Plus and every monthly plan give ${plusLimit}.` : "";
    limitText.textContent = `${used} of ${limit} schedules on this account.${more}${plus}`;
    newButton.disabled = used >= limit;
    if (schedules.length === 0) {
      list.append(el("li", "box__text", "No schedules on this computer yet. Press New schedule to make one, for example a market brief every morning."));
      return;
    }
    for (const s of schedules) list.append(row(s));
  }

  async function load(): Promise<void> {
    const answer = await call<Listing>(`/api/schedules?computer=${encodeURIComponent(computerId)}`);
    if (!answer.ok) {
      list.replaceChildren(el("li", "box__text", answer.error?.message ?? "Could not load schedules."));
      return;
    }
    listing = answer.data;
    /* Only the paused notice is set here, so the reason a Run now failed stays on screen after the list is read again. */
    if (!canRun) say("This computer is not running, so schedules skip their runs until you start it.");
    draw();
    poll();
  }

  /* Read again while a run is going, only while the Schedules tab is on screen. */
  function poll(): void {
    window.clearTimeout(timer);
    if (!listing?.schedules.some((s) => s.lastRun?.status === "running")) return;
    timer = window.setTimeout(() => {
      if (!panel.hidden && document.visibilityState === "visible") void load();
      else poll();
    }, POLL_MS);
  }

  async function runIt(s: Schedule, button: HTMLButtonElement): Promise<void> {
    button.disabled = true;
    button.textContent = "Starting…";
    const answer = await call<{ run: Run }>(`/api/schedules/${s.id}/run`, { method: "POST" });
    if (!answer.ok) say(answer.error?.message ?? "Could not start the run.");
    else if (answer.data.run.status === "failed") say(answer.data.run.note || "The run did not start.");
    else say("");
    await load();
  }

  async function setEnabled(s: Schedule, enabled: boolean, button: HTMLButtonElement): Promise<void> {
    button.disabled = true;
    const answer = await call<{ schedule: Schedule }>(`/api/schedules/${s.id}`, { method: "PATCH", body: JSON.stringify({ enabled }) });
    if (!answer.ok) say(answer.error?.message ?? "Could not change the schedule.");
    await load();
  }

  async function removeIt(s: Schedule, button: HTMLButtonElement): Promise<void> {
    if (!window.confirm(`Delete ${s.name} and its runs? A run already going finishes on the computer.`)) return;
    button.disabled = true;
    const answer = await call<{ deleted: boolean }>(`/api/schedules/${s.id}`, { method: "DELETE" });
    if (!answer.ok) say(answer.error?.message ?? "Could not delete the schedule.");
    await load();
  }

  async function showRuns(s: Schedule): Promise<void> {
    runsTitle.textContent = `Runs of ${s.name}`;
    runsList.replaceChildren(el("li", "box__text", "Loading runs…"));
    runsDialog.showModal();
    const answer = await call<{ runs: Run[] }>(`/api/schedules/${s.id}/runs`);
    runsList.replaceChildren();
    if (!answer.ok) {
      runsList.append(el("li", "box__text", answer.error?.message ?? "Could not load the runs."));
      return;
    }
    if (answer.data.runs.length === 0) {
      runsList.append(el("li", "box__text", "No runs yet."));
      return;
    }
    for (const run of answer.data.runs) {
      const item = el("li", "xruns__item");
      const head = el("div", "xruns__head");
      head.append(stateChip(run), el("span", "", `${run.trigger === "manual" ? "Run now" : "Scheduled"} · ${localTime(run.startedAt)}`));
      if (run.exitCode !== null) head.append(el("span", "mono", `exit ${run.exitCode}`));
      item.append(head);
      if (run.note) item.append(el("p", "xruns__note", run.note));
      if (run.output.trim()) item.append(el("pre", "xruns__out mono", run.output));
      else if (run.status !== "running" && run.status !== "skipped") item.append(el("p", "xruns__note", "It printed nothing."));
      runsList.append(item);
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    save.disabled = true;
    status.textContent = "Saving…";
    const body = JSON.stringify(editing ? formBody() : { computerId, ...formBody() });
    const answer = editing
      ? await call<{ schedule: Schedule }>(`/api/schedules/${editing.id}`, { method: "PATCH", body })
      : await call<{ schedule: Schedule }>("/api/schedules", { method: "POST", body });
    save.disabled = false;
    if (!answer.ok) {
      status.textContent = answer.error?.message ?? "Could not save the schedule.";
      return;
    }
    dialog.close();
    await load();
  });

  kindSelect.addEventListener("change", shape);
  everySelect.addEventListener("change", shape);
  newButton.addEventListener("click", () => openForm(null));
  panel.querySelector("[data-sched-cancel]")?.addEventListener("click", () => dialog.close());
  panel.querySelector("[data-sched-runs-close]")?.addEventListener("click", () => runsDialog.close());

  async function firstLook(): Promise<void> {
    if (loaded) return;
    loaded = true;
    await load();
  }

  /* Loaded the first time the tab is opened, not with the page. */
  document.addEventListener("click", (event) => {
    if ((event.target as HTMLElement).closest?.("[data-atab='schedules']")) void firstLook();
  });

  /* A link from a run's mail arrives as ?c={computer}#keys/schedules. */
  const [view, tab] = location.hash.slice(1).split("/");
  if (view === "keys" && tab === "schedules") {
    showAgentsTab("schedules");
    void firstLook();
  }
}
