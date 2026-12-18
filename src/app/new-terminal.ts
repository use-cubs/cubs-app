/**
 * The windows that name and end terminals: New terminal (a shell, an agent or a dev server, with a name and a folder),
 * Rename, and End terminal.
 *
 * Nothing here runs a command itself. New terminal asks the workspace to open a terminal and type one line, which the dialog
 * shows first, so a person sees what will be typed. End asks the computer to stop one terminal session, after a confirmation.
 */
import { MAX_TERMINALS, SERVER_COMMANDS, cleanFolder, commandProblem, defaultTitle, renameProblem, slugOf, startLine, titleProblem, type Kind } from "./names-core";
import { relayHttp } from "./relay-route.ts";
import { copyText } from "./clipboard.ts";

interface Listed {
  name: string;
  title: string;
  kind: Kind;
}

interface Opening {
  kind?: Kind;
  folder?: string;
  agent?: string;
}

const LEADS: Record<Kind, string> = {
  shell: "A shell on this computer. It keeps running when you hide it or close the page.",
  agent: "Starts a coding agent in a terminal. Sign in once and every terminal can use it.",
  server: "Runs one command and keeps it running, such as the server for the site you are building.",
};

const GO: Record<Kind, string> = { shell: "Open terminal", agent: "Open agent", server: "Start server" };

export function wireNewTerminal(): void {
  const root = document.querySelector<HTMLElement>("[data-ws]");
  const dialog = document.querySelector<HTMLDialogElement>("[data-term-dialog]");
  const form = dialog?.querySelector<HTMLFormElement>("[data-term-form]") ?? null;
  if (!root || !dialog || !form) return;
  const computerId = root.dataset.computerId ?? "";
  /* A demo computer has no server, but its window and its sample terminals work, so the dialogs open there too. */
  const demo = root.dataset.demo === "true";
  const running = root.dataset.running === "true" && (root.dataset.provisioned === "true" || demo);

  const tabs = [...form.querySelectorAll<HTMLElement>("[data-term-kind]")];
  const lead = form.querySelector<HTMLElement>("[data-term-lead]");
  const nameInput = form.querySelector<HTMLInputElement>("[data-term-name]");
  const agentRow = form.querySelector<HTMLElement>("[data-term-agent-row]");
  const agentSelect = form.querySelector<HTMLSelectElement>("[data-term-agent]");
  const commandRow = form.querySelector<HTMLElement>("[data-term-command-row]");
  const commandInput = form.querySelector<HTMLInputElement>("[data-term-command]");
  const chips = form.querySelector<HTMLElement>("[data-term-chips]");
  const folderSelect = form.querySelector<HTMLSelectElement>("[data-term-folder]");
  const preview = form.querySelector<HTMLElement>("[data-term-cmd]");
  const note = form.querySelector<HTMLElement>("[data-term-status]");
  const go = form.querySelector<HTMLButtonElement>("[data-term-go]");
  if (!lead || !nameInput || !agentRow || !agentSelect || !commandRow || !commandInput || !chips || !folderSelect || !preview || !note || !go) return;

  let listed: Listed[] = [];
  let repos: string[] = [];
  let kind: Kind = "shell";

  document.addEventListener("cubs:terminals", (event) => {
    const detail = (event as CustomEvent<{ terminals?: Listed[] }>).detail;
    listed = Array.isArray(detail?.terminals) ? detail.terminals : [];
  });
  document.addEventListener("cubs:repos-list", (event) => {
    const names = (event as CustomEvent<{ names?: string[] }>).detail?.names;
    repos = Array.isArray(names) ? names : [];
  });

  const sessions = () => listed.map((item) => item.name);

  /** The agents this page can start, read from the Agents & Tools list, with what the computer said about each. */
  const agents = () =>
    [...document.querySelectorAll<HTMLElement>("[data-agent-row][data-agent-id]")]
      .filter((row) => (row.dataset.start ?? "") !== "")
      .map((row) => ({
        id: row.dataset.agentId ?? "",
        name: row.querySelector(".arow__name")?.textContent?.trim() ?? row.dataset.name ?? "",
        start: row.dataset.start ?? "",
        installed: row.dataset.state === "installed",
        missing: row.dataset.state === "missing" || row.dataset.state === "installing" || row.dataset.state === "stalled",
      }));

  const chosenAgent = () => agents().find((item) => item.id === agentSelect.value);

  /** The reason this cannot be opened yet, and the line it would type. */
  const state = (): { why: string; line: string; folder: string | undefined } => {
    const folder = folderSelect.value === "" ? undefined : cleanFolder(folderSelect.value);
    if (folderSelect.value !== "" && !folder) return { why: "That folder name cannot be typed safely.", line: "", folder };
    const nameWhy = titleProblem(nameInput.value, sessions());
    if (nameWhy !== "") return { why: nameWhy, line: "", folder };
    if (sessions().length >= MAX_TERMINALS) return { why: `${MAX_TERMINALS} terminals are open on this computer. End one from its menu first.`, line: "", folder };
    if (kind === "agent") {
      const agent = chosenAgent();
      if (!agent) return { why: "Pick an agent.", line: "", folder };
      if (agent.missing) return { why: `${agent.name} is not installed on this computer yet. Install it from Agents & Tools.`, line: "", folder };
      return { why: "", line: startLine(folder, agent.start) ?? "", folder };
    }
    if (kind === "server") {
      const why = commandProblem(commandInput.value);
      return { why, line: why === "" ? (startLine(folder, commandInput.value) ?? "") : "", folder };
    }
    return { why: "", line: startLine(folder, undefined) ?? "", folder };
  };

  const paint = (showWhy: boolean) => {
    const { why, line } = state();
    preview.textContent = line;
    preview.hidden = line === "";
    note.textContent = showWhy || nameInput.value !== "" || kind !== "shell" ? why : "";
    go.disabled = why !== "";
    go.textContent = GO[kind];
    /* What it will be called if the person types nothing. */
    nameInput.placeholder = defaultTitle(kind, kind === "agent" ? chosenAgent()?.name : undefined, sessions());
  };

  const fillFolders = (selected: string | undefined) => {
    folderSelect.replaceChildren();
    const home = document.createElement("option");
    home.value = "";
    home.textContent = "Home folder";
    folderSelect.append(home);
    for (const name of repos) {
      const option = document.createElement("option");
      option.value = `repos/${name}`;
      option.textContent = `repos/${name}`;
      folderSelect.append(option);
    }
    /* A folder from the file tree (a subfolder, or one outside ~/repos) is offered as well, so "here" is where it opens. */
    const wanted = cleanFolder(selected);
    if (wanted && ![...folderSelect.options].some((option) => option.value === wanted)) {
      const option = document.createElement("option");
      option.value = wanted;
      option.textContent = wanted;
      folderSelect.append(option);
    }
    folderSelect.value = wanted ?? "";
  };

  const fillAgents = (selected: string | undefined) => {
    agentSelect.replaceChildren();
    for (const agent of agents()) {
      const option = document.createElement("option");
      option.value = agent.id;
      option.textContent = agent.installed ? agent.name : agent.missing ? `${agent.name} (not installed)` : agent.name;
      agentSelect.append(option);
    }
    const first = agents().find((agent) => agent.installed)?.id ?? agents()[0]?.id ?? "";
    agentSelect.value = selected && agents().some((agent) => agent.id === selected) ? selected : first;
  };

  const choose = (next: Kind) => {
    kind = next;
    for (const tab of tabs) {
      const on = tab.dataset.termKind === next;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
    }
    lead.textContent = LEADS[next];
    agentRow.hidden = next !== "agent";
    commandRow.hidden = next !== "server";
    paint(false);
  };

  chips.replaceChildren(
    ...SERVER_COMMANDS.map((command) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip mono";
      chip.textContent = command;
      chip.addEventListener("click", () => {
        commandInput.value = command;
        paint(false);
        commandInput.focus();
      });
      return chip;
    }),
  );

  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      choose((tab.dataset.termKind as Kind) ?? "shell");
      (kind === "server" ? commandInput : nameInput).focus();
    });
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const order: Kind[] = ["shell", "agent", "server"];
      const at = order.indexOf(kind);
      choose(order[(at + (event.key === "ArrowRight" ? 1 : order.length - 1)) % order.length]!);
      tabs.find((other) => other.dataset.termKind === kind)?.focus();
    });
  }
  for (const input of [nameInput, commandInput, agentSelect, folderSelect]) {
    input.addEventListener("input", () => paint(false));
    input.addEventListener("change", () => paint(false));
  }

  /** Open the window. `with` presets what the caller already knows: a repo's folder, or an agent. */
  const open = (opening: Opening = {}) => {
    if (!running) {
      document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal" } }));
      return;
    }
    nameInput.value = "";
    commandInput.value = SERVER_COMMANDS[0] ?? "";
    fillFolders(opening.folder);
    fillAgents(opening.agent);
    choose(opening.kind ?? "shell");
    dialog.showModal();
    (kind === "server" ? commandInput : nameInput).focus();
  };

  for (const opener of document.querySelectorAll<HTMLElement>("[data-open-newterm]")) opener.addEventListener("click", () => open());
  document.addEventListener("cubs:new-terminal", (event) => open((event as CustomEvent<Opening>).detail ?? {}));
  form.querySelector("[data-term-cancel]")?.addEventListener("click", () => dialog.close());

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const { why, folder } = state();
    if (why !== "") {
      paint(true);
      return;
    }
    const agent = kind === "agent" ? chosenAgent() : undefined;
    const run = kind === "agent" ? agent?.start : kind === "server" ? commandInput.value.trim() : undefined;
    dialog.close();
    /* The workspace enters the folder first, then types the command. */
    document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", run, title: nameInput.value, kind, agent: agent?.id, agentName: agent?.name, folder } }));
  });

  /* ── Rename ───────────────────────────────────────────────────────────── */

  const renameDialog = document.querySelector<HTMLDialogElement>("[data-rename-dialog]");
  const renameForm = renameDialog?.querySelector<HTMLFormElement>("[data-rename-form]") ?? null;
  const renameInput = renameForm?.querySelector<HTMLInputElement>("[data-rename-name]") ?? null;
  const renameNote = renameForm?.querySelector<HTMLElement>("[data-rename-status]") ?? null;
  const renameGo = renameForm?.querySelector<HTMLButtonElement>("[data-rename-go]") ?? null;
  if (renameDialog && renameForm && renameInput && renameNote && renameGo) {
    let target = "";
    const titles = () => listed.map((item) => item.title);
    const ownTitle = () => listed.find((item) => item.name === target)?.title ?? "";
    const check = (show: boolean) => {
      const why = renameProblem(renameInput.value, titles(), ownTitle());
      renameNote.textContent = show || renameInput.value !== ownTitle() ? why : "";
      renameGo.disabled = why !== "";
      return why;
    };
    document.addEventListener("cubs:ask-rename", (event) => {
      target = (event as CustomEvent<{ name?: string }>).detail?.name ?? "";
      if (!listed.some((item) => item.name === target)) return;
      renameInput.value = ownTitle();
      check(false);
      renameDialog.showModal();
      renameInput.select();
    });
    renameInput.addEventListener("input", () => check(false));
    renameForm.querySelector("[data-rename-cancel]")?.addEventListener("click", () => renameDialog.close());
    renameForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (check(true) !== "") return;
      renameDialog.close();
      document.dispatchEvent(new CustomEvent("cubs:terminal-renamed", { detail: { name: target, title: renameInput.value.replace(/\s+/g, " ").trim() } }));
    });
  }

  /* ── End ──────────────────────────────────────────────────────────────── */

  const endDialog = document.querySelector<HTMLDialogElement>("[data-end-dialog]");
  const endForm = endDialog?.querySelector<HTMLFormElement>("[data-end-form]") ?? null;
  const endTitle = endForm?.querySelector<HTMLElement>("[data-end-title]") ?? null;
  const endNote = endForm?.querySelector<HTMLElement>("[data-end-status]") ?? null;
  const endGo = endForm?.querySelector<HTMLButtonElement>("[data-end-go]") ?? null;
  if (endDialog && endForm && endTitle && endNote && endGo) {
    let target = "";
    document.addEventListener("cubs:ask-end", (event) => {
      target = (event as CustomEvent<{ name?: string }>).detail?.name ?? "";
      const item = listed.find((entry) => entry.name === target);
      if (!item) return;
      endTitle.textContent = `End ${item.title}?`;
      endNote.textContent = "";
      endGo.disabled = false;
      endDialog.showModal();
      endGo.focus();
    });
    endForm.querySelector("[data-end-cancel]")?.addEventListener("click", () => endDialog.close());
    endForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (slugOf(target) !== target) return;
      endGo.disabled = true;
      if (demo) {
        endDialog.close();
        document.dispatchEvent(new CustomEvent("cubs:terminal-ended", { detail: { name: target } }));
        return;
      }
      endNote.textContent = "Ending it…";
      try {
        const response = await fetch(await relayHttp(computerId, `/terminal-close?name=${encodeURIComponent(target)}`), { method: "POST", credentials: "same-origin" });
        const body = (await response.json().catch(() => ({ ok: false }))) as { ok?: boolean; error?: string };
        /* Already gone (it was ended in the terminal, or on another device): that is what End asked for, so the list
           just lets it go. A computer too old to know the route answers 404 too, but without this error. */
        if ((response.ok && body.ok) || body.error === "not_found") {
          endDialog.close();
          document.dispatchEvent(new CustomEvent("cubs:terminal-ended", { detail: { name: target } }));
          return;
        }
        endNote.textContent =
          response.status === 501 || body.error === "unsupported"
            ? "This computer was made before ending terminals from here existed. Type exit in the terminal to end it."
            : response.status === 401
              ? "You are signed out. Sign in again."
              : "Could not end it. Try again in a moment.";
      } catch {
        endNote.textContent = "Could not reach the computer. Try again in a moment.";
      }
      endGo.disabled = false;
    });
  }

  /* ── A dev server's port: in a browser tab of its own, or at localhost on the customer's computer ── */

  const portDialog = document.querySelector<HTMLDialogElement>("[data-port-dialog]");
  const portTitle = portDialog?.querySelector<HTMLElement>("[data-port-title]") ?? null;
  const portLine = portDialog?.querySelector<HTMLElement>("[data-port-line]") ?? null;
  const portLink = portDialog?.querySelector<HTMLAnchorElement>("[data-port-link]") ?? null;
  const portNote = portDialog?.querySelector<HTMLElement>("[data-port-status]") ?? null;
  const portWeb = portDialog?.querySelector<HTMLElement>("[data-port-web]") ?? null;
  const portBrowser = portDialog?.querySelector<HTMLButtonElement>("[data-port-browser]") ?? null;
  const portAddress = portDialog?.querySelector<HTMLAnchorElement>("[data-port-address]") ?? null;
  const portSsh = portDialog?.querySelector<HTMLDetailsElement>("[data-port-ssh]") ?? null;
  if (portDialog && portTitle && portLine && portLink && portNote && portWeb && portBrowser && portAddress && portSsh) {
    const alias = portDialog.dataset.sshAlias ?? "";
    const computerId = portDialog.dataset.computerId ?? "";
    let port = 0;
    /* Whether this server opens ports in the browser: asked once, and again later only while the answer is no. */
    let webReady: boolean | null = null;
    const askReady = async (): Promise<boolean> => {
      if (webReady) return true;
      try {
        const response = await fetch("/term/preview-status", { credentials: "same-origin", cache: "no-store" });
        const body = (await response.json().catch(() => null)) as { ready?: unknown } | null;
        webReady = response.ok && body?.ready === true;
      } catch {
        webReady = false;
      }
      return webReady;
    };
    const showWeb = (ready: boolean) => {
      portWeb.hidden = !ready;
      /* Without the browser way, the SSH way is the only one, so it is shown open. */
      portSsh.open = !ready;
    };
    document.addEventListener("cubs:ask-port", (event) => {
      const asked = Number((event as CustomEvent<{ port?: number }>).detail?.port);
      if (!Number.isInteger(asked) || asked < 1 || asked > 65535) return;
      port = asked;
      portTitle.textContent = `Open port ${port}`;
      portLine.textContent = `ssh -N -L ${port}:localhost:${port} ${alias}`;
      portLink.href = `http://localhost:${port}/`;
      portLink.textContent = `http://localhost:${port}`;
      portNote.textContent = "";
      portAddress.hidden = true;
      showWeb(webReady === true);
      portDialog.showModal();
      void askReady().then(showWeb);
    });
    portBrowser.addEventListener("click", async () => {
      if (portBrowser.disabled || !computerId) return;
      /* The tab is opened now, inside the click, so a popup blocker lets it through; the address follows. */
      const tab = window.open("about:blank", "_blank");
      if (tab) tab.opener = null;
      portBrowser.disabled = true;
      portNote.textContent = "Opening…";
      try {
        const response = await fetch(`/term/${encodeURIComponent(computerId)}/preview?port=${port}`, {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        const body = (await response.json().catch(() => null)) as { ok?: boolean; url?: unknown; address?: unknown; message?: unknown } | null;
        if (!response.ok || !body?.ok || typeof body.url !== "string" || !/^https:\/\//.test(body.url)) {
          tab?.close();
          portNote.textContent = typeof body?.message === "string" ? body.message : "Could not open it. Try again in a moment.";
          return;
        }
        if (typeof body.address === "string") {
          /* The link in the dialog carries the one-time ticket only when the tab was blocked; otherwise this browser has the
             preview's cookie now, and the plain address opens it again. */
          portAddress.href = tab ? `${body.address}/` : body.url;
          portAddress.textContent = body.address.replace(/^https:\/\//, "");
          portAddress.hidden = false;
        }
        if (tab) {
          tab.location.replace(body.url);
          portNote.textContent = "Opened in a new tab. If the page is blank, the dev server may still be starting: reload it there.";
        } else {
          /* The browser blocked the tab: the address is a link, which opens on a click of its own. */
          portNote.textContent = "Your browser blocked the new tab. Click the address to open it.";
        }
      } catch {
        tab?.close();
        portNote.textContent = "The server did not answer. Check your connection and try again.";
      } finally {
        portBrowser.disabled = false;
      }
    });
    portDialog.querySelector("[data-port-copy]")?.addEventListener("click", async () => {
      try {
        await copyText(portLine.textContent ?? "");
        portNote.textContent = "Copied.";
      } catch {
        portNote.textContent = "Select the line and copy it.";
      }
    });
    /* The Machine page link leaves the dialog behind it. */
    portDialog.addEventListener("click", (event) => {
      if ((event.target as HTMLElement).closest("[data-panel]")) portDialog.close();
    });
  }
}
