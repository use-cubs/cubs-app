/**
 * Running one command for the API (`POST /exec`), the way an agent runs one in a terminal, and handing back what it said.
 *
 * The command runs in `bash -lc` as the customer's user, never as root, in a folder inside the home folder. It gets no
 * terminal and its standard input is closed unless the request brings one, so a command that waits for an answer ends
 * at once instead of hanging until the deadline.
 *
 * **Deadline.** At the deadline the whole process group gets SIGTERM, and SIGKILL two seconds later, so a command that
 * started children does not leave them running. The answer says it was stopped.
 *
 * **Background work survives.** The answer comes when the shell exits, not when every process it started has closed its
 * output: `nohup npm run dev > dev.log 2>&1 &` returns at once and the dev server keeps running. A background process
 * that still writes to the command's own output loses it after the answer, so the docs say to send it to a file.
 *
 * **Output.** Each stream keeps its last `MAX_OUTPUT_BYTES`: when a build prints thousands of lines, the end, where the
 * error is, is the part worth reading. The answer says when the start was cut.
 *
 * Kept free of sockets so it can be tested anywhere; `server.mjs` does the HTTP.
 */
import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { cleanRelative } from "./files.mjs";

/** Whether a path, already resolved inside the home folder, is a folder. Kept here so server.mjs never imports node:fs. */
export async function isFolder(real) {
  return (await stat(real)).isDirectory();
}

export const MAX_COMMAND_BYTES = 16 * 1024;
export const MAX_STDIN_BYTES = 1024 * 1024;
export const MAX_OUTPUT_BYTES = 256 * 1024;
export const DEFAULT_TIMEOUT_SECONDS = 120;
export const MAX_TIMEOUT_SECONDS = 300;
/** Commands running at once on one computer. */
export const MAX_RUNNING = 8;
/** The largest request body: the command, standard input as JSON-escaped text, and the rest. */
export const MAX_EXEC_BODY = MAX_COMMAND_BYTES + MAX_STDIN_BYTES * 2 + 4096;

/** The request, checked. `{ error }` says what is wrong with it. */
export function parseExec(body) {
  let value;
  try {
    value = JSON.parse(body.toString("utf8"));
  } catch {
    return { error: "The body must be JSON." };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { error: "The body must be a JSON object." };

  const { command, cwd = "", timeoutSeconds = DEFAULT_TIMEOUT_SECONDS, stdin = null } = value;
  if (typeof command !== "string" || command.trim() === "") return { error: "command is required." };
  if (Buffer.byteLength(command, "utf8") > MAX_COMMAND_BYTES) return { error: `command is over ${MAX_COMMAND_BYTES / 1024} KB.` };
  if (command.includes("\0")) return { error: "command contains a NUL byte." };

  const segments = cleanRelative(cwd);
  if (segments === null) return { error: "cwd must be a folder inside the home folder, as a relative path." };

  if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > MAX_TIMEOUT_SECONDS) {
    return { error: `timeoutSeconds must be a whole number from 1 to ${MAX_TIMEOUT_SECONDS}.` };
  }
  if (stdin !== null && typeof stdin !== "string") return { error: "stdin must be text." };
  const input = stdin === null ? null : Buffer.from(stdin, "utf8");
  if (input && input.length > MAX_STDIN_BYTES) return { error: `stdin is over ${MAX_STDIN_BYTES / 1024 / 1024} MB.` };

  return { command, segments, timeoutMs: timeoutSeconds * 1000, stdin: input };
}

/** The last `limit` bytes of a stream, and how many there were in all. */
export class Tail {
  constructor(limit = MAX_OUTPUT_BYTES) {
    this.limit = limit;
    this.chunks = [];
    this.kept = 0;
    this.total = 0;
  }

  push(chunk) {
    this.total += chunk.length;
    this.chunks.push(chunk);
    this.kept += chunk.length;
    while (this.kept - this.chunks[0].length >= this.limit) this.kept -= this.chunks.shift().length;
  }

  /** The text, cut at a character boundary rather than through the middle of one. */
  text() {
    let bytes = Buffer.concat(this.chunks);
    if (bytes.length > this.limit) {
      bytes = bytes.subarray(bytes.length - this.limit);
      let start = 0;
      /* Skip continuation bytes (10xxxxxx) so the text starts on a whole character. */
      while (start < 4 && start < bytes.length && (bytes[start] & 0xc0) === 0x80) start += 1;
      bytes = bytes.subarray(start);
    }
    return bytes.toString("utf8");
  }

  get truncated() {
    return this.total > this.limit;
  }
}

/**
 * Runs the command. Resolves with what an API caller is told; never rejects. `signal` aborts it, which the server uses
 * when the caller goes away.
 */
export function runCommand({ command, cwd, timeoutMs, stdin, env, uid, gid, signal }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const stdout = new Tail();
    const stderr = new Tail();
    let timedOut = false;
    let settled = false;

    let child;
    try {
      child = spawn("bash", ["-lc", command], {
        cwd,
        env,
        uid,
        gid,
        detached: true,
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch {
      return resolve({ ok: false, error: "failed", message: "The command could not be started." });
    }

    const killGroup = (sig) => {
      try {
        process.kill(-child.pid, sig);
      } catch {
        /* Already gone. */
      }
    };
    const stop = () => {
      killGroup("SIGTERM");
      setTimeout(() => killGroup("SIGKILL"), 2000).unref();
    };

    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, timeoutMs);
    signal?.addEventListener("abort", stop, { once: true });

    child.stdout.on("data", (chunk) => stdout.push(chunk));
    child.stderr.on("data", (chunk) => stderr.push(chunk));
    child.stdin.on("error", () => {});
    child.stdin.end(stdin ?? undefined);

    const finish = (exitCode, exitSignal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      child.stdout.destroy();
      child.stderr.destroy();
      resolve({
        ok: true,
        exitCode,
        signal: exitSignal,
        timedOut,
        durationMs: Date.now() - started,
        stdout: stdout.text(),
        stderr: stderr.text(),
        stdoutTruncated: stdout.truncated,
        stderrTruncated: stderr.truncated,
      });
    };
    child.on("error", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, error: "failed", message: "The command could not be started." });
    });
    /* `close` waits for every holder of the output pipes; `exit` is the shell itself. A moment after `exit` is enough for
       what the shell wrote to arrive, and then the answer goes without waiting for anything it left in the background. */
    child.on("close", (code, exitSignal) => finish(code, exitSignal));
    child.on("exit", (code, exitSignal) => setTimeout(() => finish(code, exitSignal), 300).unref());
  });
}
