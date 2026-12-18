/**
 * Port preview, the machine's half: a dev server on this computer, reached from the customer's browser.
 *
 *   ANY /preview/<port>/<path>   (Bearer key) the request, sent on to http://localhost:<port>/<path>
 *   WS  /preview/<port>/<path>   (Bearer key) the same for an upgrade (a dev server's live reload), carried as raw bytes
 *
 * The relay decides who may (only the computer's owner, on a host of its own per port). This side makes the request look
 * local, because dev servers trust localhost and refuse other hosts: Vite answers "Blocked request" to an unknown Host, and
 * Next.js refuses cross-origin dev requests. Host, and Origin and Referer when they are the preview's own address, become
 * `localhost:<port>`; a redirect to localhost goes back out as the preview's address.
 *
 * The daemon's own Authorization header is the relay's key, so the page's own Authorization travels in
 * `x-cubs-preview-authorization` and is put back here.
 */
import http from "node:http";
import { connect } from "node:net";

/** Headers that describe one connection, not the request: never copied to the next hop. */
const HOP = new Set(["connection", "keep-alive", "proxy-connection", "transfer-encoding", "te", "trailer", "upgrade", "proxy-authorization", "proxy-authenticate"]);
/** What the relay adds for this daemon, removed before the dev server sees the request. */
const OURS = new Set(["authorization", "x-cubs-preview-origin", "x-cubs-preview-authorization", "fly-force-instance-id"]);

/** The port and the path to ask it for, or null when the path is not a preview or the port is one of the machine's own. */
export function previewTarget(rawUrl, blockedPorts = []) {
  const at = rawUrl.indexOf("?");
  const pathname = at === -1 ? rawUrl : rawUrl.slice(0, at);
  const match = /^\/preview\/([0-9]{1,5})(\/[^]*)?$/.exec(pathname);
  if (!match) return null;
  const port = Number(match[1]);
  if (port < 1 || port > 65535 || blockedPorts.includes(port)) return null;
  return { port, path: `${match[2] ?? "/"}${at === -1 ? "" : rawUrl.slice(at)}` };
}

/** The preview's public origin, as the relay sent it: `https://<label>.<domain>` and nothing else. */
function previewOrigin(headers) {
  const value = headers["x-cubs-preview-origin"];
  return typeof value === "string" && /^https:\/\/[a-z0-9.-]+$/.test(value) ? value : null;
}

/** The headers the dev server sees. An upgrade keeps its connection headers: they are what asks for the upgrade. */
export function localHeaders(incoming, port, upgrade = false) {
  const origin = previewOrigin(incoming);
  const local = `localhost:${port}`;
  const out = {};
  for (const [name, value] of Object.entries(incoming)) {
    const lower = name.toLowerCase();
    if (OURS.has(lower) || lower === "host") continue;
    if (!upgrade && HOP.has(lower)) continue;
    out[lower] = value;
  }
  out.host = local;
  const theirs = incoming["x-cubs-preview-authorization"];
  if (typeof theirs === "string" && theirs) out.authorization = theirs;
  if (origin) {
    if (out.origin === origin) out.origin = `http://${local}`;
    if (typeof out.referer === "string" && (out.referer === origin || out.referer.startsWith(`${origin}/`))) out.referer = `http://${local}${out.referer.slice(origin.length)}`;
  }
  return out;
}

/** A redirect the dev server made to itself, pointed at the preview's address instead. */
export function publicLocation(value, port, origin) {
  if (!origin || typeof value !== "string") return value;
  for (const local of [`http://localhost:${port}`, `http://127.0.0.1:${port}`, `http://0.0.0.0:${port}`, `http://[::1]:${port}`]) {
    if (value === local || value.startsWith(`${local}/`) || value.startsWith(`${local}?`)) return `${origin}${value.slice(local.length) || "/"}`;
  }
  return value;
}

/* A dev server may listen on IPv4 or only on IPv6 (Node resolves `localhost` to ::1 first on some systems). */
const ADDRESSES = ["127.0.0.1", "::1"];

function closedPage(response, port) {
  const body = JSON.stringify({ ok: false, error: "port_closed", message: `Nothing is answering on port ${port} on this computer.` });
  response.writeHead(502, { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Cubs-Preview": "closed" });
  response.end(body);
}

/** One HTTP request to the dev server, both bodies streamed. */
export function proxyHttp(request, response, target) {
  const origin = previewOrigin(request.headers);
  const headers = localHeaders(request.headers, target.port);
  const attempt = (index) => {
    const outgoing = http.request({ host: ADDRESSES[index], port: target.port, method: request.method, path: target.path, headers, timeout: 300_000, agent: false }, (answer) => {
      const back = {};
      for (const [name, value] of Object.entries(answer.headers)) {
        if (HOP.has(name)) continue;
        back[name] = name === "location" ? publicLocation(value, target.port, origin) : value;
      }
      back["x-cubs-preview"] = "1";
      response.writeHead(answer.statusCode ?? 502, back);
      answer.pipe(response);
      answer.on("error", () => response.destroy());
    });
    outgoing.on("timeout", () => outgoing.destroy(new Error("timeout")));
    outgoing.on("error", (error) => {
      if (response.headersSent) return response.destroy();
      if (error.code === "ECONNREFUSED" && index + 1 < ADDRESSES.length) return attempt(index + 1);
      closedPage(response, target.port);
    });
    /* The body is piped once a socket accepted it; a retry on the second address can only follow a refusal, before any byte was sent. */
    outgoing.on("socket", (socket) => socket.once("connect", () => request.pipe(outgoing)));
    request.on("aborted", () => outgoing.destroy());
  };
  attempt(0);
}

/** An upgrade, carried as bytes in both directions once the dev server accepts the connection. */
export function proxyUpgrade(request, socket, head, target) {
  const headers = localHeaders(request.headers, target.port, true);
  const lines = [`${request.method} ${target.path} HTTP/1.1`];
  for (const [name, value] of Object.entries(headers)) {
    for (const one of Array.isArray(value) ? value : [value]) {
      if (/[\r\n]/.test(String(one))) continue;
      lines.push(`${name}: ${one}`);
    }
  }
  const attempt = (index) => {
    const local = connect({ host: ADDRESSES[index], port: target.port });
    local.once("error", (error) => {
      if (error.code === "ECONNREFUSED" && index + 1 < ADDRESSES.length) return attempt(index + 1);
      socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nX-Cubs-Preview: closed\r\nContent-Length: 0\r\n\r\n");
    });
    local.once("connect", () => {
      local.removeAllListeners("error");
      local.write(`${lines.join("\r\n")}\r\n\r\n`);
      if (head?.length) local.write(head);
      local.pipe(socket);
      socket.pipe(local);
      const end = () => {
        local.destroy();
        socket.destroy();
      };
      local.on("error", end);
      socket.on("error", end);
      local.on("close", end);
      socket.on("close", end);
    });
  };
  attempt(0);
}
