/**
 * What is on a computer for the Agents & Tools page: which agent programs are installed, and whether Claude Code and Codex
 * have a sign-in. Nothing here changes anything, and nothing secret leaves: a sign-in is reported as yes or no (the file the
 * vendor says it keeps it in exists), and a saved API key as the NAME of its variable, never its value.
 *
 * "Installed" means the program is found the way a terminal on this computer would find it. A terminal is the customer's
 * login shell (measured on a real machine: its PATH has ~/.local/bin, which ~/.profile adds and ~/.bashrc does not), and
 * ~/.bashrc is where some installers put their folder, so the lookup runs in the same kind of shell (`bash -lic`, as that
 * user) rather than guessing each installer's folder.
 */
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

/** A program name as it appears in a start command: lower case, digits and dashes. The caller's list is checked against it. */
export const BIN_NAME = /^[a-z][a-z0-9-]{0,30}$/;
export const MAX_BINS = 40;

/** Where each agent keeps its sign-in, relative to the home folder, as the vendor's own page says (read 10 Dec 2026). */
export const SIGN_IN_FILES = {
  "claude-code": ".claude/.credentials.json",
  codex: ".codex/auth.json",
};

/** `a,b,c` as a list of valid names, or null when anything is not one, there are none, or too many. */
export function parseBins(raw) {
  if (typeof raw !== "string" || raw === "") return null;
  const names = raw.split(",");
  if (names.length > MAX_BINS || !names.every((name) => BIN_NAME.test(name))) return null;
  return [...new Set(names)];
}

/** The names of the variables ~/.cubs/env exports (the file the key window writes), in order, without their values. */
export function keyNames(text) {
  const names = [];
  for (const line of String(text).split("\n")) {
    const match = /^export ([A-Z][A-Z0-9_]*)=/.exec(line);
    if (match && !names.includes(match[1])) names.push(match[1]);
  }
  return names;
}

const exists = (file) => fs.stat(file).then((info) => info.isFile(), () => false);

/**
 * `bins` are checked with the shell's own `type -P`, which prints a path only for a program found on the PATH (not for an
 * alias or a function). They are passed as arguments, never put into the script, and were validated by `parseBins`.
 */
function findInstalled(bins, { home, user, env, spawnOptions }) {
  const script = 'for b in "$@"; do if type -P "$b" >/dev/null 2>&1; then printf "%s\n" "$b"; fi; done';
  return new Promise((resolve) => {
    execFile("bash", ["-lic", script, "_", ...bins], { env: { ...env, HOME: home, USER: user }, timeout: 8000, maxBuffer: 64 * 1024, ...spawnOptions }, (error, stdout) => {
      /* A shell that failed to run tells nothing; saying "nothing installed" would be a lie, so say it could not be read. */
      if (error && !stdout) return resolve(null);
      const found = new Set(String(stdout).split("\n").map((line) => line.trim()));
      resolve(bins.filter((name) => found.has(name)));
    });
  });
}

/** The answer for one request. `installed` is null when the shell could not be asked. */
export async function inspect(bins, { home, user = "ubuntu", env = {}, spawnOptions = {} }) {
  const installed = await findInstalled(bins, { home, user, env, spawnOptions });
  const signedIn = {};
  for (const [agent, relative] of Object.entries(SIGN_IN_FILES)) signedIn[agent] = await exists(path.join(home, relative));
  let keys = [];
  try {
    keys = keyNames(await fs.readFile(path.join(home, ".cubs", "env"), "utf8"));
  } catch {
    /* no file, no keys */
  }
  if (installed === null) return { ok: false, error: "failed", message: "Could not look at what is installed." };
  return { ok: true, installed, signedIn, keys };
}
