/**
 * The workspace of an open computer: screens (tabs in the top bar) holding panes (cards), with terminals and the file browser as panes.
 *
 * What the page does and does not decide. It draws the panes and carries bytes; whether this person may reach this
 * computer is the relay's decision (session, ownership, running), never the page's. So a tampered `data-computer-id`
 * gets a refusal from the server, not a terminal.
 *
 * Terminals. Each is a tmux session named here (`main`, `t2`, ...) and shown as a pane. Hiding a pane, switching screens
 * or closing the tab leaves the session running; opening the same name again attaches to it with its history. A session
 * ends only when its shell does (`exit`), and then it leaves the list.
 *
 * Screens. A screen is which panes are shown, kept per computer in this browser. `main` is the first, always there and
 * never closable; the others are added with + and take a one-word name. Switching or closing a screen never stops a
 * terminal: a screen is a view, not a state.
 *
 * Wire format, which is the machine daemon's own: keystrokes are binary frames, output is binary frames, and the only
 * text frames are small JSON control messages (a resize). Typed text is never sent as text, so it can never be
 * mistaken for a control message.
 *
 * xterm is loaded when the first terminal is opened, not with the page: it is a few hundred kilobytes that most visits
 * never need.
 */
import { ansiFor } from "./palettes";
import { goTo } from "./shell";
import { layoutFor, orderPanes } from "./panes-core";
import { buildPinPane, MAX_PINS, type PinData } from "./files.ts";
import { MAX_TERMINALS, cleanFolder, lookOf, nameFor, parseMeta, parseRunning, startLine, titleOf, type Kind, type Meta, type Running } from "./names-core";
import { drawIcon, isAgentBin, lookMark } from "./icons";
import { forgetRoute, relayHttp, relaySocket } from "./relay-route.ts";
import { LocalEcho } from "./local-echo.ts";
import { copyText } from "./clipboard.ts";
import { currentZoom } from "./dialogs";

export { layoutFor, orderPanes, MAX_TERMINALS };

/*
 * The stylesheet is not imported here. Both `import "@xterm/xterm/css/xterm.css"` and a dynamic import of it were
 * dropped by the build (the package declares no side effects). The page imports the CSS in its own style block instead,
 * where the build cannot drop it.
 */

export const MAX_SCREENS = 24;


/** The same names the relay and the daemon accept. */
const NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/;

type Xterm = import("@xterm/xterm").Terminal;
type Fit = import("@xterm/addon-fit").FitAddon;

/**
 * Copy and paste as in other terminals on Windows and Linux. Left to itself the terminal sends Ctrl+V to the computer
 * as a control key (the browser never pastes) and sends Ctrl+C as an interrupt even with text selected (nothing is
 * copied, so the next paste is whatever was on the clipboard before). Returns false for the keys it takes.
 */
export function clipboardKey(term: Pick<Xterm, "hasSelection" | "getSelection" | "clearSelection">, event: KeyboardEvent): boolean {
  if (event.type !== "keydown" || !(event.ctrlKey || event.metaKey) || event.altKey) return true;
  const key = event.key.toLowerCase();
  /* Not handled here and not cancelled: the browser pastes into the terminal, which sends the text as a paste. */
  if (key === "v") return false;
  /* Ctrl+C with nothing selected stays an interrupt. Ctrl+Shift+C always copies; the browser would open its inspector. */
  if (key === "c" && (event.shiftKey || term.hasSelection())) {
    event.preventDefault();
    if (term.hasSelection()) {
      void copyText(term.getSelection()).catch(() => undefined);
      term.clearSelection();
    }
    return false;
  }
  return true;
}

export interface Screen {
  id: string;
  /** What the tab says: `Screen 2`, `Screen 3`, ... The first screen is always `main` and needs none. */
  name?: string;
  /** Pane keys: `term:<name>`, `files`, or `file` (the one pane that shows the file picked in the tree), or `pin:<n>` (a file kept in a pane of its own). The last two are never remembered. */
  panes: string[];
}

export interface State {
  screens: Screen[];
  active: number;
  /** Every terminal that exists on the computer, whether or not a screen shows it. */
  terminals: string[];
  /** What each one is called, what kind it is and where it was started. A terminal made before names existed has none and shows its session name. */
  meta: Record<string, Meta>;
}

const SCREEN_NAME = /^Screen \d{1,3}$/;

/** The name for the next screen: `Screen 2`, `Screen 3`, ... the lowest number no screen is using. `main` is the first. */
export function nextScreenName(used: string[]): string {
  for (let n = 2; ; n += 1) if (!used.includes(`Screen ${n}`)) return `Screen ${n}`;
}

export function freshState(): State {
  return { screens: [{ id: "s1", panes: [] }], active: 0, terminals: [], meta: {} };
}

const validKey = (key: unknown): key is string =>
  typeof key === "string" && (key === "files" || (key.startsWith("term:") && NAME.test(key.slice(5))));

/** The terminal measures each letter once, so both weights must be there first: measured in a stand-in font, bold text
    is drawn too wide and the end of the row is cut off. A font that never comes holds a terminal back 2 seconds at most. */
function fontsReady(): Promise<unknown> {
  const wanted = Promise.all(["400", "700"].map((weight) => document.fonts.load(`${weight} 13px "Geist Mono"`))).catch(() => null);
  return Promise.race([wanted, new Promise((resolve) => setTimeout(resolve, 2_000))]);
}

/** What was remembered for this computer. Anything that is not the right shape is dropped, never trusted. */
export function parseState(raw: string | null): State {
  if (!raw) return freshState();
  try {
    const parsed = JSON.parse(raw) as Partial<State> | null;
    if (!parsed || typeof parsed !== "object") return freshState();
    const terminals = Array.isArray(parsed.terminals)
      ? [...new Set(parsed.terminals.filter((value): value is string => typeof value === "string" && NAME.test(value)))].slice(0, MAX_TERMINALS)
      : [];
    const screens: Screen[] = (Array.isArray(parsed.screens) ? parsed.screens : [])
      .slice(0, MAX_SCREENS)
      .map((screen, index) => ({
        id: typeof screen?.id === "string" && /^[a-z0-9-]{1,16}$/.test(screen.id) ? screen.id : `s${index + 1}`,
        ...(index > 0 && typeof screen?.name === "string" && SCREEN_NAME.test(screen.name) ? { name: screen.name } : {}),
        panes: (Array.isArray(screen?.panes) ? screen.panes : []).filter(validKey).filter((key) => key === "files" || terminals.includes(key.slice(5))),
      }));
    /* A screen with no usable name, such as one saved under an older naming, takes the next free number. */
    for (const item of screens.slice(1)) if (!item.name) item.name = nextScreenName(screens.map((other) => other.name ?? "main"));
    const meta = parseMeta(parsed.meta, terminals);
    if (screens.length === 0) return { ...freshState(), terminals, meta };
    const active = Number.isInteger(parsed.active) ? Math.min(Math.max(parsed.active as number, 0), screens.length - 1) : 0;
    return { screens, active, terminals, meta };
  } catch {
    return freshState();
  }
}

interface TermPane {
  name: string;
  el: HTMLElement;
  stage: HTMLElement | null;
  statusEl: HTMLElement | null;
  reconnect: HTMLButtonElement | null;
  term: Xterm | null;
  fit: Fit | null;
  socket: WebSocket | null;
  /** Set once the machine has said the terminal is over, so a close is not mistaken for a dropped connection. */
  ended: boolean;
  /** A line to type and run as soon as the terminal is connected, such as an agent's installer. */
  pending: string | null;
  /** Draws what is typed before the computer echoes it. */
  echo: LocalEcho | null;
  /** Covers the terminal while it connects, and lifts with the first bytes the computer sends. */
  veil: HTMLElement | null;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export function wireWorkspace(): void {
  const root = document.querySelector<HTMLElement>("[data-ws]");
  if (!root) return;
  const computerId = root.dataset.computerId ?? "";
  const running = root.dataset.running === "true";
  const provisioned = root.dataset.provisioned === "true";
  const grid = root.querySelector<HTMLElement>("[data-ws-grid]");
  const empty = root.querySelector<HTMLElement>("[data-ws-empty]");
  const statusEl = root.querySelector<HTMLElement>("[data-ws-status]");
  /* A computer with no server behind it shows a sample workspace, marked as a demo: what each kind of terminal looks like when live. */
  const demo = root.dataset.demo === "true";
  const demoTemplates = [...root.querySelectorAll<HTMLTemplateElement>("template[data-demo-terminal]")];
  const demoFor = (kind: Kind) => demoTemplates.find((item) => item.dataset.demoKind === kind) ?? demoTemplates[0] ?? null;
  const tabsHost = document.querySelector<HTMLElement>("[data-screen-tabs]");
  const mainTab = document.querySelector<HTMLElement>("[data-screen-index='0']");
  const addScreenButton = document.querySelector<HTMLButtonElement>("[data-screen-add]");
  if (!computerId || !grid || !empty || !statusEl || !tabsHost || !mainTab || !addScreenButton) return;
  const gridEl: HTMLElement = grid;
  const emptyEl: HTMLElement = empty;
  const sayEl: HTMLElement = statusEl;
  const tabsEl: HTMLElement = tabsHost;
  const mainEl: HTMLElement = mainTab;
  const addEl: HTMLButtonElement = addScreenButton;

  const storageKey = `cubs.ws.${computerId}`;
  let state = freshState();
  try {
    state = parseState(localStorage.getItem(storageKey));
  } catch {
    /* A blocked store: the workspace works, it is just not remembered. */
  }

  const persist = () => {
    if (demo) return;
    try {
      /* The file panes show what was picked in this visit; after a reload they would have nothing to show. */
      const kept = { ...state, screens: state.screens.map((item) => ({ ...item, panes: item.panes.filter((key) => key !== "file" && !key.startsWith("pin:")) })) };
      localStorage.setItem(storageKey, JSON.stringify(kept));
    } catch {
      /* Private mode or a full store. */
    }
  };
  const say = (text: string) => {
    sayEl.textContent = text;
  };
  /** What a terminal is: its name, kind and folder. One made before names existed is a shell called by its session name. */
  const metaFor = (name: string): Meta => state.meta[name] ?? { title: titleOf(state.meta, name), kind: "shell" };
  const KIND_WORD: Record<Kind, string> = { shell: "terminal", agent: "agent", server: "dev server" };

  if (demo) {
    state = freshState();
    state.terminals = ["dev-server", "claude-code", "shell"];
    state.meta = {
      "dev-server": { title: "dev server", kind: "server", folder: "repos/atlas-web" },
      "claude-code": { title: "Claude Code", kind: "agent", agent: "claude-code", folder: "repos/atlas-web" },
      shell: { title: "shell", kind: "shell", folder: "repos/atlas-api" },
    };
    state.screens[0]!.panes = ["term:claude-code", "term:dev-server"];
  }

  /** What the computer says runs in each terminal right now: the program in front and the ports it listens on. */
  const runningIn = new Map<string, Running>(
    demo
      ? [
          ["dev-server", { program: "vite", ports: [5173], cwd: "repos/atlas-web", branch: "main" }],
          ["claude-code", { program: "claude", ports: [], cwd: "repos/atlas-web", branch: "pricing-page" }],
          ["shell", { program: "bash", ports: [], cwd: "repos/atlas-api", branch: "main" }],
        ]
      : [],
  );

  const panes = new Map<string, TermPane>();
  let loaded: { Terminal: typeof import("@xterm/xterm").Terminal; FitAddon: typeof import("@xterm/addon-fit").FitAddon } | null = null;
  const screen = () => state.screens[state.active] ?? state.screens[0]!;

  const themeFor = () => {
    const css = getComputedStyle(root);
    const read = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    /* Terminal colours of their own, dark in both themes: programs choose their colours for a dark background. */
    return {
      background: read("--a-term-bg", "#0e0e0e"),
      foreground: read("--a-term-fg", "#ececec"),
      cursor: read("--a-term-cursor", "") || read("--a-term-fg", "#ececec"),
      selectionBackground: "rgba(255,255,255,0.22)",
      ...ansiFor(document.documentElement.dataset.palette ?? ""),
    };
  };

  /* ── a pane's own menu: Full screen, Hide ──────────────────────────── */

  const decorate = (pane: HTMLElement) => {
    const host = pane.querySelector<HTMLElement>("[data-pane-tools]");
    if (!host || host.childElementCount > 0) return;
    host.className = "pane__tools";
    const more = el("button", "pane__more", "⋯");
    more.type = "button";
    more.setAttribute("data-pane-more", "");
    more.setAttribute("aria-haspopup", "menu");
    more.setAttribute("aria-expanded", "false");
    more.setAttribute("aria-label", "Panel options");
    const menu = el("div", "pane__menu");
    menu.setAttribute("role", "menu");
    menu.hidden = true;
    const item = (label: string, attribute: string) => {
      const button = el("button", "pane__item", label);
      button.type = "button";
      button.setAttribute("role", "menuitem");
      button.setAttribute(attribute, "");
      return button;
    };
    /* Two entries, as in the product this follows: Full screen, and Hide, which takes the pane off the screen and never stops
       what runs in it. A terminal comes back from the sidebar. */
    const items = [item("Full screen", "data-pane-full"), item("Hide", "data-pane-hide")];
    /* A terminal also has a name a person can change, and an end: Hide leaves it running, End stops it. */
    if (pane.dataset.pane?.startsWith("term:")) items.push(...(provisioned ? [item("Go live…", "data-pane-live")] : []), item("Rename…", "data-pane-rename"), item("End terminal…", "data-pane-end"));
    menu.append(...items);
    host.append(more, menu);
  };
  for (const key of ["files", "file"]) decorate(gridEl.querySelector<HTMLElement>(`[data-pane='${key}']`) ?? gridEl);

  /* Leave full screen: the pane goes back to its place and the others are drawn again. */
  const exitFull = () => {
    for (const full of gridEl.querySelectorAll<HTMLElement>(":scope > .pane--full")) full.classList.remove("pane--full");
    gridEl.classList.remove("has-full");
  };

  const closeMenus = () => {
    for (const menu of root.querySelectorAll<HTMLElement>(".pane__menu")) menu.hidden = true;
    for (const more of root.querySelectorAll<HTMLElement>("[data-pane-more]")) more.setAttribute("aria-expanded", "false");
  };

  /* ── terminals ─────────────────────────────────────────────────────── */

  /* 13px at the default text size; Settings and Ctrl +/- scale it. */
  const fontSizeNow = () => Math.round(13 * currentZoom());
  document.addEventListener("cubs:zoom", () => {
    for (const pane of panes.values()) {
      if (!pane.term) continue;
      pane.term.options.fontSize = fontSizeNow();
      fitPane(pane);
    }
  });

  /* Another set of colours under Settings: what is open changes with it. */
  document.addEventListener("cubs:colors", () => {
    for (const pane of panes.values()) if (pane.term) pane.term.options.theme = themeFor();
  });

  const fitPane = (pane: TermPane) => {
    if (pane.el.hidden) return;
    try {
      pane.fit?.fit();
    } catch {
      /* not laid out yet */
    }
  };

  function connect(pane: TermPane) {
    if (!pane.term || !pane.fit) return;
    const term = pane.term;
    pane.ended = false;
    const dims = pane.fit.proposeDimensions();
    const cols = dims?.cols || term.cols;
    const rows = dims?.rows || term.rows;
    if (pane.statusEl) pane.statusEl.textContent = `Connecting to ${pane.name}…`;
    if (pane.veil) {
      const words = pane.veil.querySelector(".term-veil__text");
      if (words) words.textContent = `Connecting to ${metaFor(pane.name).title}`;
      pane.veil.classList.add("is-on");
    }
    void relaySocket(computerId, pane.name, cols, rows).then((address) => {
      /* The pane may have been closed while the address was being asked for. */
      if (panes.get(pane.name) === pane && !pane.socket) attach(pane, term, address, cols, rows);
    });
  }

  function attach(pane: TermPane, term: NonNullable<TermPane["term"]>, address: string, cols: number, rows: number) {
    let opened = false;
    let begun = false;
    const socket = new WebSocket(address);
    socket.binaryType = "arraybuffer";
    pane.socket = socket;
    const note = (text: string) => {
      if (pane.statusEl) pane.statusEl.textContent = text;
    };

    socket.addEventListener("open", () => {
      opened = true;
      note("");
      /* The shell may not have drawn its prompt yet; input sent now waits in the terminal and runs when it is ready. */
      if (pane.pending) {
        /* Enter, as a keyboard sends it, is a carriage return. */
        socket.send(new TextEncoder().encode(pane.pending + "\r"));
        pane.pending = null;
      }
    });
    socket.addEventListener("message", (event) => {
      if (typeof event.data === "string") return;
      const bytes = new Uint8Array(event.data as ArrayBuffer);
      pane.veil?.classList.remove("is-on");
      /* First comes the terminal as it stands, drawn for the size that was asked for. The pane may have another one by now (the
         line that says Connecting takes two rows of it), and there the top rows, a new terminal's prompt among them, would
         scroll out of sight. So it is drawn in its own size and fitted after that. */
      const first = !begun;
      begun = true;
      if (first) term.resize(cols, rows);
      if (pane.echo) pane.echo.output(bytes);
      else term.write(bytes);
      if (first) term.write("", () => fitPane(pane));
    });
    socket.addEventListener("close", (event) => {
      if (pane.socket !== socket) return;
      pane.socket = null;
      pane.echo?.reset();
      pane.veil?.classList.remove("is-on");
      if (event.code === 4401) {
        term.write("\r\n\x1b[2m[your session has expired; reload the page to sign in again]\x1b[0m\r\n");
        note("Your session has expired. Reload the page to sign in again.");
      } else if (!opened) {
        /* Asked again on Reconnect: the computer may have been paused and resumed since. */
        forgetRoute(computerId);
        /* A browser does not say why a handshake failed; the likely reasons are the ones the relay would have given. */
        term.write("\r\n\x1b[2m[could not connect; the computer may be paused or still starting]\x1b[0m\r\n");
        note("Could not connect. Check that the computer is running, then press Reconnect.");
      } else if (event.code === 1000) {
        /* The shell ended: the session is over, so it leaves the list. */
        pane.ended = true;
        forget(pane.name);
        return;
      } else {
        term.write("\r\n\x1b[2m[disconnected]\x1b[0m\r\n");
        note("Disconnected. The terminal is still running on the computer; press Reconnect to attach again.");
      }
      if (pane.reconnect) pane.reconnect.hidden = false;
    });
  }

  /**
   * A terminal pane's header: the same tile as its sidebar row, and where it is, `~/repos/web` with the branch beside it, as
   * the computer last said (or the folder it was started in). Drawn again only when that changes.
   */
  function paintHead(name: string, article: HTMLElement): void {
    const meta = metaFor(name);
    const running = runningIn.get(name);
    const look = lookOf(meta.kind, running, isAgentBin);
    const folder = running?.cwd ?? meta.folder ?? "";
    const key = [look.icon, look.bin ?? "", meta.agent ?? "", folder, running?.branch ?? ""].join("|");
    if (article.dataset.look === key) return;
    article.dataset.look = key;
    article.querySelector(".pane__ico")?.replaceChildren(lookMark(look, meta.agent));
    const where = article.querySelector<HTMLElement>("[data-pane-where]");
    if (!where) return;
    where.replaceChildren(el("span", "pane__path", folder ? `~/${folder}` : "~"));
    if (running?.branch) where.append(el("span", "pane__branch", running.branch));
  }

  /** The folder a terminal is listed under: where it is now when the computer says, else where it was started. */
  const whereNow = (name: string): { folder?: string } => {
    const cwd = runningIn.get(name)?.cwd;
    return cwd === undefined ? {} : { folder: cwd === "" ? undefined : cwd };
  };

  /* Terminals people are watching (src/app/wb-live.ts), and how many. The mark opens the page where it can be stopped. */
  let liveNow: Record<string, number> = {};
  function liveMark(name: string): HTMLButtonElement {
    const mark = el("button", "pane__live");
    mark.type = "button";
    mark.dataset.panel = "live";
    mark.dataset.paneLiveMark = name;
    paintLive(mark);
    return mark;
  }
  function paintLive(mark: HTMLElement): void {
    const count = liveNow[mark.dataset.paneLiveMark ?? ""];
    mark.hidden = count === undefined;
    mark.textContent = count === undefined ? "" : `Live · ${count} watching`;
  }
  document.addEventListener("cubs:live", (event) => {
    liveNow = (event as CustomEvent<Record<string, number>>).detail;
    for (const mark of gridEl.querySelectorAll<HTMLElement>("[data-pane-live-mark]")) paintLive(mark);
  });

  async function buildTerminal(name: string): Promise<TermPane> {
    const already = panes.get(name);
    if (already) return already;
    const article = el("article", "pane");
    article.dataset.pane = `term:${name}`;
    article.hidden = true;
    const meta = metaFor(name);
    article.setAttribute("aria-label", `${meta.title}, ${KIND_WORD[meta.kind]}`);
    const head = el("header", "pane__head");
    const icon = el("span", "pane__ico");
    icon.setAttribute("aria-hidden", "true");
    const title = el("h3", "pane__title", meta.title);
    title.setAttribute("data-pane-title", "");
    const where = el("span", "pane__meta mono");
    where.dataset.paneWhere = "";
    head.append(icon, title, where);
    if (!provisioned && demoFor(meta.kind)) head.append(el("span", "tag mono", "demo"));
    head.append(el("span", "pane__spacer"), liveMark(name));
    const tools = el("span");
    tools.setAttribute("data-pane-tools", "");
    head.append(tools);
    const body = el("div", "pane__body pane__body--term");
    article.append(head, body);
    paintHead(name, article);
    gridEl.append(article);
    decorate(article);

    const pane: TermPane = { name, el: article, stage: null, statusEl: null, reconnect: null, term: null, fit: null, socket: null, ended: false, pending: null, echo: null, veil: null };
    panes.set(name, pane);

    if (!provisioned) {
      /* Nothing runs behind a demo computer, so what is drawn says so and nothing more. */
      const sample = demoFor(meta.kind);
      if (sample) body.append(sample.content.cloneNode(true));
      else body.append(el("p", "box__text", "This computer has no server behind it. Delete it and create a new one to get a terminal."));
      return pane;
    }

    if (!loaded) {
      const [xterm, fit] = await Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit"), fontsReady()]);
      loaded = { Terminal: xterm.Terminal, FitAddon: fit.FitAddon };
    }
    const stage = el("div", "term-stage");
    stage.setAttribute("role", "region");
    const foot = el("footer", "pane__foot");
    const status = el("p", "term-status");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    const reconnect = el("button", "ws-btn", "Reconnect");
    reconnect.type = "button";
    reconnect.hidden = true;
    foot.append(status, reconnect);
    /* The footer's status line already tells a screen reader; this is only what the eye sees. */
    const veil = el("div", "term-veil");
    veil.setAttribute("aria-hidden", "true");
    veil.append(el("span", "term-veil__ring"), el("span", "term-veil__text mono", `Connecting to ${meta.title}`));
    body.append(stage, veil);
    article.append(foot);
    pane.veil = veil;
    pane.stage = stage;
    pane.statusEl = status;
    pane.reconnect = reconnect;

    const term = new loaded.Terminal({
      fontFamily: getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim() || "monospace",
      fontSize: fontSizeNow(),
      cursorBlink: true,
      scrollback: 5000,
      theme: themeFor(),
    });
    const fit = new loaded.FitAddon();
    term.loadAddon(fit);
    pane.term = term;
    pane.fit = fit;
    const echo = new LocalEcho(term);
    pane.echo = echo;
    term.attachCustomKeyEventHandler((event) => clipboardKey(term, event));
    /* After writing a row's last column the cursor waits to wrap. tmux, whose copy of the terminal is what a browser
       attaching again is drawn from, takes a delete, insert or erase of characters there as doing nothing; xterm.js first
       pulls the cursor back a column and acts on the last letter, one letter off from tmux. Do as tmux does. */
    for (const final of ["P", "@", "X"]) term.parser.registerCsiHandler({ final }, () => term.buffer.active.cursorX >= term.cols);
    /* tmux answers a program that asks what the terminal is or where its cursor is; the question reaches this terminal too,
       and a second answer from here would reach the program as typed text. */
    for (const id of [{ final: "c" }, { prefix: ">", final: "c" }, { final: "n" }, { prefix: ">", final: "q" }]) term.parser.registerCsiHandler(id, () => true);

    const encoder = new TextEncoder();
    term.onData((data) => {
      if (pane.socket?.readyState !== WebSocket.OPEN) return;
      pane.socket.send(encoder.encode(data));
      echo.input(data);
    });
    /* Mouse reports and similar come as a binary string; each character is one byte. */
    term.onBinary((data) => {
      if (pane.socket?.readyState !== WebSocket.OPEN) return;
      pane.socket.send(Uint8Array.from(data, (char) => char.charCodeAt(0)));
      /* Never a typed letter: holds local echo until the computer answers. */
      echo.input("\x1b");
    });
    term.onResize(({ cols, rows }) => {
      echo.reset(true);
      if (pane.socket?.readyState === WebSocket.OPEN) pane.socket.send(JSON.stringify({ type: "resize", cols, rows }));
    });
    /* One terminal open in two places has one size on the computer: that of the place typed in last. */
    stage.addEventListener("focusin", () => {
      if (pane.socket?.readyState === WebSocket.OPEN) pane.socket.send(JSON.stringify({ type: "resize", cols: term.cols, rows: term.rows }));
    });
    reconnect.addEventListener("click", () => {
      if (pane.socket) return;
      reconnect.hidden = true;
      /* The computer sends the terminal's history again on attach; starting clean keeps it from showing twice. */
      term.reset();
      connect(pane);
    });

    /* The pane must be on screen to be measured, so the terminal opens and connects once it is shown. */
    new ResizeObserver(() => fitPane(pane)).observe(stage);
    return pane;
  }

  /** Remove a terminal that has ended: from the list, from every screen, and from the page. */
  function forget(name: string) {
    const pane = panes.get(name);
    pane?.term?.dispose();
    pane?.el.remove();
    panes.delete(name);
    state.terminals = state.terminals.filter((item) => item !== name);
    delete state.meta[name];
    for (const item of state.screens) item.panes = item.panes.filter((key) => key !== `term:${name}`);
    render();
  }

  /* ── drawing ───────────────────────────────────────────────────────── */

  /* Terminals draw with the page's own elements. WebGL, one context per terminal, was tried in December and taken out:
     with three terminals the page felt slow on a real laptop and a row stayed blank after a resize, neither of which the
     element renderer shows (test:terminal-ui measures it with six). */
  const drawn = new Set<string>();
  const openOnce = (pane: TermPane) => {
    if (drawn.has(pane.name) || !pane.term || !pane.stage) return;
    drawn.add(pane.name);
    pane.term.open(pane.stage);
    requestAnimationFrame(() => {
      fitPane(pane);
      connect(pane);
    });
  };

  /* A terminal on a screen that was never shown is made when the screen is. One that cannot be made is not tried again. */
  const failed = new Set<string>();

  /* What the panes were last placed for: their order and the grid's size. The grid is placed again when either changes. */
  let layoutKey = "";

  /* Nothing is drawn until what was remembered has been checked against the computer, so a terminal it no longer has is never
     opened (opening a name makes a new one) and no pane is built twice. */
  let started = false;
  /** Settles when the computer's own list is in. A press that comes before it waits: the list would drop a terminal it does not know. */
  let listed: Promise<void> = Promise.resolve();

  function render() {
    if (!started) return;
    for (const [name, pane] of panes) paintHead(name, pane.el);
    const keys = running ? screen().panes : [];
    /* A kept file that no screen shows any more (it was closed, or its screen was) has nothing left to come back to. */
    for (const child of gridEl.querySelectorAll<HTMLElement>(':scope > .pane[data-pane^="pin:"]')) {
      if (!state.screens.some((item) => item.panes.includes(child.dataset.pane ?? ""))) child.remove();
    }
    const missing = keys.filter((key) => key.startsWith("term:") && !panes.has(key.slice(5)) && !failed.has(key.slice(5)));
    if (missing.length > 0) {
      void Promise.all(
        missing.map((key) =>
          buildTerminal(key.slice(5)).catch(() => {
            failed.add(key.slice(5));
            say("The terminal could not be loaded. Check your connection and try again.");
          }),
        ),
      ).then(render);
    }
    for (const child of gridEl.querySelectorAll<HTMLElement>(":scope > .pane")) {
      const on = keys.includes(child.dataset.pane ?? "");
      child.hidden = !on;
      if (!on) child.classList.remove("pane--full");
    }
    /* The grid hides the other panes only while a pane that is on this screen is full; switching screens or closing that
       pane must not leave the rest hidden. */
    gridEl.classList.toggle("has-full", gridEl.querySelector(":scope > .pane--full:not([hidden])") !== null);
    const placed = orderPanes(keys);
    const layout = layoutFor(placed.length, placed[0] === "files", gridEl.offsetWidth > 0 ? { width: gridEl.offsetWidth, height: gridEl.offsetHeight } : undefined);
    layoutKey = `${placed.join()}|${gridEl.offsetWidth}x${gridEl.offsetHeight}`;
    /* When the panes would be squeezed below a readable size they scroll instead; the tree is pinned at the area's height. */
    gridEl.dataset.scroll = layout.scroll ? "true" : "false";
    gridEl.style.setProperty("--area-height", `${gridEl.offsetHeight}px`);
    if (gridEl.classList.contains("has-full")) gridEl.scrollTop = 0;
    gridEl.style.gridTemplateColumns = layout.columns;
    gridEl.style.gridTemplateRows = layout.rows;
    placed.forEach((key, index) => {
      const child = gridEl.querySelector<HTMLElement>(`:scope > .pane[data-pane="${key}"]`);
      const cell = layout.cells[index];
      if (child && cell) {
        child.style.gridColumn = String(cell.column);
        child.style.gridRow = cell.row;
      }
    });
    gridEl.hidden = keys.length === 0;
    emptyEl.hidden = keys.length > 0;

    requestAnimationFrame(() => {
      for (const key of keys) {
        if (!key.startsWith("term:")) continue;
        const pane = panes.get(key.slice(5));
        if (pane) {
          openOnce(pane);
          fitPane(pane);
        }
      }
    });

    /* The tabs. `main` is drawn by the page and never moves or closes; the rest sit in a strip that scrolls. */
    mainEl.classList.toggle("is-on", state.active === 0);
    mainEl.setAttribute("aria-selected", state.active === 0 ? "true" : "false");
    tabsEl.replaceChildren();
    state.screens.forEach((item, index) => {
      if (index === 0) return;
      const on = index === state.active;
      const tab = el("div", `screens__tab${on ? " is-on" : ""}`);
      const label = item.name ?? `Screen ${index + 1}`;
      const pick = el("button", "screens__pick", label);
      pick.type = "button";
      pick.setAttribute("role", "tab");
      pick.setAttribute("aria-selected", on ? "true" : "false");
      pick.dataset.screenIndex = String(index);
      const close = el("button", "screens__close", "×");
      close.type = "button";
      close.setAttribute("aria-label", `Close ${label}`);
      tab.dataset.screenId = item.id;
      close.dataset.screenClose = String(index);
      tab.append(pick, close);
      tabsEl.append(tab);
    });
    addEl.hidden = state.screens.length >= MAX_SCREENS;

    /* The sidebar draws the terminals itself, under the repo each was started in (src/app/repos.ts). */
    document.dispatchEvent(
      new CustomEvent("cubs:terminals", {
        detail: { terminals: running ? state.terminals.map((name) => ({ name, ...metaFor(name), ...whereNow(name), shown: keys.includes(`term:${name}`), running: runningIn.get(name) })) : [], limit: MAX_TERMINALS },
      }),
    );
    persist();
  }

  /* ── what a person can do ──────────────────────────────────────────── */

  const needsStart = () => {
    say("Start the computer first.");
    root.querySelector<HTMLElement>("[data-ws-notice] button")?.focus();
  };

  async function show(key: string) {
    /* A pane opened while another is full screen would be drawn behind it, so full screen ends first. */
    exitFull();
    const current = screen();
    const added = !current.panes.includes(key);
    if (added) current.panes.push(key);
    render();
    /* A pane that lands below the fold, where the panes scroll, is brought into view. */
    if (added && gridEl.dataset.scroll === "true") {
      requestAnimationFrame(() =>
        gridEl.querySelector<HTMLElement>(`:scope > .pane[data-pane="${key}"]`)?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }),
      );
    }
  }
  new ResizeObserver(() => {
    if (!gridEl.hidden && layoutKey !== `${orderPanes(screen().panes).join()}|${gridEl.offsetWidth}x${gridEl.offsetHeight}`) render();
  }).observe(gridEl);

  /** What a new terminal can be asked to be. Everything is optional: a bare call is a shell in the home folder, named for itself. */
  interface OpenOptions {
    run?: string;
    title?: string;
    kind?: Kind;
    agent?: string;
    agentName?: string;
    folder?: string;
    /** The title was chosen by the page, not typed by the person, so a taken one gets a number instead of a refusal. */
    numberIfTaken?: boolean;
  }

  async function openTerminal(options: OpenOptions = {}) {
    if (!running) return needsStart();
    await listed;
    const kind: Kind = options.kind ?? "shell";
    const named = nameFor(options.title ?? "", kind, options.agentName, state.terminals, options.numberIfTaken);
    if (!named) {
      say(
        state.terminals.length >= MAX_TERMINALS
          ? `${MAX_TERMINALS} terminals are open on this computer. End one from its ⋯ menu, then open another.`
          : "A terminal with that name is already open. Choose another name.",
      );
      return;
    }
    const { session: name, title } = named;
    say("");
    const folder = cleanFolder(options.folder);
    state.terminals.push(name);
    state.meta[name] = { title, kind, ...(kind === "agent" && options.agent ? { agent: options.agent } : {}), ...(folder ? { folder } : {}) };
    try {
      const made = await buildTerminal(name);
      made.pending = options.run ?? null;
    } catch {
      state.terminals = state.terminals.filter((item) => item !== name);
      delete state.meta[name];
      panes.delete(name);
      say("The terminal could not be loaded. Check your connection and try again.");
      render();
      return;
    }
    await show(`term:${name}`);
    requestAnimationFrame(() => panes.get(name)?.term?.focus());
  }

  async function openFiles() {
    if (!running) return needsStart();
    say("");
    await show("files");
  }

  /** The file picked in the tree is drawn by files.ts; this puts its pane on the screen, beside the tree. */
  async function openFile() {
    if (!running) return needsStart();
    await show("file");
  }

  /** A file kept in a pane of its own, beside the tree. At most MAX_PINS are open; each has a Close in its menu. */
  async function pinFile(data: PinData) {
    if (!running) return needsStart();
    const open = gridEl.querySelectorAll(':scope > .pane[data-pane^="pin:"]');
    if (open.length >= MAX_PINS) {
      say(`${MAX_PINS} files are open as panes. Close one from its ⋯ menu, then open another.`);
      return;
    }
    const used = new Set([...open].map((node) => (node as HTMLElement).dataset.pane));
    let id = 1;
    while (used.has(`pin:${id}`)) id += 1;
    const article = buildPinPane(String(id), data);
    gridEl.append(article);
    decorate(article);
    const close = article.querySelector<HTMLElement>("[data-pane-hide]");
    if (close) close.textContent = "Close";
    say("");
    await show(`pin:${id}`);
  }

  async function showTerminal(name: string) {
    if (!running || !state.terminals.includes(name)) return;
    if (!panes.has(name)) {
      try {
        await buildTerminal(name);
      } catch {
        say("The terminal could not be loaded. Check your connection and try again.");
        return;
      }
    }
    await show(`term:${name}`);
    requestAnimationFrame(() => panes.get(name)?.term?.focus());
  }

  /* Motion for the strip. All of it is skipped for a person who asked for less motion. */
  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

  /* What is on the screen eases in, so changing screens is felt rather than snapped. */
  function settleStage() {
    if (calm()) return;
    for (const stage of [gridEl, emptyEl]) {
      if (stage.hidden) continue;
      stage.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: EASE });
    }
  }

  function switchScreen(index: number) {
    if (index === state.active || !state.screens[index]) return;
    state.active = index;
    render();
    settleStage();
  }

  function addScreen() {
    if (state.screens.length >= MAX_SCREENS) return;
    const used = new Set(state.screens.map((item) => item.id));
    let n = state.screens.length + 1;
    while (used.has(`s${n}`)) n += 1;
    state.screens.push({ id: `s${n}`, name: nextScreenName(state.screens.map((item) => item.name ?? "main")), panes: [] });
    state.active = state.screens.length - 1;
    render();
    settleStage();
    const tab = tabsEl.querySelector<HTMLElement>(".screens__tab.is-on");
    if (!tab) return;
    if (calm()) {
      tab.scrollIntoView({ inline: "nearest", block: "nearest" });
      return;
    }
    /* The new tab opens out from nothing with a soft ring that fades, and the + turns a quarter. The strip follows it once it has its width. */
    tab.style.overflow = "hidden";
    const arrive = tab.animate(
      [
        { opacity: 0, maxWidth: "0px", transform: "scale(0.88)", boxShadow: "0 0 0 0 rgb(185 155 141 / 55%)" },
        { opacity: 1, maxWidth: "16rem", transform: "none", boxShadow: "0 0 0 9px rgb(185 155 141 / 0%)" },
      ],
      { duration: 420, easing: EASE },
    );
    addEl.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(90deg)" }], { duration: 420, easing: EASE });
    void arrive.finished.then(() => {
      tab.style.overflow = "";
      tab.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
    });
  }

  /* `main` is the first and cannot be closed. Closing a screen only takes it off the strip: its terminals keep running. */
  function closeScreen(index: number) {
    if (index < 1 || !state.screens[index]) return;
    const remove = () => {
      state.screens.splice(index, 1);
      if (state.active >= index) state.active = Math.max(0, state.active - 1);
      render();
      settleStage();
    };
    const tab = tabsEl.querySelector<HTMLElement>(`.screens__tab[data-screen-id="${state.screens[index]!.id}"]`);
    if (!tab || calm()) {
      remove();
      return;
    }
    /* The tab folds away first, then the screen goes and the ones after it slide in. */
    tab.style.overflow = "hidden";
    tab.style.pointerEvents = "none";
    void tab
      .animate(
        [
          { opacity: 1, maxWidth: `${Math.ceil(tab.getBoundingClientRect().width)}px`, transform: "none" },
          { opacity: 0, maxWidth: "0px", transform: "scale(0.85)" },
        ],
        { duration: 260, easing: "cubic-bezier(0.4, 0, 0.8, 0.4)", fill: "forwards" },
      )
      .finished.then(remove);
  }

  /* ── events ────────────────────────────────────────────────────────── */

  const act = (name: string, options: OpenOptions = {}) => {
    goTo("workspace");
    if (name === "terminal") void openTerminal(options);
    else if (name === "files") void openFiles();
    else if (name === "file") void openFile();
  };

  /* The pages that open things (the sidebar, Add Repo, Install, the New terminal window) all ask the same way. A folder is
     entered first when one is given, then the agent or the server starts in it. */
  document.addEventListener("cubs:workspace", (event) => {
    const detail = (event as CustomEvent<Record<string, unknown>>).detail ?? {};
    const text = (value: unknown) => (typeof value === "string" ? value : undefined);
    const kind = detail.kind === "agent" || detail.kind === "server" ? detail.kind : "shell";
    const folder = cleanFolder(detail.folder);
    const line = startLine(folder, text(detail.run));
    act(String(detail.act ?? ""), { run: line ? line : undefined, title: text(detail.title), kind, agent: text(detail.agent), agentName: text(detail.agentName), folder, numberIfTaken: detail.numberIfTaken === true });
  });

  /* A name changed in a window the page draws elsewhere: the title is what a person sees; the session keeps its name. */
  document.addEventListener("cubs:terminal-renamed", (event) => {
    const detail = (event as CustomEvent<{ name?: string; title?: string }>).detail;
    const name = detail?.name ?? "";
    const title = (detail?.title ?? "").trim();
    if (!state.terminals.includes(name) || title === "") return;
    state.meta[name] = { ...metaFor(name), title };
    const pane = panes.get(name);
    pane?.el.querySelector("[data-pane-title]")?.replaceChildren(title);
    pane?.el.setAttribute("aria-label", `${title}, ${KIND_WORD[metaFor(name).kind]}`);
    render();
  });

  document.addEventListener("cubs:terminal-ended", (event) => {
    const name = (event as CustomEvent<{ name?: string }>).detail?.name ?? "";
    if (state.terminals.includes(name)) forget(name);
  });

  document.addEventListener("cubs:show-terminal", (event) => {
    const name = (event as CustomEvent<{ name?: string }>).detail?.name ?? "";
    goTo("workspace");
    /* One that the computer opened by itself may be newer than the last look at what is there. */
    void (state.terminals.includes(name) ? showTerminal(name) : poll().then(() => showTerminal(name)));
  });

  document.addEventListener("cubs:pin", (event) => {
    const detail = (event as CustomEvent<Partial<PinData>>).detail;
    if (typeof detail?.path !== "string" || typeof detail.full !== "string" || typeof detail.text !== "string") return;
    goTo("workspace");
    void pinFile({ path: detail.path, full: detail.full, text: detail.text, size: typeof detail.size === "number" ? detail.size : null });
  });

  document.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (!target.closest) return;

    const doing = target.closest<HTMLElement>("[data-ws-act]");
    if (doing) {
      event.preventDefault();
      act(doing.dataset.wsAct ?? "");
      return;
    }
    const pick = target.closest<HTMLElement>("[data-screen-index]");
    if (pick) {
      goTo("workspace");
      switchScreen(Number(pick.dataset.screenIndex));
      return;
    }
    const close = target.closest<HTMLElement>("[data-screen-close]");
    if (close) {
      closeScreen(Number(close.dataset.screenClose));
      return;
    }
    const more = target.closest<HTMLElement>("[data-pane-more]");
    if (more) {
      const menu = more.parentElement?.querySelector<HTMLElement>(".pane__menu");
      const opening = Boolean(menu?.hidden);
      closeMenus();
      if (menu && opening) {
        const owner = more.closest<HTMLElement>("[data-pane]");
        const fullItem = menu.querySelector<HTMLElement>("[data-pane-full]");
        if (fullItem) fullItem.textContent = owner?.classList.contains("pane--full") ? "Exit full screen" : "Full screen";
        menu.hidden = false;
        more.setAttribute("aria-expanded", "true");
        menu.querySelector<HTMLElement>("button")?.focus();
      }
      return;
    }
    const pane = target.closest<HTMLElement>("[data-pane]");
    if (target.closest("[data-pane-full]") && pane) {
      closeMenus();
      const on = pane.classList.toggle("pane--full");
      gridEl.classList.toggle("has-full", on);
      if (on) for (const other of gridEl.querySelectorAll<HTMLElement>(":scope > .pane--full")) if (other !== pane) other.classList.remove("pane--full");
      requestAnimationFrame(() => {
        const key = pane.dataset.pane ?? "";
        if (key.startsWith("term:")) {
          const found = panes.get(key.slice(5));
          if (found) fitPane(found);
        }
      });
      return;
    }
    if (target.closest("[data-pane-live]") && pane) {
      closeMenus();
      document.dispatchEvent(new CustomEvent("cubs:ask-live", { detail: { name: (pane.dataset.pane ?? "").slice(5) } }));
      return;
    }
    if (target.closest("[data-pane-rename]") && pane) {
      closeMenus();
      document.dispatchEvent(new CustomEvent("cubs:ask-rename", { detail: { name: (pane.dataset.pane ?? "").slice(5) } }));
      return;
    }
    if (target.closest("[data-pane-end]") && pane) {
      closeMenus();
      document.dispatchEvent(new CustomEvent("cubs:ask-end", { detail: { name: (pane.dataset.pane ?? "").slice(5) } }));
      return;
    }
    if (target.closest("[data-pane-hide]") && pane) {
      closeMenus();
      const key = pane.dataset.pane ?? "";
      const current = screen();
      current.panes = current.panes.filter((item) => item !== key);
      /* A message about too many kept files no longer applies once one is closed. */
      if (key.startsWith("pin:")) say("");
      gridEl.classList.remove("has-full");
      render();
      return;
    }
    closeMenus();
  });

  addScreenButton.addEventListener("click", () => {
    goTo("workspace");
    addScreen();
  });

  /* The strip scrolls sideways: the wheel moves it, and so does dragging it with the mouse (touch scrolls natively). A drag
     that moved is not a click on the tab it ended on. */
  tabsEl.addEventListener(
    "wheel",
    (event) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      tabsEl.scrollLeft += event.deltaY;
    },
    { passive: false },
  );
  let drag: { x: number; left: number; moved: boolean } | null = null;
  tabsEl.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    drag = { x: event.clientX, left: tabsEl.scrollLeft, moved: false };
  });
  window.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 5) return;
    drag.moved = true;
    tabsEl.scrollLeft = drag.left - dx;
  });
  window.addEventListener("pointerup", () => {
    if (drag?.moved) {
      const swallow = (event: Event) => event.stopPropagation();
      window.addEventListener("click", swallow, { capture: true, once: true });
    }
    drag = null;
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (document.querySelector("dialog[open]")) return;
    const menuOpen = [...root.querySelectorAll<HTMLElement>(".pane__menu")].some((menu) => !menu.hidden);
    if (menuOpen) {
      closeMenus();
      return;
    }
    const full = gridEl.querySelector<HTMLElement>(":scope > .pane--full");
    if (full) {
      full.classList.remove("pane--full");
      gridEl.classList.remove("has-full");
    }
  });

  /* ── start ─────────────────────────────────────────────────────────── */

  /** The terminals the computer really has right now, or null when it cannot say (an older computer, or no answer). */
  async function liveSessions(): Promise<string[] | null> {
    try {
      const response = await fetch(await relayHttp(computerId, "/terminals"), { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) return null;
      const body = (await response.json()) as { ok?: boolean; terminals?: unknown; details?: unknown };
      if (!body.ok || !Array.isArray(body.terminals)) return null;
      /* A computer made before `details` existed sends none; its terminals are drawn by how they were started. */
      const seen = parseRunning(body.details);
      runningIn.clear();
      for (const [name, item] of seen) runningIn.set(name, item);
      return body.terminals.filter((item): item is string => typeof item === "string" && NAME.test(item));
    } catch {
      return null;
    }
  }

  /** The remembered list made to match the computer's: ended ones dropped, ones started elsewhere added. */
  const adopt = (live: string[]) => {
    state.terminals = [...state.terminals.filter((name) => live.includes(name)), ...live.filter((name) => !state.terminals.includes(name))].slice(0, MAX_TERMINALS);
    for (const name of Object.keys(state.meta)) if (!state.terminals.includes(name)) delete state.meta[name];
    for (const item of state.screens) item.panes = item.panes.filter((key) => !key.startsWith("term:") || state.terminals.includes(key.slice(5)));
  };

  /* While the page is in front, what runs in each terminal is asked again now and then, so a dev server that starts or an
     agent that is opened shows in the sidebar, and a terminal ended elsewhere leaves it. A hidden tab asks nothing. */
  let polling: Promise<void> | null = null;
  let lastLive = new Set<string>();
  const look = async () => {
    if (!started || !running || !provisioned || demo || document.visibilityState !== "visible") return;
    const live = await liveSessions();
    if (!live) return;
    /* Only a terminal the computer had last time and has no more is gone. One opened a moment ago may not have reached the
       computer yet, and is left alone. */
    for (const name of [...state.terminals]) if (lastLive.has(name) && !live.includes(name)) forget(name);
    const added = live.filter((name) => !state.terminals.includes(name));
    state.terminals = [...state.terminals, ...added].slice(0, MAX_TERMINALS);
    lastLive = new Set(live);
    persist();
    render();
  };
  /** One look at a time: whoever asks while one is under way gets that one. */
  const poll = (): Promise<void> => (polling ??= look().finally(() => { polling = null; }));
  setInterval(() => void poll(), 12_000);
  document.addEventListener("visibilitychange", () => void poll());

  listed = (async () => {
    /* What is remembered here is checked against what the computer has: a terminal ended or started on another device is
       dropped or added, so the sidebar is the same wherever the computer is opened. */
    if (running && provisioned && !demo) {
      const live = await liveSessions();
      if (live) {
        adopt(live);
        lastLive = new Set(live);
      }
    }
    if (running) {
      /* The terminals that were on a screen come back; the others are made when they are first shown. */
      for (const key of screen().panes) {
        if (!key.startsWith("term:")) continue;
        const name = key.slice(5);
        try {
          await buildTerminal(name);
        } catch {
          say("The terminal could not be loaded. Check your connection and try again.");
        }
      }
    }
    started = true;
    render();
  })();
}
