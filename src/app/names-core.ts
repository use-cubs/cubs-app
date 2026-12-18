/**
 * Names and kinds of terminals, as plain functions with no page and no imports, so a test can run them as they are.
 *
 * A terminal has two names. The session name is what the computer knows it by (a tmux session, so lowercase letters, digits,
 * dash and underscore, 32 at most). The title is what a person sees on the pane, the tab and the sidebar. A new terminal's
 * session name is made from the title the person typed, so the same name shows up on any device that opens the computer;
 * renaming later changes the title only.
 */

export type Kind = "shell" | "agent" | "server";

export interface Meta {
  title: string;
  kind: Kind;
  /** The agent's catalog id, for a terminal started as an agent. */
  agent?: string;
  /** The folder it was started in, relative to the home folder; absent for the home folder. */
  folder?: string;
}

/** The computer allows 20 terminals; the page keeps a margin for ones started elsewhere. */
export const MAX_TERMINALS = 12;
export const TITLE_MAX = 24;
export const SESSION_NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/;

const KINDS: readonly Kind[] = ["shell", "agent", "server"];
export const isKind = (value: unknown): value is Kind => typeof value === "string" && (KINDS as readonly string[]).includes(value);

/** What was typed as a title, made plain: control characters and angle brackets dropped, spaces collapsed, 24 long at most. */
export function cleanTitle(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f<>`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, TITLE_MAX)
    .trim();
}

/** The session name for a title: lowercase, spaces to dashes, nothing else outside the allowed set. Empty when nothing is left. */
export function slugOf(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/^[^a-z0-9]+/, "")
    .slice(0, 32);
}

/** Why this title cannot be used, or an empty string. Empty input is fine: the terminal then gets a name of its own. */
export function titleProblem(raw: string, sessionsInUse: readonly string[], except?: string): string {
  const title = cleanTitle(raw);
  if (title === "") return "";
  const slug = slugOf(title);
  if (slug === "") return "Use at least one letter or number in the name.";
  if (sessionsInUse.some((name) => name === slug && name !== except)) return `A terminal called ${slug} is already open on this computer.`;
  return "";
}

/** The title a terminal gets when the person gives none: the agent's name, `dev server`, or `shell`, with a number when taken. */
export function defaultTitle(kind: Kind, agentName: string | undefined, sessionsInUse: readonly string[]): string {
  const base = kind === "agent" && agentName ? cleanTitle(agentName) || "agent" : kind === "server" ? "dev server" : "shell";
  const free = (title: string) => !sessionsInUse.includes(slugOf(title));
  if (free(base)) return base;
  for (let n = 2; n < 100; n += 1) {
    const candidate = `${base.slice(0, TITLE_MAX - 3)} ${n}`;
    if (free(candidate)) return candidate;
  }
  return base;
}

/**
 * The session name and title for a new terminal. Null when the computer is already holding as many as it may, or when a
 * title the person typed is taken. A title the page chose (a file's name, a repo) gets a number instead, `main.ts 2`.
 */
export function nameFor(rawTitle: string, kind: Kind, agentName: string | undefined, sessionsInUse: readonly string[], numberIfTaken = false): { session: string; title: string } | null {
  if (sessionsInUse.length >= MAX_TERMINALS) return null;
  const typed = cleanTitle(rawTitle);
  let title = typed === "" ? defaultTitle(kind, agentName, sessionsInUse) : typed;
  if (numberIfTaken && slugOf(title) !== "" && sessionsInUse.includes(slugOf(title))) {
    const base = title;
    for (let n = 2; n < 100 && sessionsInUse.includes(slugOf(title)); n += 1) title = `${base.slice(0, TITLE_MAX - 3)} ${n}`;
  }
  const session = slugOf(title);
  if (session === "" || sessionsInUse.includes(session)) return null;
  return { session, title };
}

/** A folder relative to the home folder, as kept with a terminal: plain pieces only, never `..`. */
export function cleanFolder(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const parts = raw.split("/").filter(Boolean);
  if (parts.length === 0 || parts.length > 12) return undefined;
  return parts.every((part) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(part)) ? parts.join("/") : undefined;
}

/** What was remembered for the terminals of this computer. Anything that is not the right shape is dropped, never trusted. */
export function parseMeta(raw: unknown, sessions: readonly string[]): Record<string, Meta> {
  const out: Record<string, Meta> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const name of sessions) {
    const item = (raw as Record<string, unknown>)[name];
    if (!item || typeof item !== "object") continue;
    const { title, kind, agent, folder } = item as Record<string, unknown>;
    const cleaned = typeof title === "string" ? cleanTitle(title) : "";
    if (cleaned === "" || !isKind(kind)) continue;
    const meta: Meta = { title: cleaned, kind };
    if (typeof agent === "string" && /^[a-z0-9][a-z0-9-]{0,31}$/.test(agent)) meta.agent = agent;
    const where = cleanFolder(folder);
    if (where) meta.folder = where;
    out[name] = meta;
  }
  return out;
}

/** The title a terminal shows: what the person named it, or its session name for one that was made before names existed. */
export function titleOf(meta: Record<string, Meta>, session: string): string {
  return meta[session]?.title ?? session;
}

/**
 * The line typed into a new terminal. A folder is entered first; an agent or a dev server then starts in it. Null when the
 * folder cannot be typed safely (the dialog says so and does not offer it).
 */
export function startLine(folder: string | undefined, command: string | undefined): string | null {
  const cd = folder === undefined ? "" : (() => {
    const clean = cleanFolder(folder);
    return clean ? `cd ${clean}` : null;
  })();
  if (cd === null) return null;
  const run = command?.trim() ?? "";
  if (cd === "" && run === "") return "";
  return [cd, run].filter(Boolean).join(" && ");
}

/** A dev server's command: one line, printable, not so long it is a paste of something else. */
export function commandProblem(raw: string): string {
  const command = raw.trim();
  if (command === "") return "Type the command that starts the server, such as npm run dev.";
  if (command.length > 200) return "That command is too long. Keep it under 200 characters.";
  if (/[\u0000-\u001f\u007f]/.test(command)) return "A command is one line.";
  return "";
}

/** The commands offered for a dev server, as chips: each is a line people already type. Only what runs on the
 *  image as shipped: it is node:22-bookworm-slim, which has no Python, so `python3 -m http.server` is not offered. */
export const SERVER_COMMANDS: readonly string[] = ["npm run dev", "npm start", "npx serve"];

/** Why a terminal cannot take this title when renamed, or an empty string. Titles differ by more than case; its own stays valid. */
export function renameProblem(raw: string, titlesInUse: readonly string[], own: string): string {
  const title = cleanTitle(raw);
  if (title === "") return "Type a name.";
  if (titlesInUse.some((other) => other !== own && other.toLowerCase() === title.toLowerCase())) return "Another terminal already has that name.";
  return "";
}

/** What the computer says runs in a terminal: the program in front, and the TCP ports anything started there listens on. */
export interface Running {
  program: string;
  ports: number[];
  /** The folder it is in, relative to home ("" is home); absent when outside home or from an older computer. */
  cwd?: string;
  /** That folder's git branch, when it is in a repo. */
  branch?: string;
}

/** Editors a person runs on a file: the terminal is drawn as that file being edited. */
const EDITORS = new Set(["vim", "nvim", "vi", "nano", "micro", "hx", "helix", "emacs", "kak"]);

/** The computer's answer for each terminal, kept only when it is the shape the daemon sends. */
export function parseRunning(details: unknown): Map<string, Running> {
  const found = new Map<string, Running>();
  if (!Array.isArray(details)) return found;
  for (const item of details.slice(0, 64)) {
    if (!item || typeof item !== "object") continue;
    const { name, program, ports, cwd, branch } = item as { name?: unknown; program?: unknown; ports?: unknown; cwd?: unknown; branch?: unknown };
    if (typeof name !== "string" || !SESSION_NAME.test(name)) continue;
    const clean = typeof program === "string" && /^[a-z0-9][a-z0-9._-]{0,31}$/.test(program) ? program : "";
    const open = Array.isArray(ports) ? ports.filter((port): port is number => Number.isInteger(port) && port > 0 && port < 65536).slice(0, 5) : [];
    const where = cwd === "" ? "" : cleanFolder(cwd);
    const on = typeof branch === "string" && /^[A-Za-z0-9._/-]{1,60}$/.test(branch) ? branch : undefined;
    found.set(name, { program: clean, ports: open, ...(where === undefined ? {} : { cwd: where }), ...(on ? { branch: on } : {}) });
  }
  return found;
}

/** Programs that are only the shell waiting for a command: not worth a label of their own. */
export const SHELLS = new Set(["bash", "sh", "zsh", "fish", "dash"]);

/**
 * The quiet words on the right of a terminal's row: the port of a web server, the
 * branch an agent works on, otherwise what runs (`vite`, `python`, `bash`), otherwise the branch, otherwise nothing.
 */
export function sideLabel(look: Look, running: Running | undefined): { kind: "port" | "branch" | "program"; text: string } | null {
  if (look.port) return { kind: "port", text: `:${look.port}` };
  if (look.icon === "agent" && running?.branch) return { kind: "branch", text: running.branch };
  if (running?.program && !SHELLS.has(running.program)) return { kind: "program", text: running.program };
  if (running?.branch) return { kind: "branch", text: running.branch };
  if (running?.program) return { kind: "program", text: running.program };
  return null;
}

/** How a terminal is drawn in the sidebar, its pane and its tab. */
export interface Look {
  icon: "agent" | "web" | "edit" | "server" | "shell";
  /** The agent program in front, when that is what runs: its logo is used. */
  bin?: string;
  /** The first port a dev server listens on. */
  port?: number;
}

/**
 * What a terminal is now, from how it was started and what runs in it: an agent program in front is that agent, drawn with its
 * own logo even when it listens on a port (Claude Code opens one for editors), with the port kept beside it; any other server
 * that listens is a web page on a port; an editor is a file being edited; one started as an agent keeps its logo after it exits.
 */
export function lookOf(kind: Kind, running: Running | undefined, isAgentBin: (bin: string) => boolean): Look {
  const program = running?.program ?? "";
  const port = running?.ports[0];
  if (program && isAgentBin(program)) return { icon: "agent", bin: program, ...(port ? { port } : {}) };
  if (port) return { icon: "web", port };
  if (EDITORS.has(program)) return { icon: "edit" };
  if (kind === "agent") return { icon: "agent" };
  if (kind === "server") return { icon: "server" };
  return { icon: "shell" };
}
