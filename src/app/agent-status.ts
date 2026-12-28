/**
 * Agents & Tools, Agents tab: what is installed on this computer, who is signed in, and the buttons that follow from it.
 *
 * The computer is asked (`GET /term/<computer>/agents`, which the machine answers from its own shell and home folder), and
 * each row shows what is true: Install when the program is not there, Run when it is, "Installing…" while a terminal is
 * installing it, "Installing by itself" while a new computer is on its first start, and a plain "Not finished yet" with where to look when it has not appeared after two minutes. An older
 * computer that cannot answer is said to be unable, not shown as empty. Run and Sign in only type into a terminal.
 */
import { cleanFolder } from "./names-core";
import { FIRST_START_AGENTS, FIRST_START_MS, GIVE_UP_MS, STALL_MS, binOf, binsQuery, firstStartKey, signInFor, stateFor, stateLine, whyUnknown, type Probe } from "./agent-status-core";
import { REPOS_DIR } from "./repos-core";
import { relayHttp } from "./relay-route.ts";

interface Failure {
  status: number;
  error?: string;
}

const KEY = (computerId: string, agentId: string) => `cubs.install.${computerId}.${agentId}`;

export function wireAgentStatus(): void {
  const panel = document.querySelector<HTMLElement>("[data-apanel='agents']");
  const ws = document.querySelector<HTMLElement>("[data-ws]");
  if (!panel || !ws) return;
  const rows = [...panel.querySelectorAll<HTMLElement>("[data-agent-row][data-agent-id]")];
  if (rows.length === 0) return;
  const computerId = ws.dataset.computerId ?? "";
  const canRead = panel.dataset.canRead === "1";
  /* A demo computer has no server: say so, instead of asking the person to start something that cannot start. */
  const demo = ws.dataset.demo === "true";
  const note = panel.querySelector<HTMLElement>("[data-agents-alert]");
  const noteText = panel.querySelector<HTMLElement>("[data-agents-alert-text]");
  const runIn = panel.querySelector<HTMLElement>("[data-agents-runin]");
  const runSelect = panel.querySelector<HTMLSelectElement>("[data-agent-runin]");
  const query = binsQuery(rows.map((row) => row.dataset.start ?? ""));

  let probe: Probe | null = null;
  let failure: Failure | null = canRead ? null : { status: 409, error: "not_running" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  /** Rows already opened for a stalled install, so the person's own closing of one is not undone on the next look. */
  const opened = new Set<string>();

  const timeAt = (key: string): number | null => {
    const raw = sessionStorage.getItem(key);
    const at = raw ? Number(raw) : NaN;
    return Number.isFinite(at) ? at : null;
  };
  const startedAt = (agentId: string) => timeAt(KEY(computerId, agentId));
  const firstStart = (agentId: string) => (FIRST_START_AGENTS.includes(agentId) ? timeAt(firstStartKey(computerId)) : null);
  const visible = () => !panel.hidden && panel.closest<HTMLElement>("[data-view]")?.hidden === false;

  function render(): void {
    const now = Date.now();
    let waiting = false;
    for (const row of rows) {
      const id = row.dataset.agentId ?? "";
      const bin = binOf(row.dataset.start ?? "");
      let began = startedAt(id);
      let state = stateFor(bin, probe, began, now, firstStart(id));
      /* Once it is there, the note that it was being installed is done with. */
      if (state === "installed" && began !== null) {
        sessionStorage.removeItem(KEY(computerId, id));
        began = null;
      }
      if (state === "arriving" || state === "installing" || state === "stalled") waiting = true;
      const sign = signInFor(id, row.dataset.hasFile === "1", probe, (row.dataset.keyEnvs ?? "").split(",").filter(Boolean));
      row.dataset.state = state;
      row.dataset.sign = sign.tone;
      const line = row.querySelector<HTMLElement>("[data-agent-state]");
      if (line) line.textContent = stateLine(state, sign);
      const install = row.querySelector<HTMLButtonElement>("[data-run-agent]");
      const run = row.querySelector<HTMLButtonElement>("[data-start-agent]");
      if (install) {
        install.hidden = state === "installed" || state === "arriving";
        install.textContent = state === "stalled" ? "Install again" : "Install";
      }
      if (run) run.hidden = state !== "installed";
      for (const button of row.querySelectorAll<HTMLElement>("[data-signin-agent], [data-second-agent]")) button.hidden = state !== "installed";
      for (const part of row.querySelectorAll<HTMLElement>("[data-agent-uninstall], [data-agent-uninstall-none]")) part.hidden = state !== "installed";
      const help = row.querySelector<HTMLElement>("[data-agent-help]");
      if (help) help.hidden = state !== "stalled";
      /* A stalled install opens its row once, so the way forward is on screen. */
      if (state === "stalled" && !opened.has(id)) {
        opened.add(id);
        const details = row.querySelector<HTMLDetailsElement>("details.adet");
        if (details) details.open = true;
      }
    }
    if (note && noteText) {
      const text = failure ? (demo ? "This is a demo computer, so nothing is installed on it and nothing can be installed. On a real computer this list shows what is installed." : whyUnknown(failure.status, failure.error)) : "";
      note.hidden = text === "";
      noteText.textContent = text;
      const start = note.querySelector<HTMLElement>("[data-agents-start]");
      if (start) start.hidden = demo || failure?.error !== "not_running";
    }
    schedule(waiting);
  }

  /** While an install is under way the computer is asked every few seconds; afterwards, only when the person looks again. */
  function schedule(waiting: boolean): void {
    clearTimeout(timer);
    if (!waiting || !visible()) return;
    const now = Date.now();
    const oldest = Math.min(...rows.map((row) => startedAt(row.dataset.agentId ?? "") ?? Infinity));
    const first = timeAt(firstStartKey(computerId));
    /* A new computer that is still installing by itself is asked often, whatever else is under way. */
    const age = first !== null && now - first < FIRST_START_MS ? 0 : now - oldest;
    if (age > GIVE_UP_MS) return;
    timer = setTimeout(() => void refresh(), age < STALL_MS ? 4000 : 10_000);
  }

  async function refresh(): Promise<void> {
    if (!canRead) {
      render();
      return;
    }
    const mine = ++generation;
    try {
      const response = await fetch(await relayHttp(computerId, `/agents?bins=${encodeURIComponent(query)}`), { credentials: "same-origin", cache: "no-store" });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; installed?: string[]; signedIn?: Record<string, boolean>; keys?: string[]; error?: string } | null;
      if (mine !== generation) return;
      if (response.ok && body?.ok && Array.isArray(body.installed)) {
        probe = { installed: body.installed, signedIn: body.signedIn ?? {}, keys: body.keys ?? [] };
        failure = null;
      } else {
        probe = null;
        failure = { status: response.status, error: body?.error };
      }
    } catch {
      if (mine !== generation) return;
      probe = null;
      failure = { status: 0, error: "unreachable" };
    }
    render();
  }

  /* ── what the buttons do ── */

  /** Open a terminal that types `line`. An agent's own terminal carries the agent, so its pane shows the agent's name and logo. */
  const terminal = (line: string, extra: Record<string, unknown> = {}) => document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", run: line, ...extra } }));
  const asAgent = (row: HTMLElement | null | undefined): Record<string, unknown> =>
    row?.dataset.agentId ? { kind: "agent", agent: row.dataset.agentId, agentName: row.querySelector(".arow__name")?.textContent?.trim() } : {};

  document.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const run = target.closest?.<HTMLButtonElement>("[data-start-agent]");
    if (run) {
      /* The button sits inside the row's summary: without this the same click would also open or close the row. */
      event.preventDefault();
      const row = run.closest<HTMLElement>("[data-agent-row]");
      const start = row?.dataset.start ?? "";
      const folder = runSelect?.value ? cleanFolder(`${REPOS_DIR}/${runSelect.value}`) : undefined;
      if (start) terminal(start, { ...asAgent(row), folder });
      return;
    }
    const line = target.closest?.<HTMLButtonElement>("[data-signin-agent], [data-second-agent]");
    if (line?.dataset.line) {
      terminal(line.dataset.line, line.matches("[data-second-agent]") ? asAgent(line.closest<HTMLElement>("[data-agent-row]")) : {});
      return;
    }
    /* Uninstall is two steps, so a press that was meant for something else cannot remove an agent: ask, then confirm. */
    const ask = target.closest?.<HTMLElement>("[data-uninstall-ask]");
    if (ask) {
      event.preventDefault();
      const confirm = ask.closest(".aun")?.querySelector<HTMLElement>("[data-uninstall-confirm]");
      if (confirm) confirm.hidden = false;
      ask.hidden = true;
      return;
    }
    if (target.closest?.("[data-uninstall-cancel]")) {
      const box = target.closest(".aun");
      box?.querySelector<HTMLElement>("[data-uninstall-confirm]")?.setAttribute("hidden", "");
      const again = box?.querySelector<HTMLElement>("[data-uninstall-ask]");
      if (again) again.hidden = false;
      return;
    }
    const remove = target.closest?.<HTMLButtonElement>("[data-uninstall-run]");
    if (remove?.dataset.line) {
      terminal(remove.dataset.line);
      remove.closest(".aun")?.querySelector<HTMLElement>("[data-uninstall-confirm]")?.setAttribute("hidden", "");
      const again = remove.closest(".aun")?.querySelector<HTMLElement>("[data-uninstall-ask]");
      if (again) again.hidden = false;
      /* The terminal takes a moment to finish; look a few times so the row turns back to Install by itself. */
      for (const wait of [4000, 12_000, 30_000]) setTimeout(() => visible() && void refresh(), wait);
      return;
    }
    if (target.closest?.("[data-agents-check]")) {
      void refresh();
      return;
    }
    if (target.closest?.("[data-atab='agents'], [data-panel='keys']")) setTimeout(() => visible() && void refresh(), 0);
  });

  /* An install that was just started: remember when, show it at once, and start asking. */
  document.addEventListener("cubs:agent-install-started", (event) => {
    const id = (event as CustomEvent<{ id?: string }>).detail?.id ?? "";
    if (!rows.some((row) => row.dataset.agentId === id)) return;
    sessionStorage.setItem(KEY(computerId, id), String(Date.now()));
    opened.delete(id);
    render();
  });

  /* Coming back to the tab (from the terminal where it was installing) looks again. */
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && visible() && void refresh());
  window.addEventListener("focus", () => visible() && void refresh());

  /* The folders an agent can be run in: the repos the sidebar lists. */
  document.addEventListener("cubs:repos-list", (event) => {
    if (!runSelect || !runIn) return;
    const names = (event as CustomEvent<{ names?: string[] }>).detail?.names ?? [];
    const keep = runSelect.value;
    runSelect.replaceChildren(new Option("Home folder", ""), ...names.map((name) => new Option(name, name)));
    runSelect.value = names.includes(keep) ? keep : "";
    runIn.hidden = names.length === 0;
  });

  render();
  if (visible()) void refresh();
}
