/**
 * Where the page reaches a computer's terminals and files.
 *
 * The website is asked once (`POST /api/machines/<id>/relay`) and answers either "here" (this host's `/term/...`, with the
 * session cookie) or the edge relay that runs beside the machines plus a short-lived ticket for this one computer. The
 * answer is kept for less time than the ticket lives, so every address handed out still opens. Anything unexpected falls
 * back to "here", which then says what is wrong in the words the page already shows.
 */

interface Route {
  /** `https://edge.example`, or "" for this host. */
  base: string;
  ticket: string;
  until: number;
}

/** Shorter than the ticket's own two minutes, so an address handed out near the end still has time to open. */
const KEEP_MS = 60_000;
const routes = new Map<string, Promise<Route>>();

/* Kept only briefly: "here" is also the answer for a computer that is paused, and it may be resumed in a moment. */
const here = (): Route => ({ base: "", ticket: "", until: Date.now() + 5_000 });

async function ask(computerId: string): Promise<Route> {
  try {
    /* A JSON body on purpose: Astro refuses a POST with no content type as a cross-site form, and the page would then fall
       back to this host without a word. */
    const response = await fetch(`/api/machines/${encodeURIComponent(computerId)}/relay`, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    const body = (await response.json().catch(() => null)) as { ok?: boolean; data?: { base?: unknown; ticket?: unknown } } | null;
    const base = body?.ok ? body.data?.base : null;
    const ticket = body?.ok ? body.data?.ticket : null;
    if (typeof base === "string" && /^https:\/\/[a-z0-9.-]+$/i.test(base) && typeof ticket === "string" && ticket) {
      return { base, ticket, until: Date.now() + KEEP_MS };
    }
  } catch {
    /* fall through to this host */
  }
  return here();
}

function route(computerId: string): Promise<Route> {
  const cached = routes.get(computerId);
  if (cached) {
    return cached.then((known) => {
      if (known.until > Date.now()) return known;
      routes.delete(computerId);
      return route(computerId);
    });
  }
  const pending = ask(computerId);
  routes.set(computerId, pending);
  return pending;
}

/** Forget what the website said, so the next address is asked for again (a computer was resumed, or a connection failed). */
export function forgetRoute(computerId: string): void {
  routes.delete(computerId);
}

/** `rest` is what follows the computer in the path, such as `/files?path=src` or `/terminals`. */
export async function relayHttp(computerId: string, rest: string): Promise<string> {
  const known = await route(computerId);
  const path = `/term/${encodeURIComponent(computerId)}${rest}`;
  if (!known.base) return path;
  return `${known.base}${path}${rest.includes("?") ? "&" : "?"}t=${encodeURIComponent(known.ticket)}`;
}

/** The terminal socket's address. */
export async function relaySocket(computerId: string, name: string, cols: number, rows: number): Promise<string> {
  const known = await route(computerId);
  const query = `?name=${encodeURIComponent(name)}&cols=${cols}&rows=${rows}`;
  if (!known.base) {
    const scheme = location.protocol === "https:" ? "wss" : "ws";
    return `${scheme}://${location.host}/term/${encodeURIComponent(computerId)}${query}`;
  }
  return `${known.base.replace(/^https:/i, "wss:")}/term/${encodeURIComponent(computerId)}${query}&t=${encodeURIComponent(known.ticket)}`;
}
