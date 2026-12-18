/**
 * SSH from outside, the machine's half. The control plane's SSH gateway (src/ssh-gate) checks who is connecting, then
 * sends the customer's current keys here (`POST /keys`) and opens a tunnel (`WS /ssh`) whose bytes go to this machine's own
 * sshd. sshd checks the key again, so the gateway alone can never open a shell.
 *
 * Kept free of sockets so the rules can be tested anywhere; `server.mjs` wires them to the network.
 */
import { open, rename, unlink } from "node:fs/promises";

/** The key types sshd accepts here: the ones `src/lib/billing/ssh-key.ts` lets a customer save. */
const KEY_LINE = /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp256|ecdsa-sha2-nistp384|ecdsa-sha2-nistp521|sk-ssh-ed25519@openssh\.com|sk-ecdsa-sha2-nistp256@openssh\.com) [A-Za-z0-9+/]+={0,3}( [^\r\n\0]{0,200})?$/;
/** The store's own limit per computer. */
export const MAX_KEYS = 20;
export const MAX_KEYS_BYTES = 64 * 1024;

/**
 * The body of `POST /keys` as `authorized_keys` lines, or null when any line is not a plain public key. One bad line
 * refuses the whole list: a half-written file would lock someone out or keep a removed key working. An empty body is a
 * valid answer (no keys: nobody gets in).
 */
export function parseKeys(text) {
  if (typeof text !== "string" || Buffer.byteLength(text) > MAX_KEYS_BYTES) return null;
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length > MAX_KEYS) return null;
  /* An options prefix (`command=`, `from=`, ...) is refused by the pattern, because the line must start with a key type. */
  return lines.every((line) => KEY_LINE.test(line)) ? lines : null;
}

/**
 * Replace the file sshd reads, whole or not at all: written beside it, then renamed over it, so sshd never reads half a
 * file. Owned by whoever runs the daemon (root on a machine) and 0644: sshd ignores a file others can write, and it
 * reads the file as the customer's user, so that user must be able to read it (public keys only).
 */
export async function writeKeys(path, lines) {
  const temporary = `${path}.${process.pid}.tmp`;
  const handle = await open(temporary, "w", 0o644);
  try {
    await handle.writeFile(lines.length ? `${lines.join("\n")}\n` : "");
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}
