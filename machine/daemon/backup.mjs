/**
 * The archive behind "Download files": the home folder as one `.tar.gz`, made by `tar` running as the customer (never root),
 * so it holds exactly what that person can read and nothing the operating system keeps elsewhere.
 *
 * Two scopes: `files` skips what can be fetched again (dependency folders and caches), `all`
 * is everything in the home folder. Which one is asked for is the only input, and it is one of two words; nothing the page
 * sends is ever put on the command line.
 */

/** Folders whose contents can be downloaded or built again, installed agents included (Agents & Tools installs them again). A name matches anywhere in the tree; one with a slash matches that path. */
export const SKIPPED_IN_FILES = [
  "node_modules",
  ".cache",
  ".npm",
  ".pnpm-store",
  ".yarn/cache",
  ".cargo/registry",
  ".rustup",
  ".gradle/caches",
  ".local/share/claude",
  /* Codex's own program files (about 475 MB after a first boot); the rest of ~/.codex is the customer's settings and history. */
  ".codex/packages",
  /* Hermes Agent's checkout, its own toolchain (Node, Python, Chromium, ffmpeg) and caches: well over 1 GB, and its installer
     fetches them again. Its settings, sessions and memories elsewhere in ~/.hermes are kept. */
  ".hermes/hermes-agent",
  ".hermes/tools",
  ".hermes/cache",
  ".hermes/installs",
  ".local/share/uv",
  ".local/share/pnpm",
  "__pycache__",
  ".venv",
  "venv",
];

/** `files` or `all`; anything else is `files`, the smaller one. */
export function backupScope(value) {
  return value === "all" ? "all" : "files";
}

/** The arguments for `tar`, writing a gzip archive of the home folder to standard output. */
export function backupArgs(scope, home) {
  const skips = scope === "all" ? [] : SKIPPED_IN_FILES.map((name) => `--exclude=${name}`);
  /* A file that changes while it is read is kept as it was last seen; one that cannot be read is skipped, not fatal. */
  return ["-czf", "-", "--warning=no-file-changed", "--ignore-failed-read", ...skips, "-C", home, "."];
}

/** The name the download is saved as: the computer's name (letters, digits and hyphens only) and the day. */
export function backupFileName(computerName, scope, now = new Date()) {
  const safe = String(computerName).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "computer";
  return `${safe}-${scope === "all" ? "all-files" : "files"}-${now.toISOString().slice(0, 10)}.tar.gz`;
}
