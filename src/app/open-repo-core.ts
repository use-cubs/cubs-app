/**
 * Open in Cubs: a link anyone can put in a README (`/open/?repo=github.com/owner/name`) that clones that repo onto the
 * visitor's own Cubs computer. These are the plain functions behind it, with no page and no imports beyond repos-core,
 * so a test can run them as they are.
 *
 * A link comes from a stranger, so it is read narrowly: only a public https address on one of a few code hosts, only
 * the owner and repo part of its path (anything after, like `/tree/main`, is dropped), each piece plain letters, digits,
 * dot, dash and underscore. What passes is then checked again by repos-core's CLONE_URL and cloned by its cloneLine,
 * the same line Add Repo uses. Nothing runs until the signed-in person presses Clone in the app.
 */
import { CLONE_URL, cloneLine, repoNameFromUrl } from "./repos-core.ts";

/** Code hosts a link may point at. Each serves public repos over https without signing in. */
export const OPEN_HOSTS = ["github.com", "gitlab.com", "codeberg.org", "bitbucket.org"] as const;

/** One piece of a repo path. */
const PIECE = /^[A-Za-z0-9_.-]{1,100}$/;

export interface RepoLink {
  /** The https address that is cloned, e.g. `https://github.com/owner/name`. */
  url: string;
  host: string;
  /** `owner/name`, or `group/sub/name` on GitLab. */
  path: string;
  /** The folder the clone makes under ~/repos. */
  name: string;
}

/**
 * The repo a link points at, or null when it is not one Cubs will clone. Takes `github.com/o/r`, `https://github.com/o/r`,
 * `https://github.com/o/r.git` or `https://github.com/o/r/tree/main/src`; the scheme is always made https.
 */
export function parseRepoLink(raw: string | null | undefined): RepoLink | null {
  if (typeof raw !== "string") return null;
  let text = raw.trim();
  if (text === "" || text.length > 300 || /[\s'"`\\$;|&<>]/.test(text)) return null;
  if (!/^[a-z]+:\/\//i.test(text)) text = `https://${text}`;
  let address: URL;
  try {
    address = new URL(text);
  } catch {
    return null;
  }
  if (address.protocol !== "https:" && address.protocol !== "http:") return null;
  if (address.username || address.password || address.port) return null;
  const host = address.hostname.toLowerCase().replace(/^www\./, "");
  if (!(OPEN_HOSTS as readonly string[]).includes(host)) return null;
  let pieces = address.pathname.split("/").filter((piece) => piece !== "");
  if (host === "gitlab.com") {
    /* GitLab groups can nest; its own pages start after a `-` piece. */
    const cut = pieces.indexOf("-");
    if (cut !== -1) pieces = pieces.slice(0, cut);
    if (pieces.length > 4) return null;
  } else {
    pieces = pieces.slice(0, 2);
  }
  if (pieces.length < 2) return null;
  pieces[pieces.length - 1] = pieces[pieces.length - 1]!.replace(/\.git$/, "");
  if (!pieces.every((piece) => PIECE.test(piece) && piece !== "." && piece !== ".." && !piece.startsWith("-"))) return null;
  const path = pieces.join("/");
  const url = `https://${host}/${path}`;
  const name = repoNameFromUrl(url);
  if (!CLONE_URL.test(url) || !name) return null;
  return { url, host, path, name };
}

/** The line typed into a new terminal on the computer: repos-core's clone line for the checked address. */
export function openCloneLine(link: RepoLink): string {
  return cloneLine(link.url);
}

/** The /open/ link for a repo, with the address written short (`github.com/o/r`) so it reads well in a README. */
export function openUrl(origin: string, link: RepoLink): string {
  return `${origin.replace(/\/+$/, "")}/open/?repo=${link.host}/${link.path}`;
}

/** Badge snippets for a README: Markdown and HTML, both pointing at /open/ with the badge image from the site. */
export function badgeSnippets(origin: string, link: RepoLink): { markdown: string; html: string } {
  const base = origin.replace(/\/+$/, "");
  const href = openUrl(base, link);
  const img = `${base}/badge/open-in-cubs.svg`;
  return {
    markdown: `[![Open in Cubs](${img})](${href})`,
    html: `<a href="${href}"><img src="${img}" alt="Open in Cubs" height="28"></a>`,
  };
}

/** Where a link waits in this browser while its visitor signs in, and how long it is kept. */
export const PENDING_KEY = "cubs-open-repo";
export const PENDING_MS = 30 * 60_000;

/** A pending link saved before sign-in, if it is still fresh and still a repo Cubs will clone. */
export function readPending(stored: string | null, now: number): RepoLink | null {
  if (!stored) return null;
  try {
    const value = JSON.parse(stored) as { repo?: unknown; at?: unknown };
    if (typeof value.at !== "number" || now - value.at > PENDING_MS || now < value.at - 60_000) return null;
    return parseRepoLink(typeof value.repo === "string" ? value.repo : null);
  } catch {
    return null;
  }
}
