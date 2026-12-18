/**
 * What is running in each terminal, so the sidebar can show an agent's logo, a dev server's port, or an editor, instead of
 * the same prompt sign for every row.
 *
 * Read from /proc, which the daemon (root) can see whole: the program in the foreground of each terminal, the TCP ports
 * that anything started from that terminal is listening on, the folder it is in (inside the home folder only, the same
 * paths Browse files shows) and that folder's git branch. Never arguments, which can hold tokens.
 */
import { readdir, readFile, readlink } from "node:fs/promises";

/** At most this many ports are reported per terminal. */
export const MAX_PORTS = 5;

/** Programs that run a script: the script's name says more than theirs. */
const INTERPRETERS = new Set(["node", "nodejs", "python", "python3", "bun", "deno", "ruby", "perl", "sh", "bash", "npx"]);

/** A name that can be shown: lower case letters, digits, dot, dash and underscore, 32 at most. Anything else is dropped. */
export function cleanProgram(value) {
  const name = String(value ?? "").trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{0,31}$/.test(name) ? name : "";
}

const baseName = (value) => String(value).split("/").pop() ?? "";

/** The home folder every terminal starts in. */
export const HOME = "/home/ubuntu";

/** A folder relative to home ("" is home itself), or null when it is outside home or not a plain path. */
export function homeRelative(folder, home = HOME) {
  const value = String(folder ?? "").replace(/ \(deleted\)$/, "");
  if (value === home) return "";
  if (!value.startsWith(`${home}/`)) return null;
  const rest = value.slice(home.length + 1);
  return rest.length <= 200 && /^[^\0\n]+$/.test(rest) && !rest.split("/").some((part) => part === "" || part === "." || part === "..") ? rest : null;
}

/** The branch a `.git/HEAD` names: `ref: refs/heads/main` is `main`; a detached HEAD is its first 7 characters. */
export function branchOf(head) {
  const text = String(head ?? "").trim();
  const ref = /^ref: refs\/heads\/(.+)$/.exec(text)?.[1];
  if (ref !== undefined) return /^[A-Za-z0-9._\/-]{1,60}$/.test(ref) ? ref : "";
  return /^[0-9a-f]{40,64}$/.test(text) ? text.slice(0, 7) : "";
}

/** The git branch of a folder under home: the nearest `.git` at or above it, not above home. A worktree's `.git` file is followed. */
export async function branchAt(folder, home = HOME, read = (file) => readFile(file, "utf8")) {
  const relative = homeRelative(folder, home);
  if (relative === null) return "";
  const parts = relative === "" ? [] : relative.split("/");
  for (let depth = parts.length; depth >= 0 && parts.length - depth <= 12; depth -= 1) {
    const dir = [home, ...parts.slice(0, depth)].join("/");
    const head = await read(`${dir}/.git/HEAD`).catch(() => null);
    if (head !== null) return branchOf(head);
    const pointer = await read(`${dir}/.git`).catch(() => null);
    const gitdir = pointer === null ? null : /^gitdir: (\/[^\n]+)$/m.exec(pointer)?.[1];
    if (gitdir) return branchOf(await read(`${gitdir.trim()}/HEAD`).catch(() => ""));
  }
  return "";
}

/**
 * The program a process is, from its `/proc/<pid>/cmdline` (arguments separated by NUL). `node /usr/bin/gemini --x` is
 * `gemini`; `claude` is `claude`; `-bash` (a login shell) is `bash`. Arguments after the script are never looked at.
 */
export function programOf(cmdline) {
  const argv = String(cmdline).split("\0").filter((part) => part !== "");
  if (argv.length === 0) return "";
  const first = baseName(argv[0]).replace(/^-/, "");
  if (INTERPRETERS.has(first) && argv[1] && !argv[1].startsWith("-")) {
    const script = baseName(argv[1]).replace(/\.(m?js|cjs|ts|py|rb|pl|sh)$/i, "");
    /* `node .../index.js` and `node .../cli.js` name the folder's package better than the file. */
    if (/^(index|cli|main|bin)$/i.test(script)) {
      const parts = argv[1].split("/").filter(Boolean);
      const at = parts.findIndex((part) => part === "node_modules");
      const pkg = at >= 0 ? (parts[at + 1]?.startsWith("@") ? parts[at + 2] : parts[at + 1]) : parts.at(-2);
      return cleanProgram(pkg) || cleanProgram(first);
    }
    return cleanProgram(script) || cleanProgram(first);
  }
  return cleanProgram(first);
}

/** The parent pid and the terminal's foreground process group, from `/proc/<pid>/stat`. The name in brackets may hold spaces. */
export function statFields(stat) {
  const text = String(stat);
  const close = text.lastIndexOf(")");
  if (close < 0) return null;
  const rest = text.slice(close + 2).split(" ");
  const ppid = Number(rest[1]);
  const tpgid = Number(rest[5]);
  return Number.isInteger(ppid) && Number.isInteger(tpgid) ? { ppid, tpgid } : null;
}

/** The sockets listening for TCP in `/proc/net/tcp` or `tcp6`: their inode and port. State 0A is LISTEN. */
export function listening(table) {
  const found = [];
  for (const line of String(table).split("\n").slice(1)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 10 || cols[3] !== "0A") continue;
    const port = parseInt(cols[1].split(":").pop() ?? "", 16);
    const inode = cols[9];
    if (Number.isInteger(port) && port > 0 && /^\d+$/.test(inode) && inode !== "0") found.push({ inode, port });
  }
  return found;
}

/** Every pid at or below `root` in the process tree. */
export function descendants(root, parentOf) {
  const children = new Map();
  for (const [pid, ppid] of parentOf) children.set(ppid, [...(children.get(ppid) ?? []), pid]);
  const seen = new Set([root]);
  const queue = [root];
  while (queue.length > 0) {
    for (const child of children.get(queue.shift()) ?? []) {
      if (seen.has(child)) continue;
      seen.add(child);
      queue.push(child);
    }
  }
  return seen;
}

/**
 * What runs in each terminal. `panes` is one `{ name, pid }` per terminal: the pid of the shell tmux started in its active
 * pane. Answers `{ name, program, ports, cwd, branch }`: the foreground program, what its tree listens on, the folder the
 * foreground program is in (relative to home; absent outside it) and that folder's git branch ("" when none).
 */
export async function inspectSessions(panes, proc = "/proc", home = HOME) {
  const parentOf = new Map();
  const pids = (await readdir(proc).catch(() => [])).filter((entry) => /^\d+$/.test(entry)).map(Number);
  const stats = new Map();
  await Promise.all(
    pids.map(async (pid) => {
      const fields = statFields(await readFile(`${proc}/${pid}/stat`, "utf8").catch(() => ""));
      if (!fields) return;
      stats.set(pid, fields);
      parentOf.set(pid, fields.ppid);
    }),
  );
  const sockets = new Map();
  for (const table of ["tcp", "tcp6"]) {
    for (const { inode, port } of listening(await readFile(`${proc}/net/${table}`, "utf8").catch(() => ""))) sockets.set(inode, port);
  }
  const results = [];
  for (const { name, pid } of panes) {
    const tree = descendants(pid, parentOf);
    const foreground = stats.get(pid)?.tpgid;
    const front = foreground && foreground > 0 && tree.has(foreground) ? foreground : pid;
    const program = programOf(await readFile(`${proc}/${front}/cmdline`, "latin1").catch(() => ""));
    const ports = new Set();
    if (sockets.size > 0) {
      for (const member of tree) {
        const fds = await readdir(`${proc}/${member}/fd`).catch(() => []);
        for (const fd of fds) {
          const link = await readlink(`${proc}/${member}/fd/${fd}`).catch(() => "");
          const inode = /^socket:\[(\d+)\]$/.exec(link)?.[1];
          if (inode && sockets.has(inode)) ports.add(sockets.get(inode));
        }
        if (ports.size >= MAX_PORTS) break;
      }
    }
    const folder = await readlink(`${proc}/${front}/cwd`).catch(() => "");
    const cwd = homeRelative(folder, home);
    const branch = cwd === null ? "" : await branchAt(folder, home);
    results.push({ name, program, ports: [...ports].sort((a, b) => a - b).slice(0, MAX_PORTS), ...(cwd === null ? {} : { cwd }), branch });
  }
  return results;
}
