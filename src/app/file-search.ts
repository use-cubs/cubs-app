/**
 * Finding a file or folder by name in the Files pane.
 *
 * The computer only lists one folder at a time, and that is enough: the page walks down from the folder the tree starts
 * at, nearest folders first, and shows what fits as it goes. So search works on every computer that can show files,
 * with no update to it. The walk has limits, because a home folder can hold a hundred thousand folders, and it says when it
 * reached one.
 */
export interface FoundEntry {
  name: string;
  kind: "dir" | "file" | "link" | "other";
  size: number | null;
  modified: number;
}

export interface Hit {
  entry: FoundEntry;
  path: string;
}

export interface Listing {
  entries: FoundEntry[];
  truncated: boolean;
}

/** Folders read in one search, how many at once, and how many results are kept. */
export const SEARCH_FOLDERS = 400;
export const SEARCH_AT_ONCE = 4;
export const SEARCH_HITS = 200;

/** Folders that other programs fill. They are found by name, but not looked inside unless the tree starts in one. */
export const SKIP_INSIDE: ReadonlySet<string> = new Set(["node_modules", ".git", ".cache", ".npm", ".venv", "venv", "__pycache__", ".next", "target"]);

const wordsOf = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean);

/**
 * How well a path fits: lower is better, null is no. Every word must be in the name, in any order; a query with a slash
 * is looked for in the whole path.
 */
export function rankOf(path: string, query: string): number | null {
  const words = wordsOf(query);
  if (words.length === 0) return null;
  const full = path.toLowerCase();
  const name = full.slice(full.lastIndexOf("/") + 1);
  const inPath = query.includes("/");
  if (!words.every((word) => (inPath ? full : name).includes(word))) return null;
  if (name === words[0] && words.length === 1) return 0;
  if (name.startsWith(words[0]!)) return 1;
  return 2;
}

/** Best first, then the nearest folder, then by name. */
export function sortHits(hits: readonly Hit[], query: string): Hit[] {
  const depth = (path: string) => path.split("/").length;
  return [...hits].sort((a, b) => (rankOf(a.path, query) ?? 9) - (rankOf(b.path, query) ?? 9) || depth(a.path) - depth(b.path) || a.path.localeCompare(b.path));
}

export interface SearchEnd {
  hits: Hit[];
  folders: number;
  /** Why it did not look everywhere: too many folders, too many results, or a folder too long to list whole. */
  limit: "folders" | "hits" | "long" | null;
  /** Folders that could not be read, which are passed over. */
  unread: number;
  /** What ended the search early: the caller's own reason from `list`. */
  stopped: string | null;
}

export interface SearchOptions {
  root: string;
  query: string;
  hidden: boolean;
  /** One folder's entries; null when just this one cannot be read; a string when none can be, said to the person. */
  list: (path: string) => Promise<Listing | null | string>;
  /** Called after each folder. */
  progress?: (hits: readonly Hit[], folders: number) => void;
  /** True once the person typed something else or left. */
  cancelled: () => boolean;
}

export async function searchTree(options: SearchOptions): Promise<SearchEnd> {
  const { root, query, hidden, list, progress, cancelled } = options;
  const end: SearchEnd = { hits: [], folders: 0, limit: null, unread: 0, stopped: null };
  let level = [root];
  while (level.length > 0 && !end.stopped && end.limit !== "hits" && !cancelled()) {
    const below: string[] = [];
    for (let at = 0; at < level.length && !end.stopped && end.limit !== "hits" && !cancelled(); at += SEARCH_AT_ONCE) {
      const room = SEARCH_FOLDERS - end.folders;
      if (room <= 0) {
        end.limit = "folders";
        return end;
      }
      const batch = level.slice(at, at + Math.min(SEARCH_AT_ONCE, room));
      const listings = await Promise.all(batch.map((path) => list(path)));
      if (cancelled()) return end;
      for (const [index, found] of listings.entries()) {
        if (typeof found === "string") {
          end.stopped = found;
          break;
        }
        end.folders += 1;
        if (!found) {
          end.unread += 1;
          continue;
        }
        if (found.truncated) end.limit ??= "long";
        for (const entry of found.entries) {
          if (!hidden && entry.name.startsWith(".")) continue;
          const path = batch[index] ? `${batch[index]}/${entry.name}` : entry.name;
          if (rankOf(path, query) !== null) {
            if (end.hits.length >= SEARCH_HITS) {
              end.limit = "hits";
              break;
            }
            end.hits.push({ entry, path });
          }
          if (entry.kind === "dir" && !SKIP_INSIDE.has(entry.name)) below.push(path);
        }
      }
      progress?.(end.hits, end.folders);
      if (batch.length < SEARCH_AT_ONCE && at + batch.length < level.length) {
        end.limit = "folders";
        return end;
      }
    }
    level = below;
  }
  return end;
}

/** The line under the results. */
export function searchLine(end: SearchEnd, query: string): string {
  const count = end.hits.length;
  const folders = `${end.folders} ${end.folders === 1 ? "folder" : "folders"}`;
  const head = count === 0 ? `Nothing named "${query.trim()}" in ${folders}.` : `${count} found in ${folders}.`;
  if (end.stopped) return `${head} The search stopped early: ${end.stopped}`;
  if (end.limit === "hits") return `Showing the first ${count}. Type more to narrow it down.`;
  if (end.limit === "folders") return `${head} There are more folders. Open one as root to search inside it.`;
  if (end.limit === "long") return `${head} A folder with over 1,000 entries was searched only in part.`;
  if (end.unread > 0) return `${head} ${end.unread} could not be read.`;
  return head;
}
