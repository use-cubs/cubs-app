/**
 * The parts of the machine daemon that decide things, kept free of sockets and processes so they can be tested
 * anywhere. `server.mjs` wires them to the network.
 *
 * What the daemon will and will not accept is all here:
 *   - who may talk to it (a shared key, compared in constant time);
 *   - what a terminal may be called (it becomes a tmux session name, so it is a closed set of characters);
 *   - how big a terminal may be, and what a control message may say.
 */
import { createHash, timingSafeEqual } from "node:crypto";

/** A terminal name: lowercase letters, digits, hyphen and underscore, starting with a letter or digit. */
export const NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;

export function safeName(value) {
  return typeof value === "string" && NAME_PATTERN.test(value) ? value : null;
}

/** Clamp a size the client reports. A hostile or confused client cannot ask for a zero or a million-column terminal. */
export function clampSize(value, fallback) {
  /* `Number(null)` and `Number("")` are 0, which would read "nothing was sent" as "a one-column terminal". */
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n)) return fallback;
  return Math.min(500, Math.max(1, n));
}

/** A size that is a whole number of at least 1, or null. A resize that says 0 is a bad message, not a request to clamp. */
function positiveInt(value) {
  const n = typeof value === "number" ? value : NaN;
  return Number.isInteger(n) && n >= 1 ? n : null;
}

/**
 * Is this `Authorization` header the daemon's key?
 *
 * Both sides are hashed first so the comparison is over equal-length buffers, which `timingSafeEqual` requires and which
 * also means the length of the real key is not revealed by how quickly a wrong one is refused.
 */
export function authorized(header, key) {
  if (typeof key !== "string" || key.length < 32) return false;
  if (typeof header !== "string") return false;
  const match = /^Bearer (.+)$/.exec(header);
  if (!match) return false;
  const given = createHash("sha256").update(match[1]).digest();
  const wanted = createHash("sha256").update(key).digest();
  return timingSafeEqual(given, wanted);
}

/**
 * A control message from the client, as text. Input from the keyboard travels as binary frames and is never parsed, so
 * what a person types can never be mistaken for a command.
 */
export function parseControl(text) {
  let message;
  try {
    message = JSON.parse(text);
  } catch {
    return null;
  }
  if (!message || typeof message !== "object") return null;
  if (message.type === "resize") {
    const cols = positiveInt(message.cols);
    const rows = positiveInt(message.rows);
    if (cols === null || rows === null) return null;
    return { type: "resize", cols: Math.min(500, cols), rows: Math.min(500, rows) };
  }
  if (message.type === "ping") return { type: "ping" };
  return null;
}
