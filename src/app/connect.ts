/**
 * The window that opens when Install is pressed on an agent: how will you use it (a subscription, a key, ...), then what
 * that choice needs, then the install in a terminal.
 *
 * What is in the window comes from src/data/agent-connect.ts, each choice read from the vendor's page. This file only
 * draws it and carries it out. Two things it does with care:
 *
 *   - The install command is the one the server drew onto the button (`data-command`); nothing a person types is ever run.
 *   - An API key is typed into a short-lived hidden terminal on the computer, which writes it to ~/.cubs/env (readable only
 *     by its owner, sourced by ~/.bashrc) and exits. It does not go to the Cubs server's storage, the address, local
 *     storage or a log: the relay records that a terminal opened and closed, never what was typed. The hidden terminal
 *     turns its shell history off first, and ends, so the line holding the key is not left in a terminal's scrollback.
 */
import { AGENTS } from "../data/agents";
import { AGENT_CONNECT, type ConnectKey, type ConnectMethod } from "../data/agent-connect";
import { relaySocket } from "./relay-route.ts";
import { KEY_SHAPE, afterFirstStart, composeRun, saveScript } from "./connect-core";

/** Save the variables on the computer through a terminal nobody sees. Resolves with whether it was written. */
export async function saveOnComputer(computerId: string, entries: Array<[string, string]>): Promise<{ ok: boolean; message: string }> {
  const name = `setup-${Math.random().toString(16).slice(2, 10)}`;
  const address = await relaySocket(computerId, name, 120, 30);
  return new Promise((resolve) => {
    let socket: WebSocket;
    try {
      socket = new WebSocket(address);
    } catch {
      resolve({ ok: false, message: "Could not reach the computer." });
      return;
    }
    socket.binaryType = "arraybuffer";
    const decoder = new TextDecoder();
    let tail = "";
    let done = false;
    const finish = (ok: boolean, message: string) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        /* already closed */
      }
      resolve({ ok, message });
    };
    const timer = setTimeout(() => finish(false, "The computer did not answer in time."), 25_000);
    socket.addEventListener("open", () => {
      let script: string;
      try {
        script = saveScript(entries);
      } catch {
        finish(false, "That is not something that can be saved.");
        return;
      }
      /* The shell may not have drawn its prompt yet; what is sent now waits in the terminal and runs when it is ready. */
      socket.send(new TextEncoder().encode(` ${script}\r`));
    });
    socket.addEventListener("message", (event) => {
      if (typeof event.data === "string") return;
      /* Only the last few characters are kept, enough to see the marker; the rest of the output is dropped as it arrives. */
      tail = (tail + decoder.decode(event.data as ArrayBuffer, { stream: true })).slice(-80);
      if (tail.includes("CUBS-42-SAVED")) finish(true, "");
    });
    socket.addEventListener("close", () => finish(false, "The computer closed the connection before the key was saved."));
    socket.addEventListener("error", () => finish(false, "Could not reach the computer. Check that it is running."));
  });
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export function wireConnect(): void {
  const dialog = document.querySelector<HTMLDialogElement>("[data-connect]");
  const tileHost = document.querySelector<HTMLElement>("[data-connect-tile]");
  const titleEl = document.querySelector<HTMLElement>("[data-connect-title]");
  const body = document.querySelector<HTMLElement>("[data-connect-body]");
  if (!dialog || !tileHost || !titleEl || !body) return;
  /* Narrowed once, so the closures below keep the types. */
  const win: HTMLDialogElement = dialog;
  const panel: HTMLElement = body;
  const titleNode: HTMLElement = titleEl;
  const tileNode: HTMLElement = tileHost;

  const computerId = () => document.querySelector<HTMLElement>("[data-ws]")?.dataset.computerId ?? "";

  /** Close the window and open the terminal that runs `command`. */
  const runInTerminal = (command: string, agentId = "") => {
    win.close();
    /* The Agents page watches for the program to appear, so the row can say it is installing and then that it is installed. */
    if (agentId) document.dispatchEvent(new CustomEvent("cubs:agent-install-started", { detail: { id: agentId } }));
    const agent = AGENTS.find((candidate) => candidate.id === agentId);
    document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", run: command, ...(agent ? { kind: "agent", agent: agent.id, agentName: agent.name } : {}) } }));
  };

  function open(agentId: string, command: string, tile: Node | null): void {
    const install = command && afterFirstStart(agentId, command);
    const agent = AGENTS.find((candidate) => candidate.id === agentId);
    const connect = AGENT_CONNECT[agentId];
    if (!agent || !install) return;
    const start = agent.install?.start ?? null;
    titleNode.textContent = `Install ${agent.name}`;
    tileNode.replaceChildren(...(tile ? [tile.cloneNode(true)] : []));

    const actions = (...nodes: HTMLElement[]) => {
      const row = el("div", "ask__actions");
      row.append(...nodes);
      return row;
    };
    const cancel = () => {
      const button = el("button", "ws-btn ws-btn--quiet", "Cancel");
      button.type = "button";
      button.addEventListener("click", () => win.close());
      return button;
    };
    const installOnly = (label: string) => {
      const button = el("button", "ws-btn ws-btn--primary", label);
      button.type = "button";
      button.setAttribute("data-connect-install-only", "");
      button.addEventListener("click", () => runInTerminal(install, agentId));
      return button;
    };

    /* Step 1: how will you use it. */
    const choose = () => {
      const wrap = el("div", "connect__step");
      if (!connect || connect.methods.length === 0) {
        wrap.append(el("p", "connect__lead", connect?.note ?? `${agent.name} installs in a terminal on this computer.`), actions(cancel(), installOnly("Install")));
        panel.replaceChildren(wrap);
        return;
      }
      wrap.append(el("p", "connect__lead", `How will you use ${agent.name}?`));
      const list = el("div", "connect__opts");
      for (const method of connect.methods) {
        const option = el("button", "connect__opt");
        option.type = "button";
        option.setAttribute("data-connect-method", method.id);
        option.append(el("span", "connect__opt-title", method.title), el("span", "connect__opt-detail", method.detail));
        option.addEventListener("click", () => detail(method));
        list.append(option);
      }
      wrap.append(list);
      const later = el("button", "ws-btn ws-btn--quiet", "Install without connecting");
      later.type = "button";
      later.setAttribute("data-connect-install-only", "");
      later.addEventListener("click", () => runInTerminal(install, agentId));
      wrap.append(actions(cancel(), later));
      panel.replaceChildren(wrap);
    };

    const back = () => {
      const button = el("button", "connect__back");
      button.type = "button";
      button.append(el("span", "", "‹"), document.createTextNode(" Back"));
      button.addEventListener("click", choose);
      return button;
    };
    const sourceLink = () => {
      const link = el("a", "connect__link", "Official instructions");
      link.href = connect!.source;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      return link;
    };

    /* Step 2: what this choice needs. */
    const detail = (method: ConnectMethod) => {
      const wrap = el("div", "connect__step");
      wrap.append(back(), el("h3", "connect__method", method.title), el("p", "connect__lead", method.detail));
      if (method.kind === "account") {
        const steps = el("ol", "connect__steps");
        for (const text of method.steps ?? []) steps.append(el("li", "", text));
        wrap.append(steps);
        const go = el("button", "ws-btn ws-btn--primary", "Install and connect");
        go.type = "button";
        go.setAttribute("data-connect-go", "");
        go.addEventListener("click", () => runInTerminal(composeRun(install, method.run ?? start), agentId));
        wrap.append(el("p", "connect__fine", "A terminal opens on this computer and runs the install, then the step above."), actions(sourceLink(), cancel(), go));
        panel.replaceChildren(wrap);
        return;
      }

      /* A key. */
      const keys = method.keys ?? [];
      let chosen: ConnectKey = keys[0]!;
      const form = el("form", "connect__form");
      form.noValidate = true;
      if (keys.length > 1) {
        const field = el("label", "field");
        field.append(el("span", "field__label", "Provider"));
        const select = el("select", "field__input");
        select.setAttribute("data-connect-provider", "");
        keys.forEach((key, index) => select.append(new Option(key.label.replace(/ API key.*$/, ""), String(index))));
        select.addEventListener("change", () => {
          chosen = keys[Number(select.value)] ?? chosen;
          refresh();
        });
        field.append(select);
        form.append(field);
      }
      const field = el("label", "field");
      const label = el("span", "field__label", chosen.label);
      const input = el("input", "field__input");
      input.type = "password";
      input.name = "agent-key";
      input.autocomplete = "off";
      input.spellcheck = false;
      input.setAttribute("data-connect-key", "");
      input.setAttribute("autocapitalize", "off");
      field.append(label, input);
      const saved = el("p", "connect__fine");
      const get = el("a", "connect__link");
      get.target = "_blank";
      get.rel = "noopener noreferrer";
      const error = el("p", "connect__error");
      error.setAttribute("role", "alert");
      const go = el("button", "ws-btn ws-btn--primary", "Save key and install");
      go.type = "submit";
      go.setAttribute("data-connect-go", "");
      go.disabled = true;
      const refresh = () => {
        label.textContent = chosen.label;
        const names = [chosen.env, ...Object.keys(chosen.set ?? {})];
        saved.textContent = `Saved on this computer as ${names.join(" and ")} in ~/.cubs/env, readable only by you. Cubs does not keep a copy.`;
        get.hidden = !chosen.getKeyUrl;
        if (chosen.getKeyUrl) {
          get.href = chosen.getKeyUrl;
          get.textContent = "Where to get a key";
        }
      };
      refresh();
      input.addEventListener("input", () => {
        error.textContent = "";
        go.disabled = !KEY_SHAPE.test(input.value);
      });
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const value = input.value;
        if (!KEY_SHAPE.test(value)) {
          error.textContent = "That does not look like a key. Paste it again, with no spaces.";
          return;
        }
        go.disabled = true;
        go.textContent = "Saving…";
        const entries: Array<[string, string]> = [[chosen.env, value], ...Object.entries(chosen.set ?? {})];
        const result = await saveOnComputer(computerId(), entries);
        /* The field is emptied whatever happened: the key is not kept in the page. */
        input.value = "";
        if (!result.ok) {
          go.textContent = "Save key and install";
          error.textContent = result.message;
          return;
        }
        runInTerminal(composeRun(install, start), agentId);
      });
      form.append(field, saved, get);
      if (method.note) form.append(el("p", "connect__fine", method.note));
      form.append(error, actions(sourceLink(), cancel(), go));
      wrap.append(form);
      panel.replaceChildren(wrap);
      input.focus();
    };

    choose();
    if (!win.open) win.showModal();
  }

  /* Install on a row opens the window. The click handler in agents.ts passes the row's own button. */
  document.addEventListener("cubs:connect", (event) => {
    const detail = (event as CustomEvent<{ id: string; command: string; tile: Node | null }>).detail;
    open(detail.id, detail.command, detail.tile);
  });
  win.addEventListener("close", () => panel.replaceChildren());
}
