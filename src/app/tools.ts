/**
 * Agents & Tools, Tools tab: the tools (MCP servers) the agents on this computer have, and a + to add one.
 *
 * Nothing here is stored by Cubs. Each agent keeps its own list in its own settings file; this reads those files through
 * the same read-only route the Files view uses and shows only the names. Adding or removing a tool opens a terminal and
 * types the agent's own command into it, so the person sees exactly what ran. The line comes from `buildAdd` and
 * `buildRemove` (tools-core.ts), which accept nothing but plain words.
 */
import { TOOL_AGENTS, TOOLS, type Tool, type ToolAgent } from "../data/tools";
import { ask, explain } from "./files";
import { SAFE_COMMAND, SAFE_URL, TOOL_NAME, buildAdd, buildRemove, readTools, type FoundTool, type ToolSpec } from "./tools-core";

interface Row {
  agent: ToolAgent;
  tool: FoundTool;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** A read that cannot work for any agent at all, as opposed to one agent having nothing or an unreadable file. */
const WHOLE_FAILURES = new Set(["not_running", "unsupported", "signed_out", "unreachable"]);

export function wireTools(): void {
  const box = document.querySelector<HTMLElement>("[data-tools]");
  const list = document.querySelector<HTMLElement>("[data-tools-list]");
  const status = document.querySelector<HTMLElement>("[data-tools-status]");
  const notes = document.querySelector<HTMLElement>("[data-tools-notes]");
  const count = document.querySelector<HTMLElement>("[data-tools-count]");
  const addButton = document.querySelector<HTMLButtonElement>("[data-tool-add]");
  const dialog = document.querySelector<HTMLDialogElement>("[data-tooladd]");
  const dialogTitle = document.querySelector<HTMLElement>("[data-tooladd-title]");
  const dialogBody = document.querySelector<HTMLElement>("[data-tooladd-body]");
  if (!box || !list || !status || !notes || !count || !addButton || !dialog || !dialogTitle || !dialogBody) return;
  /* Narrowed once, so the closures below keep the types. */
  const ui = { box, list, status, notes, count, addButton, dialog, dialogTitle, dialogBody };

  const canRead = ui.box.dataset.canRead === "1";
  const computerId = () => document.querySelector<HTMLElement>("[data-ws]")?.dataset.computerId ?? "";

  let rows: Row[] = [];
  /** The agents whose settings file exists on the computer, so they are the ones to offer first. */
  let used = new Set<string>();
  let generation = 0;

  const has = (agentId: string, name: string) => rows.some((row) => row.agent.id === agentId && row.tool.name === name);

  const runInTerminal = (lines: string[]) => {
    ui.dialog.close();
    document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", run: lines.join(" ; ") } }));
  };

  /* ── the list ── */

  function render(): void {
    const sorted = [...rows].sort((a, b) => a.tool.name.localeCompare(b.tool.name, "en", { sensitivity: "base" }) || a.agent.name.localeCompare(b.agent.name));
    ui.count.textContent = sorted.length ? String(sorted.length) : "";
    const items = sorted.map((row) => {
      const item = el("li", "toolrow");
      item.setAttribute("data-tool-row", "");
      item.dataset.toolName = row.tool.name;
      item.dataset.toolAgent = row.agent.id;
      const tile = el("span", "toolrow__tile", row.tool.name.slice(0, 1).toUpperCase());
      tile.setAttribute("aria-hidden", "true");
      const main = el("div", "toolrow__main");
      const where = row.tool.remote ? `on the web${row.tool.host ? `, ${row.tool.host}` : ""}` : "runs on this computer";
      main.append(el("span", "toolrow__name", row.tool.name), el("span", "toolrow__sub", `${row.agent.name} · ${where}`));
      item.append(tile, main);
      const remove = buildRemove(row.agent.id, row.tool.name);
      if (remove) {
        const button = el("button", "ws-btn ws-btn--quiet toolrow__remove", "Remove");
        button.type = "button";
        button.setAttribute("data-tool-remove", "");
        button.setAttribute("aria-label", `Remove ${row.tool.name} from ${row.agent.name}`);
        button.addEventListener("click", () => confirmRemove(row, remove));
        item.append(button);
      }
      return item;
    });
    ui.list.replaceChildren(...items);
    ui.status.hidden = sorted.length > 0;
    if (sorted.length === 0 && !ui.status.textContent) {
      if (used.size === 0) {
        /* A tool belongs to an agent, so with no agent set up there is nothing to add it to yet: say so, and go where one is installed. */
        ui.status.textContent = "No agent has been used on this computer yet, so there are no tools to show. Tools belong to an agent: install Claude Code, Codex or Gemini CLI first. ";
        const go = el("button", "ws-btn ws-btn--primary", "Open Agents");
        go.type = "button";
        go.setAttribute("data-atab", "agents");
        go.setAttribute("data-tools-goto-agents", "");
        ui.status.append(go);
      } else {
        ui.status.textContent = "No tools yet. Press Add tool to give Claude Code, Codex or Gemini CLI one.";
      }
    }
  }

  function note(message: string, command?: string): HTMLElement {
    const item = el("li", "tnote", message);
    if (command) {
      const button = el("button", "tnote__run", `Run ${command}`);
      button.type = "button";
      button.addEventListener("click", () => document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", run: command } })));
      item.append(" ", button);
    }
    return item;
  }

  type Answered = Awaited<ReturnType<typeof ask>>;
  const isWhole = (answer: Answered) => answer.status === 401 || (answer.body.error !== undefined && WHOLE_FAILURES.has(answer.body.error));

  /**
   * Whether a settings file is there, read from folder listings rather than by asking for it: a missing file is a 404, which
   * the browser prints to the console as an error for every person who has not used that agent. "maybe" is a file the
   * listing cannot settle (a link, or a home folder with too many entries to list whole), and is then simply asked for.
   */
  async function presence(path: string, listings: Map<string, Promise<Answered>>): Promise<"yes" | "no" | "maybe" | Answered> {
    const segments = path.split("/");
    let folder = "";
    for (const [index, segment] of segments.entries()) {
      let listing = listings.get(folder);
      if (!listing) {
        listing = ask(computerId(), "files", folder);
        listings.set(folder, listing);
      }
      const answer = await listing;
      if (!answer.body.ok) return answer;
      const entry = answer.body.entries?.find((candidate) => candidate.name === segment);
      if (!entry) return answer.body.truncated ? "maybe" : "no";
      const last = index === segments.length - 1;
      if (entry.kind === "link") return "maybe";
      if (last) return entry.kind === "file" ? "yes" : "no";
      if (entry.kind !== "dir") return "no";
      folder = folder ? `${folder}/${segment}` : segment;
    }
    return "no";
  }

  function clear(message: string): void {
    rows = [];
    ui.list.replaceChildren();
    ui.notes.replaceChildren();
    ui.count.textContent = "";
    ui.status.hidden = false;
    ui.status.textContent = message;
  }

  async function load(): Promise<void> {
    if (!canRead) return;
    const run = ++generation;
    ui.status.hidden = false;
    ui.status.textContent = "Reading the agents' settings…";
    const listings = new Map<string, Promise<Answered>>();
    const checked = await Promise.all(TOOL_AGENTS.map(async (agent) => ({ agent, there: await presence(agent.file, listings) })));
    if (run !== generation) return;
    const refused = checked.map(({ there }) => there).find((there): there is Answered => typeof there === "object" && isWhole(there));
    if (refused) {
      clear(explain(refused.status, refused.body.error));
      return;
    }
    const found: Row[] = [];
    const seen = new Set<string>();
    const problems: HTMLElement[] = [];
    for (const { agent, there } of checked) {
      /* No file just means the agent has not been used here. */
      if (there === "no") continue;
      seen.add(agent.id);
      /* A listing that failed for this agent only (an unreadable folder) is said, with a way to look in a terminal. */
      const answer = typeof there === "object" ? there : await ask(computerId(), "file", agent.file);
      if (run !== generation) return;
      if (isWhole(answer)) {
        clear(explain(answer.status, answer.body.error));
        return;
      }
      if (answer.body.ok && typeof answer.body.text === "string" && typeof there !== "object") {
        const tools = readTools(agent.id, answer.body.text);
        if (tools === null) problems.push(note(`${agent.name}'s settings file could not be read here.`, agent.listCommand));
        else for (const tool of tools) found.push({ agent, tool });
        continue;
      }
      if (answer.body.error === "not_found") {
        seen.delete(agent.id);
        continue;
      }
      problems.push(note(`${agent.name}: ${explain(answer.status, answer.body.error)}`, agent.listCommand));
    }
    rows = found;
    used = seen;
    ui.notes.replaceChildren(...problems);
    ui.status.textContent = "";
    render();
  }

  /* ── the window ── */

  const actions = (...nodes: HTMLElement[]) => {
    const row = el("div", "ask__actions");
    row.append(...nodes);
    return row;
  };
  const cancel = () => {
    const button = el("button", "ws-btn ws-btn--quiet", "Cancel");
    button.type = "button";
    button.addEventListener("click", () => ui.dialog.close());
    return button;
  };
  const link = (label: string, href: string) => {
    const a = el("a", "connect__link", label);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  };
  const show = (title: string, ...nodes: HTMLElement[]) => {
    ui.dialogTitle.textContent = title;
    const wrap = el("div", "connect__step");
    wrap.append(...nodes);
    ui.dialogBody.replaceChildren(wrap);
    if (!ui.dialog.open) ui.dialog.showModal();
  };
  const back = (to: () => void) => {
    const button = el("button", "connect__back");
    button.type = "button";
    button.append(el("span", "", "‹"), document.createTextNode(" Back"));
    button.addEventListener("click", to);
    return button;
  };

  /** Step 1: which tool. */
  function pick(): void {
    const options = el("div", "connect__opts");
    const choice = (id: string, title: string, detail: string, onPick: () => void) => {
      const button = el("button", "connect__opt");
      button.type = "button";
      button.setAttribute("data-tool-pick", id);
      button.append(el("span", "connect__opt-title", title), el("span", "connect__opt-detail", detail));
      button.addEventListener("click", onPick);
      return button;
    };
    for (const tool of TOOLS) options.append(choice(tool.id, tool.name, tool.does, () => configure(tool)));
    options.append(choice("custom", "Your own", "A server's web address, or a command that starts one on this computer.", () => configure(null)));
    show(
      "Add a tool",
      el("p", "connect__lead", "A tool is something an agent can call, such as a documentation search. Pick one, then which agents get it."),
      options,
      el("p", "connect__fine", "Works with Claude Code, Codex and Gemini CLI. Other agents keep their tools in their own settings."),
      actions(cancel()),
    );
  }

  /** Step 2: name it, choose the agents, and see the exact lines that will run. */
  function configure(tool: Tool | null): void {
    const form = el("form", "connect__form");
    form.noValidate = true;
    const intro: HTMLElement[] = [];
    let nameInput: HTMLInputElement | null = null;
    let valueInput: HTMLInputElement | null = null;
    const kindInputs: HTMLInputElement[] = [];

    if (tool) {
      intro.push(el("h3", "connect__method", tool.name), el("p", "connect__lead", tool.does), el("code", "adet__cmd mono", tool.url));
    } else {
      intro.push(el("h3", "connect__method", "Your own tool"));
      const nameField = el("label", "field");
      nameInput = el("input", "field__input");
      nameInput.name = "tool-name";
      nameInput.autocomplete = "off";
      nameInput.spellcheck = false;
      nameInput.placeholder = "docs";
      nameInput.setAttribute("data-tool-name-input", "");
      nameField.append(el("span", "field__label", "Name"), nameInput);
      const kinds = el("fieldset", "tkinds");
      kinds.append(el("legend", "field__label", "It is"));
      for (const [value, label] of [["url", "A web address"], ["command", "A command on this computer"]] as const) {
        const wrap = el("label", "tkind");
        const radio = el("input");
        radio.type = "radio";
        radio.name = "tool-kind";
        radio.value = value;
        radio.checked = value === "url";
        radio.setAttribute("data-tool-kind", value);
        kindInputs.push(radio);
        wrap.append(radio, el("span", "", label));
        kinds.append(wrap);
      }
      const valueField = el("label", "field");
      valueInput = el("input", "field__input");
      valueInput.name = "tool-value";
      valueInput.autocomplete = "off";
      valueInput.spellcheck = false;
      valueInput.setAttribute("data-tool-value", "");
      valueField.append(el("span", "field__label", "Address"), valueInput);
      intro.push(nameField, kinds, valueField);
    }

    /* The agents it can be added to. The ones with a settings file here come ticked: they are the ones in use. */
    const agentsBox = el("fieldset", "tkinds tkinds--agents");
    agentsBox.append(el("legend", "field__label", "Add it to"));
    const boxes: Array<{ agent: ToolAgent; input: HTMLInputElement; hint: HTMLElement }> = [];
    const anyUsed = TOOL_AGENTS.some((agent) => used.has(agent.id));
    for (const agent of TOOL_AGENTS) {
      const wrap = el("label", "tkind");
      const input = el("input");
      input.type = "checkbox";
      input.value = agent.id;
      input.checked = anyUsed ? used.has(agent.id) : agent.id === "claude-code";
      input.setAttribute("data-tool-agent-pick", agent.id);
      const hint = el("span", "tkind__hint");
      wrap.append(input, el("span", "", agent.name), hint);
      agentsBox.append(wrap);
      boxes.push({ agent, input, hint });
    }

    const preview = el("div", "tpreview");
    const error = el("p", "connect__error");
    error.setAttribute("role", "alert");
    const go = el("button", "ws-btn ws-btn--primary", "Add tool");
    go.type = "submit";
    go.setAttribute("data-tool-go", "");

    const spec = (): ToolSpec | null => {
      if (tool) return { kind: "url", url: tool.url };
      const kind = kindInputs.find((input) => input.checked)?.value;
      const value = valueInput?.value.trim() ?? "";
      if (kind === "command") return SAFE_COMMAND.test(value) ? { kind: "command", command: value } : null;
      return SAFE_URL.test(value) ? { kind: "url", url: value } : null;
    };
    const name = () => (tool ? tool.id : (nameInput?.value.trim() ?? ""));

    /** The lines for the ticked agents, or null with the reason shown while what was typed is not allowed. */
    const lines = (): string[] | null => {
      error.textContent = "";
      for (const { agent, input, hint } of boxes) {
        const taken = TOOL_NAME.test(name()) && has(agent.id, name());
        input.disabled = taken;
        if (taken) input.checked = false;
        hint.textContent = taken ? "already has it" : "";
      }
      const chosen = boxes.filter(({ input }) => input.checked).map(({ agent }) => agent);
      const what = spec();
      preview.replaceChildren();
      if (!TOOL_NAME.test(name())) {
        if (name()) error.textContent = "A name is letters, digits, - and _, up to 40 of them.";
        return null;
      }
      if (!what) {
        if (valueInput?.value.trim()) error.textContent = kindInputs.find((input) => input.checked)?.value === "command" ? "A command is plain words: letters, digits and . _ : / @ = , + -" : "An address starts with https:// and has no ? or # in it.";
        return null;
      }
      if (chosen.length === 0) return null;
      const out = chosen.map((agent) => buildAdd(agent.id, name(), what));
      preview.append(el("p", "adet__label", out.length === 1 ? "Runs in a terminal on this computer" : "Runs in a terminal on this computer, one after the other"));
      for (const line of out) preview.append(el("code", "adet__cmd mono", line));
      return out;
    };
    const refresh = () => {
      go.disabled = lines() === null;
    };
    for (const input of [nameInput, valueInput, ...kindInputs, ...boxes.map(({ input }) => input)]) input?.addEventListener("input", refresh);
    for (const input of kindInputs) {
      input.addEventListener("change", () => {
        const label = valueInput?.parentElement?.querySelector(".field__label");
        if (label) label.textContent = input.value === "command" ? "Command" : "Address";
        if (valueInput) valueInput.placeholder = input.value === "command" ? "npx -y some-mcp-server" : "https://example.com/mcp";
        refresh();
      });
    }
    if (valueInput) valueInput.placeholder = "https://example.com/mcp";
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const out = lines();
      if (out) runInTerminal(out);
    });

    form.append(...intro, agentsBox, preview, el("p", "connect__fine", "The agent must be installed first (Agents tab). A tool that needs a key is set up in the agent's own settings."), error);
    form.append(actions(...(tool ? [link("Where this comes from", tool.source)] : []), cancel(), go));
    show("Add a tool", back(pick), form);
    refresh();
    (nameInput ?? valueInput ?? go).focus();
  }

  /** Remove: one step to look at the line first, because it changes the agent's settings. */
  function confirmRemove(row: Row, line: string): void {
    const go = el("button", "ws-btn ws-btn--danger", "Remove");
    go.type = "button";
    go.setAttribute("data-tool-remove-go", "");
    go.addEventListener("click", () => runInTerminal([line]));
    const code = el("code", "adet__cmd mono", line);
    show(
      `Remove ${row.tool.name}`,
      el("p", "connect__lead", `${row.agent.name} stops using ${row.tool.name}. A terminal runs this on the computer; nothing else changes.`),
      code,
      actions(cancel(), go),
    );
    go.focus();
  }

  /* ── wiring ── */

  ui.addButton.addEventListener("click", () => {
    if (ui.addButton.disabled) return;
    pick();
  });
  ui.dialog.addEventListener("close", () => ui.dialogBody.replaceChildren());

  const visible = () => !ui.box.closest<HTMLElement>("[data-apanel]")!.hidden && ui.box.closest<HTMLElement>("[data-view]")?.hidden === false;
  /* Read again whenever the tab is brought up: a tool added in a terminal shows when the person comes back to look. */
  document.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (!target.closest?.("[data-atab='tools'], [data-panel='keys']")) return;
    setTimeout(() => {
      if (visible()) void load();
    }, 0);
  });
  if (visible()) void load();
  else if (!canRead) ui.status.hidden = false;
}
