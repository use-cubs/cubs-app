/**
 * The plain functions behind Add Repo and the sidebar's repo list, with no page and no imports, so a test can run them as
 * they are: what an address or a name may be, and the one line typed into a new terminal.
 *
 * Nothing a person types reaches a shell unchecked: an address must match a strict pattern (and is still put inside single
 * quotes), a name must be plain letters, digits, dot, dash and underscore, and the folder to enter after a clone is the
 * address's last piece only if it passes the same name rule.
 */

/** Where repos live on the computer, under the home folder. */
export const REPOS_DIR = "repos";

/** One piece of a path that may be put on a command line without quoting. */
export const REPO_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** `https://host/owner/name(.git)` or `git@host:owner/name(.git)`. No space, quote, `$`, `;`, `&`, `|`, backtick or backslash. */
export const CLONE_URL = /^(?:https?:\/\/[A-Za-z0-9.-]{1,253}(?::[0-9]{1,5})?\/[A-Za-z0-9._~%+@/-]{1,200}|git@[A-Za-z0-9.-]{1,253}:[A-Za-z0-9._~%+@/-]{1,200})$/;

/** What was typed as a name, made into one: spaces become `-`, anything else not allowed is dropped, 64 long at most. */
export function cleanRepoName(raw: string): string {
  return raw
    .replace(/\s+/g, "-")
    .replace(/[^A-Za-z0-9._-]/g, "")
    .replace(/^[^A-Za-z0-9]+/, "")
    .slice(0, 64);
}

/** The folder a clone makes: the address's last piece without `.git`. Null when it is not a plain name. */
export function repoNameFromUrl(url: string): string | null {
  const last = url.replace(/\/+$/, "").split(/[/:]/).pop() ?? "";
  const name = last.replace(/\.git$/, "");
  return REPO_NAME.test(name) ? name : null;
}

/** The line that clones into `~/repos` and steps into the new folder. Throws on an address that does not match. */
export function cloneLine(url: string): string {
  const address = url.trim();
  if (!CLONE_URL.test(address)) throw new Error("bad address");
  const name = repoNameFromUrl(address);
  return `mkdir -p ~/${REPOS_DIR} && cd ~/${REPOS_DIR} && git clone -- '${address}'${name ? ` && cd ${name}` : ""}`;
}

/** Who commits: git will not make a commit without a name and an email. */
export interface Identity {
  name: string;
  email: string;
}

/** A name for git: letters (any language), digits, space, dot, dash and underscore. No quote, so it can sit in single quotes. */
export const IDENTITY_NAME = /^[\p{L}\p{M}][\p{L}\p{M}0-9 ._-]{0,59}$/u;
export const IDENTITY_EMAIL = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;

/** The name and email in a `.gitconfig`'s `[user]` section. Null unless both are there and plain. */
export function parseGitIdentity(text: string): Identity | null {
  let inUser = false;
  let name = "";
  let email = "";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const section = /^\[\s*([A-Za-z0-9.-]+)(?:\s+"[^"]*")?\s*\]$/.exec(line);
    if (section) {
      inUser = section[1]!.toLowerCase() === "user";
      continue;
    }
    if (!inUser) continue;
    const pair = /^(name|email)\s*=\s*(.*)$/i.exec(line);
    if (!pair) continue;
    const value = pair[2]!.trim().replace(/^"(.*)"$/, "$1");
    if (pair[1]!.toLowerCase() === "name") name = value;
    else email = value;
  }
  return IDENTITY_NAME.test(name) && IDENTITY_EMAIL.test(email) ? { name, email } : null;
}

/**
 * The line that makes a repo on `main` in `~/repos/<name>` with an empty first commit. When the computer has no git identity
 * yet, the one given is saved as git's own setting first (the commit needs it). Throws on a name or identity that is not plain.
 */
export function createLine(name: string, who: Identity | "existing"): string {
  if (!REPO_NAME.test(name)) throw new Error("bad name");
  let setup = "";
  if (who !== "existing") {
    if (!IDENTITY_NAME.test(who.name) || !IDENTITY_EMAIL.test(who.email)) throw new Error("bad identity");
    setup = ` && git config --global user.name '${who.name}' && git config --global user.email '${who.email}'`;
  }
  return `mkdir -p ~/${REPOS_DIR}/${name} && cd ~/${REPOS_DIR}/${name} && git init -b main${setup} && git commit --allow-empty -m 'Initial commit'`;
}

/** Why a name and email cannot be used, in a sentence; empty when they can. */
export function whyNotIdentity(name: string, email: string): string {
  if (!IDENTITY_NAME.test(name.trim())) return "Git needs your name for the first commit: letters, digits, spaces, . - and _.";
  if (!IDENTITY_EMAIL.test(email.trim())) return "Git needs an email address for the first commit, like you@example.com.";
  return "";
}

/** Why an address cannot be used, in a sentence; empty when it can. */
export function whyNotAddress(url: string, known: readonly string[]): string {
  const address = url.trim();
  if (address === "") return "Paste the address of the repo.";
  if (!CLONE_URL.test(address)) return "Use an address like https://github.com/owner/name.git or git@github.com:owner/name.git.";
  const name = repoNameFromUrl(address);
  if (name && known.includes(name)) return `${name} is already in ~/${REPOS_DIR}.`;
  return "";
}

/**
 * A branch name for a new worktree: plain pieces joined by `/`, each starting with a letter or digit, no `..`, no `//`,
 * not ending in `/` or `.lock`, 80 long at most. Stricter than git, so it can go on a command line and into a folder name.
 */
export const BRANCH_NAME = /^(?!.*\.\.)(?!.*\/\/)(?!.*\/[^A-Za-z0-9])(?!.*\.lock$)(?!.*\/$)[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/;

/** The folder a worktree of `repo` on `branch` gets, beside the repo in `~/repos`: `<repo>--<branch, / as ->`. */
export function worktreeFolder(repo: string, branch: string): string {
  return `${repo}--${branch.replace(/\//g, "-")}`;
}

/** The line that adds a worktree on a new branch from where the repo is now, and steps into it. Throws on names that are not plain. */
export function worktreeLine(repo: string, branch: string): string {
  const folder = worktreeFolder(repo, branch);
  if (!REPO_NAME.test(repo) || !BRANCH_NAME.test(branch) || !REPO_NAME.test(folder)) throw new Error("bad name");
  return `cd ~/${REPOS_DIR}/${repo} && git worktree add -b '${branch}' ../${folder} && cd ../${folder}`;
}

/** Why a branch cannot be used for a new worktree of `repo`, in a sentence; empty when it can. */
export function whyNotBranch(branch: string, repo: string, known: readonly string[]): string {
  if (branch === "") return "Give the new branch a name.";
  if (!BRANCH_NAME.test(branch)) return "Use letters, digits, - . _ and /, each part starting with a letter or digit, with no .. in it.";
  const folder = worktreeFolder(repo, branch);
  if (!REPO_NAME.test(folder)) return "That name is too long for the worktree's folder. Use a shorter one.";
  if (known.includes(folder)) return `There is already a folder called ${folder} in ~/${REPOS_DIR}.`;
  return "";
}

/** Why a name cannot be used, in a sentence; empty when it can. */
export function whyNotName(name: string, known: readonly string[]): string {
  if (name === "") return "Give the repo a name.";
  if (!REPO_NAME.test(name)) return "Use letters, digits, - . and _, starting with a letter or digit.";
  if (known.includes(name)) return `There is already a repo called ${name} in ~/${REPOS_DIR}.`;
  return "";
}
