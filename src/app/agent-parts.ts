/** What the Race and Crew pages share: choosing a repo and agents, an agent's logo and steps, its changes, and a button that asks twice. */
import { NAME, type MakeAgent } from "./make-core.ts";
import { STEP } from "./race-core.ts";
import { drawFiles, type ChangedFiles } from "./wb-changes.ts";
import { button, call, el, plural, say } from "./wb-core.ts";

/** What the computer says about itself before anything is started (RACE_SETUP). */
export interface AgentSetup {
  repos: { path: string; name: string; branch: string; empty: boolean; changed: number; check: string }[];
  agents: Record<"claude" | "codex", { installed: boolean; signedIn: boolean }>;
  ramGb: number;
}

export function markOf(agent: MakeAgent): HTMLElement {
  const tile = el("span", "rc-mark");
  const drawn = document.querySelector<HTMLTemplateElement>(`template[data-rc-mark="${agent}"]`)?.content.cloneNode(true);
  if (drawn) tile.append(drawn);
  tile.setAttribute("aria-hidden", "true");
  return tile;
}

/** The repos to choose from, the check that goes with the chosen one, and what the agents will not see. */
export function wireRepo({ select, check, hint, start, status }: { select: HTMLSelectElement; check: HTMLInputElement; hint: HTMLElement; start: HTMLButtonElement; status: HTMLElement }): (setup: AgentSetup) => void {
  let repos: AgentSetup["repos"] = [], suggested = "";
  const drawRepo = (): void => {
    const repo = repos.find((one) => one.path === select.value);
    if (!repo) return;
    if (check.value === suggested) check.value = repo.check;
    suggested = repo.check;
    hint.textContent = repo.changed > 0 ? `Agents start from the last commit. ${plural(repo.changed, "file")} you changed since then ${repo.changed === 1 ? "is" : "are"} not in their copies.` : "";
    hint.hidden = hint.textContent === "";
  };
  select.addEventListener("change", drawRepo);
  return (setup) => {
    repos = setup.repos.filter((repo) => !repo.empty && repo.branch !== "");
    const before = select.value;
    select.replaceChildren(...repos.map((repo) => new Option(`${repo.path.replace(/^repos\//, "")} (${repo.branch})`, repo.path)));
    if (repos.some((repo) => repo.path === before)) select.value = before;
    start.disabled = repos.length === 0;
    if (repos.length === 0) say(status, setup.repos.length === 0 ? "There is no git repo in the home folder yet. Add one with Add Repo in the sidebar." : "Your repos have no commits yet. Make a first one, so the agents have something to start from.");
    drawRepo();
  };
}

/** One agent to choose, and a model for it. `title` names it on its own, `called` in a sentence. */
export function agentRow<A extends MakeAgent>(one: { agent: A; model: string }, row: { agents: readonly A[]; setup: AgentSetup | null; title: string; called: string; changed(): void; remove: (() => void) | null }): HTMLElement {
  const pick = el("select");
  for (const agent of row.agents) pick.append(new Option(agent !== "free" && row.setup && !row.setup.agents[agent as "claude"].installed ? `${NAME[agent]} (not installed)` : NAME[agent], agent));
  pick.value = one.agent;
  pick.setAttribute("aria-label", row.title);
  pick.addEventListener("change", () => { one.agent = pick.value as A; one.model = ""; row.changed(); });
  const model = el("input", "wb-mono");
  model.value = one.model;
  model.maxLength = 80;
  model.placeholder = one.agent === "claude" ? "Model: opus, sonnet…" : "Model";
  model.autocapitalize = "off";
  model.autocomplete = "off";
  model.spellcheck = false;
  model.setAttribute("aria-label", `Model for ${row.called}, optional`);
  model.addEventListener("input", () => (one.model = model.value));
  const drop = button("Remove", "wb-btn--small", () => row.remove?.());
  drop.setAttribute("aria-label", `Remove ${row.called}`);
  drop.hidden = row.remove === null;
  return el("div", "rc-pick", markOf(one.agent), el("div", "wb-field rc-pick__agent", pick), one.agent === "free" ? el("p", "wb-fine rc-pick__model", "No account needed.") : el("div", "wb-field rc-pick__model", model), drop);
}

/** Who of them cannot start yet, because it never signed in here. */
export function signInFirst(agents: readonly MakeAgent[], setup: AgentSetup | null): string {
  const names = [...new Set(agents)].filter((agent): agent is "claude" | "codex" => agent !== "free" && setup !== null && setup.agents[agent].installed && !setup.agents[agent].signedIn).map((agent) => NAME[agent]);
  return names.length > 0 ? `No sign-in found for ${names.join(" and ")}. Run it once in a terminal first.` : "";
}

export const feedLines = (feed: { kind: string; text: string }[]): HTMLElement[] =>
  feed.length === 0 ? [el("li", "", "Starting…")] : feed.slice(-5).map((step) => el("li", step.kind === "say" ? "" : "wb-mono", STEP[step.kind] ? el("b", "", `${STEP[step.kind]} `) : null, step.text));

/** "See changes": reads what one agent changed and shows it in `box`, with `card` as wide as the page. */
export function changesButton(path: string, box: HTMLElement, card: () => HTMLElement): { button: HTMLButtonElement; close(): void } {
  const set = (open: boolean): void => {
    box.hidden = !open;
    self.setAttribute("aria-expanded", String(open));
    self.textContent = open ? "Hide changes" : "See changes";
    card().classList.toggle("rc-lane--open", open);
  };
  const self = button("See changes", "wb-btn--small", async () => {
    set(box.hidden === true);
    if (box.hidden) return;
    box.replaceChildren(el("p", "wb-status", "Reading…"));
    const got = await call<ChangedFiles>(path);
    box.replaceChildren(...(got.ok ? drawFiles(path, got.data) : [el("p", "wb-note", got.error.message)]));
  });
  box.hidden = true;
  self.setAttribute("aria-expanded", "false");
  return { button: self, close: () => { if (!box.hidden) set(false); } };
}

/** For what cannot be undone: the first press asks, the second does it. */
export const sureButton = (label: string, sure: string, run: (self: HTMLButtonElement) => void): HTMLButtonElement =>
  button(label, "wb-btn--danger", (self) => {
    if (self.dataset.sure === "1") return run(self);
    self.dataset.sure = "1";
    self.textContent = sure;
    setTimeout(() => { delete self.dataset.sure; if (!self.disabled) self.textContent = label; }, 4000);
  });
