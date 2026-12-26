/**
 * Repos: the list under "Repos" in the sidebar, and the Add Repo window.
 *
 * The list is what is really on the computer: the folders of `~/repos` that hold a `.git`. It is read with the same file
 * listing the Files pane uses (names only), so a repo cloned by hand, or by an agent, shows up too. Nothing about a repo is
 * stored by Cubs.
 *
 * Add Repo does not clone or create anything itself. It checks what was typed and then asks the workspace to open a terminal
 * and type one line, so the person watches git do it, sees any sign-in prompt for a private repo, and any error.
 */
import { ask } from "./files";
import { cleanFolder, lookOf, MAX_TERMINALS, sideLabel, SHELLS, type Kind, type Running } from "./names-core";
import { drawIcon, isAgentBin, lookMark, type IconName } from "./icons";
import { REPOS_DIR, REPO_NAME, cloneLine, createLine, cleanRepoName, parseGitIdentity, whyNotAddress, whyNotBranch, whyNotIdentity, whyNotName, worktreeLine, type Identity } from "./repos-core";

/** A terminal as the workspace reports it: its title, kind, the folder it was started in, and whether this screen shows it. */
interface Listed {
  name: string;
  title: string;
  kind: Kind;
  agent?: string;
  folder?: string;
  shown: boolean;
  /** What the computer says runs in it; absent on a computer made before it could say. */
  running?: Running;
}

/** The sample repos of a computer with no server behind it. */
const DEMO_REPOS = ["atlas-web", "atlas-api"];

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export function wireRepos(): void {
  const root = document.querySelector<HTMLElement>("[data-ws]");
  const list = document.querySelector<HTMLElement>("[data-repos-list]");
  const none = document.querySelector<HTMLElement>("[data-repos-empty]");
  const refreshButton = document.querySelector<HTMLButtonElement>("[data-repos-refresh]");
  if (!root || !list || !none) return;
  const computerId = root.dataset.computerId ?? "";
  const running = root.dataset.running === "true" && root.dataset.provisioned === "true";
  /* A computer with no server behind it shows a sample tree, marked as one, so what the sidebar looks like when it is live can be seen. */
  const demo = root.dataset.demo === "true";
  let names: string[] = demo ? [...DEMO_REPOS] : [];
  let terms: Listed[] = [];
  let limit = MAX_TERMINALS;
  let reading: Promise<void> | null = null;
  let again = false;
  /** Repos folded shut by the person; everything else is open. */
  const folded = new Set<string>();
  /** Who git commits as on this computer, read from its `.gitconfig`; null when it has none. */
  let identity: Identity | null = null;

  /** The repo a folder belongs to: `repos/web` and anything under it. */
  const repoOf = (folder: string | undefined): string | null => {
    const match = folder ? /^repos\/([^/]+)/.exec(folder) : null;
    return match && names.includes(match[1]!) ? match[1]! : null;
  };

  const act = (className: string, label: string, icon: IconName, attribute: string, value: string, run: () => void, disabled = false): HTMLButtonElement => {
    const button = el("button", className);
    button.type = "button";
    button.setAttribute(attribute, value);
    button.setAttribute("aria-label", label);
    button.title = label;
    button.disabled = disabled;
    button.append(drawIcon(icon, "rp__glyph"));
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      run();
    });
    return button;
  };

  /** Words for what a terminal is now, for its label and tooltip. */
  const describe = (term: Listed, look: ReturnType<typeof lookOf>): string => {
    const program = term.running?.program ?? "";
    if (look.icon === "web") return `dev server on port ${look.port}${program ? `, running ${program}` : ""}`;
    if (look.icon === "agent") return `${look.bin ? `agent, running ${look.bin}` : "agent"}${look.port ? `, listening on port ${look.port}` : ""}`;
    if (look.icon === "edit") return `editing a file in ${program}`;
    if (look.icon === "server") return "dev server";
    return program && !SHELLS.has(program) ? `terminal, running ${program}` : "terminal";
  };

  const terminalRow = (term: Listed): HTMLElement => {
    const look = lookOf(term.kind, term.running, isAgentBin);
    const what = describe(term, look);
    const item = el("li", `trm trm--${look.icon}${term.shown ? " is-on" : ""}`);
    const open = el("button", "trm__open");
    open.type = "button";
    open.dataset.termRow = term.name;
    open.dataset.termLook = look.icon;
    open.title = `${term.title}: ${what}${term.shown ? ". On this screen" : ". Click to show it"}`;
    open.setAttribute("aria-label", `${term.title}, ${what}${term.shown ? ", open on this screen" : ""}`);
    open.append(lookMark(look, term.agent), el("span", "trm__name", term.title));
    const side = sideLabel(look, term.running);
    if (side?.kind === "port") {
      const pill = el("span", "trm__port", side.text);
      pill.dataset.termPort = side.text.slice(1);
      open.append(pill);
    } else if (side?.kind === "branch") {
      const pill = el("span", "trm__branch");
      pill.dataset.termBranch = side.text;
      pill.title = `On branch ${side.text}`;
      pill.append(drawIcon("branch", "trm__branch-ico"), el("span", "trm__branch-name", side.text));
      open.append(pill);
    } else if (side) {
      const word = el("span", "trm__prog", side.text);
      word.dataset.termProgram = side.text;
      open.append(word);
    }
    open.addEventListener("click", () => document.dispatchEvent(new CustomEvent("cubs:show-terminal", { detail: { name: term.name } })));
    const actions = el("span", "rp__acts");
    /* A dev server's port: the dialog opens it in a browser tab of its own, or says how to reach it at localhost over SSH. */
    if (look.port) {
      const port = look.port;
      actions.append(act("rp__act", `Open port ${port}`, "web", "data-term-port-open", String(port), () => document.dispatchEvent(new CustomEvent("cubs:ask-port", { detail: { port } }))));
    }
    actions.append(
      act("rp__act", `Rename ${term.title}`, "rename", "data-term-rename", term.name, () => document.dispatchEvent(new CustomEvent("cubs:ask-rename", { detail: { name: term.name } }))),
      act("rp__act", `End ${term.title}`, "close", "data-term-end", term.name, () => document.dispatchEvent(new CustomEvent("cubs:ask-end", { detail: { name: term.name } }))),
    );
    item.append(open, actions);
    return item;
  };

  const draw = () => {
    /* The Agents page offers these folders to run an agent in. */
    document.dispatchEvent(new CustomEvent("cubs:repos-list", { detail: { names: [...names] } }));
    const inRepo = new Map<string, Listed[]>();
    const elsewhere = new Map<string, Listed[]>();
    for (const term of terms) {
      const repo = repoOf(term.folder);
      const bucket = repo ? inRepo : elsewhere;
      const key = repo ?? (term.folder ? `~/${term.folder}` : "/home/ubuntu");
      bucket.set(key, [...(bucket.get(key) ?? []), term]);
    }
    none.hidden = names.length > 0;
    none.textContent = "No repos yet. Add Repo clones or creates one.";
    list.hidden = names.length === 0 && terms.length === 0;
    const children: HTMLElement[] = names.map((name) => {
      const kids = inRepo.get(name) ?? [];
      const open = !folded.has(name);
      const item = el("li", "rp");
      const row = el("div", "rp__row");
      const chevron = el("button", `rp__chev${open ? " is-open" : ""}`);
      chevron.type = "button";
      chevron.setAttribute("aria-label", `${open ? "Hide" : "Show"} what is open in ${name}`);
      chevron.setAttribute("aria-expanded", open ? "true" : "false");
      chevron.hidden = kids.length === 0;
      chevron.append(drawIcon("chevron", "rp__chev-ico"));
      chevron.addEventListener("click", () => {
        if (folded.has(name)) folded.delete(name);
        else folded.add(name);
        draw();
      });
      const browse = el("button", "rp__open");
      browse.type = "button";
      browse.setAttribute("data-repo-open", name);
      browse.title = `Browse files in ${name}`;
      browse.append(drawIcon("repo", "rp__glyph"), el("span", "rp__name", name));
      browse.addEventListener("click", () => document.dispatchEvent(new CustomEvent("cubs:browse", { detail: { path: `${REPOS_DIR}/${name}` } })));
      const folder = cleanFolder(`${REPOS_DIR}/${name}`);
      const actions = el("span", "rp__acts");
      actions.append(
        act("rp__act", `New terminal in ${name}`, "shell", "data-repo-term", name, () => document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", folder } })), folder === undefined),
        act("rp__act", `New agent in ${name}`, "agent", "data-repo-agent", name, () => document.dispatchEvent(new CustomEvent("cubs:new-terminal", { detail: { kind: "agent", folder } })), folder === undefined),
        act("rp__act", `New worktree of ${name}`, "branch", "data-repo-worktree", name, () => document.dispatchEvent(new CustomEvent("cubs:ask-worktree", { detail: { repo: name } })), !REPO_NAME.test(name)),
      );
      row.append(chevron, browse, actions);
      item.append(row);
      if (kids.length > 0 && open) {
        const group = el("ul", "rp__kids");
        group.append(...kids.map(terminalRow));
        item.append(group);
      }
      return item;
    });
    /* Terminals outside any repo, by the folder they were started in. The home folder reads "Home", the way a person says it. */
    for (const [path, kids] of elsewhere) {
      const key = `loose:${path}`;
      const open = !folded.has(key);
      const label = path === "/home/ubuntu" ? "Home" : path;
      const group = el("li", "rp rp--loose");
      const row = el("div", "rp__row");
      const chevron = el("button", `rp__chev${open ? " is-open" : ""}`);
      chevron.type = "button";
      chevron.setAttribute("aria-label", `${open ? "Hide" : "Show"} the terminals in ${label}`);
      chevron.setAttribute("aria-expanded", open ? "true" : "false");
      chevron.append(drawIcon("chevron", "rp__chev-ico"));
      const head = el("button", "rp__open rp__open--loose");
      head.type = "button";
      head.title = path === "/home/ubuntu" ? "Terminals started in the home folder" : `Terminals started in ${path}`;
      head.append(drawIcon(path === "/home/ubuntu" ? "home" : "repo", "rp__glyph"), el("span", "rp__name", label), el("span", "rp__count", String(kids.length)));
      const toggle = () => {
        if (folded.has(key)) folded.delete(key);
        else folded.add(key);
        draw();
      };
      chevron.addEventListener("click", toggle);
      head.addEventListener("click", toggle);
      row.append(chevron, head);
      group.append(row);
      if (open) {
        const rows = el("ul", "rp__kids");
        rows.append(...kids.map(terminalRow));
        group.append(rows);
      }
      children.push(group);
    }
    /* How many terminals are open of how many may be: near the limit it says how to make room. */
    if (terms.length > 0) {
      const near = terms.length >= limit - 2;
      const meter = el("li", `rps__meter${terms.length >= limit ? " is-full" : near ? " is-near" : ""}`);
      meter.dataset.termMeter = `${terms.length}/${limit}`;
      meter.textContent = terms.length >= limit ? `${terms.length} of ${limit} terminals. End one to open another.` : `${terms.length} of ${limit} terminals`;
      children.push(meter);
    }
    list.replaceChildren(...children);
  };

  document.addEventListener("cubs:terminals", (event) => {
    const detail = (event as CustomEvent<{ terminals?: Listed[]; limit?: number }>).detail;
    const next = Array.isArray(detail?.terminals) ? detail.terminals : [];
    if (typeof detail?.limit === "number") limit = detail.limit;
    /* The workspace reports on every redraw; the tree is only drawn again when something in it changed, so a focused button keeps its focus. */
    if (JSON.stringify(next) === JSON.stringify(terms)) return;
    terms = next;
    draw();
  });

  /** Read `~/repos` and keep the folders that hold a `.git`. A computer that has no `repos` folder is asked nothing more. */
  function refresh(): Promise<void> {
    if (!running || !computerId || demo) return Promise.resolve();
    /* Asked while already reading, for example right after a clone: what is being read may be from before it, so read once
       more. Everyone who asked waits for that last reading. */
    again = true;
    reading ??= (async () => {
      try {
        while (again) {
          again = false;
          await read();
        }
      } finally {
        reading = null;
      }
    })();
    return reading;
  }

  async function read(): Promise<void> {
    const home = await ask(computerId, "files", "");
    if (!home.body.ok || !home.body.entries) return;
    /* Only a file the listing shows is read, so a computer with no `.gitconfig` is not asked for one. */
    if (home.body.entries.some((entry) => entry.name === ".gitconfig" && entry.kind === "file")) {
      const config = await ask(computerId, "file", ".gitconfig");
      identity = config.body.ok && typeof config.body.text === "string" ? parseGitIdentity(config.body.text) : null;
    } else identity = null;
    if (!home.body.entries.some((entry) => entry.name === REPOS_DIR && entry.kind === "dir")) {
      names = [];
      draw();
      return;
    }
    const inside = await ask(computerId, "files", REPOS_DIR);
    if (!inside.body.ok || !inside.body.entries) return;
    const folders = inside.body.entries.filter((entry) => entry.kind === "dir").map((entry) => entry.name).slice(0, 30);
    const found: string[] = [];
    /* Four at a time: each answer is one short listing. */
    for (let at = 0; at < folders.length; at += 4) {
      const batch = folders.slice(at, at + 4);
      const answers = await Promise.all(batch.map((name) => ask(computerId, "files", `${REPOS_DIR}/${name}`)));
      answers.forEach((answer, index) => {
        if (answer.body.ok && answer.body.entries?.some((entry) => entry.name === ".git")) found.push(batch[index]!);
      });
    }
    names = found.sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base", numeric: true }));
    draw();
  }

  refreshButton?.addEventListener("click", () => void refresh());
  window.addEventListener("focus", () => void refresh());
  document.addEventListener("cubs:repos-refresh", () => void refresh());
  void refresh();

  /* ── New worktree ───────────────────────────────────────────────────── */

  const wtDialog = document.querySelector<HTMLDialogElement>("[data-wt-dialog]");
  const wtForm = wtDialog?.querySelector<HTMLFormElement>("[data-wt-form]") ?? null;
  const wtTitle = wtForm?.querySelector<HTMLElement>("[data-wt-title]") ?? null;
  const wtBranch = wtForm?.querySelector<HTMLInputElement>("[data-wt-branch]") ?? null;
  const wtCmd = wtForm?.querySelector<HTMLElement>("[data-wt-cmd]") ?? null;
  const wtNote = wtForm?.querySelector<HTMLElement>("[data-wt-status]") ?? null;
  const wtGo = wtForm?.querySelector<HTMLButtonElement>("[data-wt-go]") ?? null;
  if (wtDialog && wtForm && wtTitle && wtBranch && wtCmd && wtNote && wtGo) {
    let repo = "";
    const wtState = (): { why: string; line: string } => {
      const why = whyNotBranch(wtBranch.value.trim(), repo, names);
      if (why !== "") return { why, line: "" };
      try {
        return { why: "", line: worktreeLine(repo, wtBranch.value.trim()) };
      } catch {
        return { why: "That cannot be used.", line: "" };
      }
    };
    const wtPaint = (showWhy: boolean) => {
      const { why, line } = wtState();
      wtCmd.textContent = line;
      wtCmd.hidden = line === "";
      wtNote.textContent = showWhy || wtBranch.value !== "" ? why : "";
      wtGo.disabled = why !== "";
    };
    document.addEventListener("cubs:ask-worktree", (event) => {
      const asked = (event as CustomEvent<{ repo?: string }>).detail?.repo ?? "";
      if (!REPO_NAME.test(asked)) return;
      repo = asked;
      wtTitle.textContent = `New worktree of ${repo}`;
      wtBranch.value = "";
      wtPaint(false);
      wtDialog.showModal();
      wtBranch.focus();
    });
    wtBranch.addEventListener("input", () => wtPaint(false));
    wtForm.querySelector("[data-wt-cancel]")?.addEventListener("click", () => wtDialog.close());
    wtForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const { why, line } = wtState();
      if (why !== "" || line === "") {
        wtPaint(true);
        wtBranch.focus();
        return;
      }
      wtDialog.close();
      /* The same path as Add Repo: a terminal the person sees, typing the one line shown. */
      document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", run: line } }));
      for (const wait of [3000, 10_000, 30_000]) setTimeout(() => document.dispatchEvent(new CustomEvent("cubs:repos-refresh")), wait);
    });
  }

  /* ── the window ─────────────────────────────────────────────────────── */

  const dialog = document.querySelector<HTMLDialogElement>("[data-repo-dialog]");
  const form = dialog?.querySelector<HTMLFormElement>("[data-repo-form]") ?? null;
  if (!dialog || !form) return;
  const win: HTMLDialogElement = dialog;
  const tabs = [...form.querySelectorAll<HTMLElement>("[data-repo-tab]")];
  const panels = [...form.querySelectorAll<HTMLElement>("[data-repo-panel]")];
  const urlInput = form.querySelector<HTMLInputElement>("[data-repo-url]");
  const nameInput = form.querySelector<HTMLInputElement>("[data-repo-name]");
  const whoBox = form.querySelector<HTMLElement>("[data-repo-who]");
  const whoName = form.querySelector<HTMLInputElement>("[data-repo-who-name]");
  const whoEmail = form.querySelector<HTMLInputElement>("[data-repo-who-email]");
  const whoNote = form.querySelector<HTMLElement>("[data-repo-who-note]");
  const preview = form.querySelector<HTMLElement>("[data-repo-cmd]");
  const note = form.querySelector<HTMLElement>("[data-repo-status]");
  const go = form.querySelector<HTMLButtonElement>("[data-repo-go]");
  if (!urlInput || !nameInput || !preview || !note || !go || !whoBox || !whoName || !whoEmail || !whoNote) return;
  let mode: "clone" | "create" = "clone";

  /** The reason the current choice cannot be used yet, and the line it would type. */
  const state = (): { why: string; line: string } => {
    try {
      if (mode === "clone") {
        const why = whyNotAddress(urlInput.value, names);
        return { why, line: why === "" ? cloneLine(urlInput.value) : "" };
      }
      const why = whyNotName(nameInput.value, names);
      if (why !== "") return { why, line: "" };
      if (identity) return { why: "", line: createLine(nameInput.value, "existing") };
      const whyWho = whyNotIdentity(whoName.value, whoEmail.value);
      return whyWho !== "" ? { why: whyWho, line: "" } : { why: "", line: createLine(nameInput.value, { name: whoName.value.trim(), email: whoEmail.value.trim() }) };
    } catch {
      return { why: "That cannot be used.", line: "" };
    }
  };

  const paint = (showWhy: boolean) => {
    const { why, line } = state();
    preview.textContent = line === "" ? "" : line;
    preview.hidden = line === "";
    const typed = (mode === "clone" ? urlInput.value : nameInput.value) !== "";
    note.textContent = showWhy || typed ? why : "";
    go.disabled = why !== "";
    go.textContent = mode === "clone" ? "Clone repo" : "Create repo";
    /* A computer that already has a git identity is not asked for one. */
    whoBox.hidden = identity !== null;
    whoNote.hidden = identity === null;
    whoNote.textContent = identity ? `The first commit is by ${identity.name} <${identity.email}>, from this computer's git settings.` : "";
  };

  const choose = (next: "clone" | "create") => {
    mode = next;
    for (const tab of tabs) {
      const on = tab.dataset.repoTab === next;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
    }
    for (const panel of panels) panel.hidden = panel.dataset.repoPanel !== next;
    paint(false);
  };

  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      choose(tab.dataset.repoTab === "create" ? "create" : "clone");
      (mode === "clone" ? urlInput : nameInput).focus();
    });
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      choose(mode === "clone" ? "create" : "clone");
      tabs.find((other) => other.dataset.repoTab === mode)?.focus();
    });
  }
  urlInput.addEventListener("input", () => paint(false));
  whoName.addEventListener("input", () => paint(false));
  whoEmail.addEventListener("input", () => paint(false));
  nameInput.addEventListener("input", () => {
    const cleaned = cleanRepoName(nameInput.value);
    if (cleaned !== nameInput.value) nameInput.value = cleaned;
    paint(false);
  });

  for (const opener of document.querySelectorAll<HTMLElement>("[data-open-repo]")) {
    opener.addEventListener("click", () => {
      urlInput.value = "";
      nameInput.value = "";
      whoName.value = "";
      whoEmail.value = "";
      choose("clone");
      void refresh().then(() => paint(false));
      win.showModal();
      urlInput.focus();
    });
  }
  form.querySelector("[data-repo-cancel]")?.addEventListener("click", () => win.close());

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const { why, line } = state();
    if (why !== "" || line === "") {
      paint(true);
      (mode === "clone" ? urlInput : nameInput).focus();
      return;
    }
    win.close();
    /* The workspace opens a terminal and types the line; the person sees git work. */
    document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", run: line } }));
    /* The list is read again as the clone or the new folder appears. */
    for (const wait of [4000, 12_000, 30_000, 75_000]) setTimeout(() => document.dispatchEvent(new CustomEvent("cubs:repos-refresh")), wait);
  });
}
