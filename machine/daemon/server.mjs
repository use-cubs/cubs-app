/**
 * The Cubs machine daemon: runs inside every customer machine and gives the browser its terminals.
 *
 * A terminal is a tmux session, and a connection is a tmux client in control mode attached to it (tmux-control.mjs). That is the whole persistence story: closing
 * the browser, losing the network or switching device only drops the attachment; the session and whatever runs in it
 * carry on, and the next connection to the same name lands in the same place.
 *
 * Protocol, on one port:
 *   GET  /health           200, no authentication (used by the platform's health check; reveals nothing)
 *   GET  /terminals        the terminal sessions; for each, the program in front and the ports it listens on (Bearer key)
 *   GET  /files?path=      the entries of a folder in the home folder     (Bearer key; path is relative to home)
 *   GET  /file?path=       the text of one small file in the home folder  (Bearer key)
 *   GET  /backup?scope=    the home folder as a .tar.gz, streamed (scope files or all; probe=1 only asks if one can be made) (Bearer key)
 *   GET  /agents?bins=     which agent programs are installed and whether Claude Code and Codex are signed in (Bearer key)
 *   POST /file?path=       a NEW file at that path, the request body is its bytes (none: an empty file); never over an
 *                          existing one                                    (Bearer key)
 *   POST /folder?path=     a NEW folder at that path                       (Bearer key)
 *   POST /write?path=      a file made or replaced, with any missing folders; the body is its bytes (Bearer key; for the API)
 *   POST /exec             run one command as the customer's user: { command, cwd?, timeoutSeconds?, stdin? } → its exit
 *                          code and output (Bearer key; for the API; exec.mjs)
 *   POST /rename?path=&to= a new name for a file or folder, in the same folder, never over a name that is taken (Bearer key)
 *   POST /delete?path=     remove a file, or a folder and what is in it    (Bearer key)
 *   POST /terminal-close?name=  end one terminal session and what runs in it (Bearer key)
 *   POST /keys             replace the keys sshd accepts; the body is the whole list, one public key per line (Bearer key)
 *   WS   /ssh              the bytes of one SSH connection, to and from this machine's sshd (Bearer key)
 *   ANY  /preview/<port>/<path>   a request to a dev server on this computer, at localhost:<port> (Bearer key; preview.mjs)
 *   WS   /preview/<port>/<path>   the same for an upgrade, such as a dev server's live reload (Bearer key)
 *   WS   /pty?name=&cols=&rows=   attach to a terminal, creating it    (Bearer key)
 *        client -> server: binary frame = keystrokes; text frame = JSON control ({"type":"resize"|"ping"})
 *        server -> client: binary frames of terminal output
 *
 * Everything but /health needs `Authorization: Bearer <CUBS_DAEMON_KEY>`. The key is derived per machine by the control
 * plane and handed to the machine at creation, so one machine's key opens no other machine.
 */
import http from "node:http";
import https from "node:https";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { WebSocketServer } from "ws";
import { authorized, clampSize, parseControl, safeName } from "./protocol.mjs";
import { MAX_UPLOAD_BYTES, resolveInside } from "./files.mjs";
import { MAX_EXEC_BODY, MAX_RUNNING, parseExec, runCommand } from "./exec.mjs";
import { backupArgs, backupScope } from "./backup.mjs";
import { inspectSessions } from "./sessions.mjs";
import { inspect, parseBins } from "./agents.mjs";
import { loadTls } from "./tls.mjs";
import { connect } from "node:net";
import { stat as statPath } from "node:fs/promises";
import { MAX_KEYS_BYTES, parseKeys, writeKeys } from "./ssh.mjs";
import { attachTmux } from "./tmux-control.mjs";
import { previewTarget, proxyHttp, proxyUpgrade } from "./preview.mjs";

const run = promisify(execFile);

const PORT = Number(process.env.PORT ?? 8080);
const KEY = process.env.CUBS_DAEMON_KEY ?? "";
/* A machine on the open internet (not behind a platform proxy that ends TLS) serves HTTPS itself, with a certificate it
   made for itself; the control plane keeps a copy and trusts only that one. Both files or neither. */
let TLS = null;
try {
  TLS = loadTls(process.env.CUBS_TLS_CERT ?? "", process.env.CUBS_TLS_KEY ?? "");
} catch (error) {
  console.error(`[daemon] ${error.message}`);
  process.exit(1);
}
const USER = process.env.CUBS_USER ?? "ubuntu";
const HOME = process.env.CUBS_HOME ?? `/home/${USER}`;
/* sshd reads this file (machine/sshd.conf). Root-owned, outside the home folder, so nothing in the home folder decides who gets in. */
const AUTHORIZED_KEYS = process.env.CUBS_AUTHORIZED_KEYS ?? "/etc/cubs/authorized_keys";
const SSHD_PORT = Number(process.env.CUBS_SSHD_PORT ?? 22);
const MAX_TUNNELS = 16;
const MAX_CONNECTIONS = 32;
const MAX_TERMINALS = 20;
const BACKPRESSURE_BYTES = 8 * 1024 * 1024;

if (KEY.length < 32) {
  console.error("[daemon] CUBS_DAEMON_KEY is missing or shorter than 32 characters; refusing to start without one");
  process.exit(1);
}

const ids = await run("id", ["-u", USER]).then(async (u) => ({
  uid: Number(u.stdout.trim()),
  gid: Number((await run("id", ["-g", USER])).stdout.trim()),
}));

const sessionEnv = {
  HOME,
  USER,
  LOGNAME: USER,
  SHELL: "/bin/bash",
  TERM: "xterm-256color",
  LANG: "C.UTF-8",
  PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
};

/** Run tmux as the customer's user, never as root. */
function tmux(args) {
  return run("runuser", ["-u", USER, "--", "tmux", ...args], { env: sessionEnv, timeout: 5000 });
}

async function terminals() {
  try {
    const { stdout } = await tmux(["list-sessions", "-F", "#{session_name}"]);
    return stdout.split("\n").map((line) => line.trim()).filter(Boolean);
  } catch {
    /* tmux exits non-zero when no server is running, which here just means no terminals yet. */
    return [];
  }
}

/** The shell in each terminal's active pane, for `inspectSessions`: one per terminal. */
async function activePanes() {
  try {
    const { stdout } = await tmux(["list-panes", "-a", "-F", "#{session_name}|#{window_active}|#{pane_active}|#{pane_pid}"]);
    const panes = [];
    for (const line of stdout.split(/\r?\n/)) {
      /* A terminal's name is letters, digits, `-` and `_`, so `|` cannot be part of one. */
      const [name, windowOn, paneOn, pid] = line.split("|");
      if (windowOn === "1" && paneOn === "1" && safeName(name) && /^[0-9]+$/.test(pid ?? "")) panes.push({ name, pid: Number(pid) });
    }
    return panes;
  } catch {
    return [];
  }
}

const WORKER = new URL("./files-worker.mjs", import.meta.url).pathname;

/**
 * One file operation, in a child process that is the customer's user and not root. The path travels as an argument
 * (never through a shell), and the worker refuses anything that is not a plain relative path.
 */
async function files(operation, relative) {
  try {
    const { stdout } = await run(process.execPath, [WORKER, operation, HOME, relative], {
      uid: ids.uid,
      gid: ids.gid,
      env: { PATH: sessionEnv.PATH, HOME, LANG: sessionEnv.LANG },
      timeout: operation === "media" ? 15_000 : 10_000,
      /* A 5 MB file is 6.7 MB as base64. */
      maxBuffer: operation === "media" ? 8 * 1024 * 1024 : 4 * 1024 * 1024,
    });
    return JSON.parse(stdout);
  } catch {
    return { status: 500, body: { ok: false, error: "failed", message: "Could not read that." } };
  }
}

/**
 * Make a new file or folder, in a child that is the customer's user and not root, with the bytes sent on its standard
 * input (so they never touch a command line). The input is closed after the bytes: a worker waiting for more would hang.
 */
function make(operation, relative, bytes, extra = "", limitMs = 20_000) {
  return new Promise((resolve) => {
    const failed = { status: 500, body: { ok: false, error: "failed", message: "Could not write that." } };
    let child;
    try {
      child = spawn(process.execPath, [WORKER, operation, HOME, relative, extra], {
        uid: ids.uid,
        gid: ids.gid,
        env: { PATH: sessionEnv.PATH, HOME, LANG: sessionEnv.LANG },
        stdio: ["pipe", "pipe", "ignore"],
      });
    } catch {
      return resolve(failed);
    }
    let out = "";
    child.stdout.on("data", (chunk) => {
      if (out.length < 64 * 1024) out += chunk;
    });
    const timer = setTimeout(() => child.kill("SIGKILL"), limitMs);
    child.on("error", () => {
      clearTimeout(timer);
      resolve(failed);
    });
    child.on("close", () => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(out));
      } catch {
        resolve(failed);
      }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(bytes);
  });
}

/** The request's body, whole, or null when it is over the limit (the rest is thrown away unread). */
function readBody(request, limit) {
  return new Promise((resolve) => {
    const declared = Number(request.headers["content-length"] ?? 0);
    if (Number.isFinite(declared) && declared > limit) {
      request.resume();
      return resolve(null);
    }
    const chunks = [];
    let total = 0;
    let over = false;
    request.on("data", (chunk) => {
      total += chunk.length;
      if (total > limit) over = true;
      else if (!over) chunks.push(chunk);
    });
    request.on("end", () => resolve(over ? null : Buffer.concat(chunks)));
    request.on("error", () => resolve(null));
  });
}

const json = (response, status, body) => {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
};

/* One archive at a time: it reads the whole disk. */
let backingUp = false;

/* Commands from the API running now. */
let running = 0;

/**
 * `POST /exec`. Checked in full before anything runs, so a bad request is a plain 400. Then the 200 goes out at once and a
 * space every 15 seconds while the command runs, which keeps proxies on the way from closing a quiet connection; JSON
 * allows whitespace before the value, so the caller parses the whole body as usual.
 */
async function exec(request, response) {
  if (running >= MAX_RUNNING) return json(response, 429, { ok: false, error: "busy", message: `${MAX_RUNNING} commands are already running on this computer. Wait for one to finish.` });
  const body = await readBody(request, MAX_EXEC_BODY);
  if (body === null) return json(response, 413, { ok: false, error: "too_large", message: "That request is too large." });
  const parsed = parseExec(body);
  if (parsed.error) return json(response, 400, { ok: false, error: "bad_request", message: parsed.error });

  let cwd;
  try {
    ({ real: cwd } = await resolveInside(HOME, parsed.segments));
    if (!(await statPath(cwd)).isDirectory()) return json(response, 400, { ok: false, error: "not_a_directory", message: "cwd is not a folder." });
  } catch (error) {
    if (error?.code === "not_found") return json(response, 404, { ok: false, error: "not_found", message: "There is no such folder for cwd." });
    if (error?.code === "outside") return json(response, 403, { ok: false, error: "outside", message: "cwd leads outside the home folder." });
    return json(response, 400, { ok: false, error: "bad_path", message: "cwd cannot be used." });
  }

  running += 1;
  const gone = new AbortController();
  response.on("close", () => {
    if (!response.writableFinished) gone.abort();
  });
  response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  const keepAlive = setInterval(() => response.write(" "), 15_000);
  try {
    const result = await runCommand({
      command: parsed.command,
      cwd,
      timeoutMs: parsed.timeoutMs,
      stdin: parsed.stdin,
      env: { ...sessionEnv, CUBS_API: "1" },
      uid: ids.uid,
      gid: ids.gid,
      signal: gone.signal,
    });
    response.end(JSON.stringify(result));
  } finally {
    clearInterval(keepAlive);
    running -= 1;
  }
}

const onRequest = async (request, response) => {
  const url = new URL(request.url ?? "/", "http://daemon");
  if (url.pathname === "/health") return json(response, 200, { ok: true });

  if (!authorized(request.headers.authorization, KEY)) return json(response, 401, { ok: false });

  if (url.pathname.startsWith("/preview/")) {
    /* The daemon's own port and sshd are not dev servers. */
    const target = previewTarget(request.url ?? "/", [PORT, SSHD_PORT]);
    if (!target) return json(response, 400, { ok: false, error: "bad_port", message: "That port cannot be opened." });
    return proxyHttp(request, response, target);
  }

  if (url.pathname === "/terminals" && request.method === "GET") {
    /* `terminals` stays a plain list for pages made before `details` existed. */
    const [names, panes] = await Promise.all([terminals(), activePanes()]);
    const details = await inspectSessions(panes.filter((pane) => names.includes(pane.name))).catch(() => []);
    return json(response, 200, { ok: true, terminals: names, details });
  }
  if ((url.pathname === "/files" || url.pathname === "/file" || url.pathname === "/media") && request.method === "GET") {
    const result = await files(url.pathname === "/files" ? "list" : url.pathname === "/media" ? "media" : "read", url.searchParams.get("path") ?? "");
    return json(response, result.status, result.body);
  }
  if (url.pathname === "/backup" && request.method === "GET") {
    const scope = backupScope(url.searchParams.get("scope"));
    /* A probe answers before anything is made, so the page can say why not instead of saving an error as a file. */
    if (url.searchParams.get("probe") === "1") return json(response, backingUp ? 429 : 200, backingUp ? { ok: false, error: "busy", message: "A backup is already being made. Try again when it is done." } : { ok: true });
    if (backingUp) return json(response, 429, { ok: false, error: "busy", message: "A backup is already being made. Try again when it is done." });
    backingUp = true;
    /* `nice` so a large archive does not slow the terminals on the same computer. */
    const child = spawn("nice", ["-n", "10", "tar", ...backupArgs(scope, HOME)], { uid: ids.uid, gid: ids.gid, env: { PATH: sessionEnv.PATH, HOME, LANG: sessionEnv.LANG }, stdio: ["ignore", "pipe", "ignore"] });
    let began = false;
    const begin = (first) => {
      if (began) return;
      began = true;
      response.writeHead(200, { "Content-Type": "application/gzip", "Cache-Control": "no-store" });
      if (first) response.write(first);
      child.stdout.pipe(response);
    };
    /* Nothing is sent until tar has produced something, so a tar that cannot start answers with an error and not a broken file. */
    child.stdout.once("data", begin);
    child.on("error", () => {
      backingUp = false;
      if (!began) json(response, 500, { ok: false, error: "failed", message: "Could not make the backup." });
      else response.destroy();
    });
    /* The page closing the download ends the work. */
    response.on("close", () => {
      if (child.exitCode === null) child.kill("SIGKILL");
    });
    child.on("close", () => {
      backingUp = false;
      begin();
      response.end();
    });
    return;
  }
  if (url.pathname === "/agents" && request.method === "GET") {
    const bins = parseBins(url.searchParams.get("bins"));
    if (!bins) return json(response, 400, { ok: false, error: "bad_request", message: "That list of programs is not allowed." });
    const result = await inspect(bins, { home: HOME, user: USER, env: { PATH: sessionEnv.PATH, LANG: sessionEnv.LANG, TERM: "dumb" }, spawnOptions: { uid: ids.uid, gid: ids.gid } });
    return json(response, result.ok ? 200 : 500, result);
  }
  if ((url.pathname === "/file" || url.pathname === "/folder") && request.method === "POST") {
    const body = await readBody(request, url.pathname === "/file" ? MAX_UPLOAD_BYTES : 1024);
    if (body === null) return json(response, 413, { ok: false, error: "too_large", message: "That file is too large to put here." });
    const result = await make(url.pathname === "/file" ? "write" : "mkdir", url.searchParams.get("path") ?? "", url.pathname === "/file" ? body : Buffer.alloc(0));
    return json(response, result.status, result.body);
  }
  if (url.pathname === "/exec" && request.method === "POST") return exec(request, response);
  if (url.pathname === "/write" && request.method === "POST") {
    const body = await readBody(request, MAX_UPLOAD_BYTES);
    if (body === null) return json(response, 413, { ok: false, error: "too_large", message: "That file is too large to put here." });
    const result = await make("put", url.searchParams.get("path") ?? "", body);
    return json(response, result.status, result.body);
  }
  if (url.pathname === "/terminal-close" && request.method === "POST") {
    const name = safeName(url.searchParams.get("name"));
    if (!name) return json(response, 400, { ok: false, error: "bad_request", message: "That is not a terminal name." });
    if (!(await terminals()).includes(name)) return json(response, 404, { ok: false, error: "not_found", message: "That terminal is already gone." });
    try {
      /* `=` makes tmux match the name exactly rather than as a prefix. */
      await tmux(["kill-session", "-t", `=${name}`]);
    } catch {
      return json(response, 500, { ok: false, error: "failed", message: "Could not end that terminal." });
    }
    return json(response, 200, { ok: true });
  }
  if (url.pathname === "/keys" && request.method === "POST") {
    const body = await readBody(request, MAX_KEYS_BYTES);
    const lines = body === null ? null : parseKeys(body.toString("utf8"));
    if (!lines) return json(response, 400, { ok: false, error: "bad_request", message: "That is not a list of public keys." });
    try {
      await writeKeys(AUTHORIZED_KEYS, lines);
    } catch {
      return json(response, 500, { ok: false, error: "failed", message: "Could not save the keys." });
    }
    return json(response, 200, { ok: true, keys: lines.length });
  }
  if ((url.pathname === "/rename" || url.pathname === "/delete") && request.method === "POST") {
    const body = await readBody(request, 1024);
    if (body === null) return json(response, 413, { ok: false, error: "too_large", message: "That request is too large." });
    const deleting = url.pathname === "/delete";
    const result = await make(deleting ? "delete" : "rename", url.searchParams.get("path") ?? "", Buffer.alloc(0), deleting ? "" : (url.searchParams.get("to") ?? ""), deleting ? 60_000 : 20_000);
    return json(response, result.status, result.body);
  }
  return json(response, 404, { ok: false });
};

const server = TLS ? https.createServer(TLS, onRequest) : http.createServer(onRequest);

const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
let open = 0;

let tunnels = 0;

/**
 * `WS /ssh`: the bytes of one SSH connection, carried to this machine's sshd and back. The daemon reads none of it; the
 * encryption is between the customer's ssh and sshd. sshd is reached first, so a machine whose sshd is down answers 503
 * instead of opening a socket that dies.
 */
function tunnel(request, socket, head, refuse) {
  if (tunnels >= MAX_TUNNELS) return refuse(503, "Service Unavailable");
  const sshd = connect({ host: "127.0.0.1", port: SSHD_PORT });
  sshd.once("error", () => refuse(503, "Service Unavailable"));
  sshd.once("connect", () => {
    sshd.removeAllListeners("error");
    sockets.handleUpgrade(request, socket, head, (ws) => {
      tunnels += 1;
      sshd.on("data", (chunk) => {
        if (ws.readyState !== ws.OPEN) return;
        ws.send(chunk, { binary: true });
        /* A slow client must not make the daemon hold a whole file transfer in memory. */
        if (ws.bufferedAmount > BACKPRESSURE_BYTES) {
          sshd.pause();
          const drain = setInterval(() => {
            if (ws.readyState !== ws.OPEN || ws.bufferedAmount < BACKPRESSURE_BYTES / 4) {
              clearInterval(drain);
              sshd.resume();
            }
          }, 50);
        }
      });
      ws.on("message", (data, isBinary) => {
        if (isBinary) sshd.write(data);
      });
      let ended = false;
      const end = () => {
        if (ended) return;
        ended = true;
        tunnels -= 1;
        clearInterval(heartbeat);
        sshd.destroy();
        if (ws.readyState === ws.OPEN) ws.close(1000, "ssh ended");
      };
      sshd.on("close", end);
      sshd.on("error", end);
      ws.on("close", end);
      ws.on("error", () => ws.terminate());
      const heartbeat = setInterval(() => {
        if (ws.readyState === ws.OPEN) ws.ping();
      }, 30_000);
    });
  });
}

server.on("upgrade", async (request, socket, head) => {
  const refuse = (code, text) => {
    socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  };

  const url = new URL(request.url ?? "/", "http://daemon");
  const preview = url.pathname.startsWith("/preview/");
  if (url.pathname !== "/pty" && url.pathname !== "/ssh" && !preview) return refuse(404, "Not Found");
  if (!authorized(request.headers.authorization, KEY)) return refuse(401, "Unauthorized");
  if (url.pathname === "/ssh") return tunnel(request, socket, head, refuse);
  if (preview) {
    const target = previewTarget(request.url ?? "/", [PORT, SSHD_PORT]);
    if (!target) return refuse(400, "Bad Request");
    return proxyUpgrade(request, socket, head, target);
  }

  const name = safeName(url.searchParams.get("name"));
  if (!name) return refuse(400, "Bad Request");
  if (open >= MAX_CONNECTIONS) return refuse(503, "Service Unavailable");

  const existing = await terminals();
  if (!existing.includes(name) && existing.length >= MAX_TERMINALS) return refuse(409, "Conflict");

  const cols = clampSize(url.searchParams.get("cols"), 80);
  const rows = clampSize(url.searchParams.get("rows"), 24);

  sockets.handleUpgrade(request, socket, head, (ws) => {
    open += 1;

    /* The session is made the first time its name is asked for, and attached to after that. */
    const term = attachTmux({
      spawnTmux: (args) => spawn("tmux", args, { cwd: HOME, env: sessionEnv, uid: ids.uid, gid: ids.gid, stdio: ["pipe", "pipe", "ignore"] }),
      name,
      cols,
      rows,
      onData(data) {
        if (ws.readyState !== ws.OPEN) return;
        ws.send(data, { binary: true });
        /* A slow reader must not make the daemon buffer without limit; tmux, not read, stops reading the program. */
        if (ws.bufferedAmount > BACKPRESSURE_BYTES) {
          term.pause();
          const drain = setInterval(() => {
            if (ws.readyState !== ws.OPEN || ws.bufferedAmount < BACKPRESSURE_BYTES / 4) {
              clearInterval(drain);
              term.resume();
            }
          }, 50);
        }
      },
      onExit: () => ws.close(1000, "terminal ended"),
    });

    ws.on("message", (data, isBinary) => {
      if (isBinary) {
        term.write(data);
        return;
      }
      const control = parseControl(data.toString("utf8"));
      if (!control) return;
      if (control.type === "resize") term.resize(control.cols, control.rows);
      if (control.type === "ping") ws.send(JSON.stringify({ type: "pong" }));
    });

    /* Dropping the attachment is not ending the terminal: only this tmux client goes, the session stays. */
    const detach = () => {
      open -= 1;
      term.close();
    };
    ws.on("close", detach);
    ws.on("error", () => ws.terminate());

    const heartbeat = setInterval(() => {
      if (ws.readyState === ws.OPEN) ws.ping();
    }, 30_000);
    ws.on("close", () => clearInterval(heartbeat));
  });
});

server.listen(PORT, "0.0.0.0", () => console.log(`[daemon] ${TLS ? "HTTPS" : "HTTP"} listening on ${PORT} as ${USER} (uid ${ids.uid})`));
