/**
 * The machine's own TLS files, read once at start.
 *
 * Its own module so that `server.mjs` never imports the file system: a test proves the server changes nothing on disk
 * itself, and that stays true. This file only reads, and only the two paths it is given.
 */
import { readFileSync } from "node:fs";

/** `{ cert, key }` for `https.createServer`, or null when neither path is set. Both or neither: one alone is a mistake. */
export function loadTls(certPath, keyPath) {
  if (!certPath && !keyPath) return null;
  if (!certPath || !keyPath) throw new Error("CUBS_TLS_CERT and CUBS_TLS_KEY must be set together");
  return { cert: readFileSync(certPath), key: readFileSync(keyPath), minVersion: "TLSv1.2" };
}
