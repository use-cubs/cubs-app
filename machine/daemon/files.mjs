/**
 * What the file browser may look at, and how it looks. Kept free of sockets so it can be tested anywhere; `server.mjs`
 * runs these functions in a child process that has already become the customer's user (`files-worker.mjs`), so the
 * kernel, not this file, is what decides which files that person can read.
 *
 * The rules this file does own:
 *   - a path is *relative to the home folder* and never absolute: there is no way to ask for `/etc`;
 *   - `..`, an empty segment, a NUL byte and an over-long path are refused before the disk is touched;
 *   - after that the real path (symlinks followed) must still be inside the real home folder, so a link in the home
 *     folder that points elsewhere is shown as a link and is not followed;
 *   - a listing is capped, and a file is shown only if it is small and looks like text.
 *
 * Making things (a new file, an upload, a new folder) follows the same rules and two more: a new thing is made only where
 * nothing of that name exists (never overwritten, never replaced), and only in a folder that is really inside the home
 * folder. Renaming (in the same folder, never over a name that is taken) and deleting follow the same path rules; there is
 * no edit, no move to another folder, and the home folder itself can be neither renamed nor deleted.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export const MAX_PATH_LENGTH = 1024;
export const MAX_ENTRIES = 1000;
/** The largest file shown in the page. Bigger ones are listed, not opened. */
export const MAX_FILE_BYTES = 256 * 1024;

/** The most one upload may be. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
/** The longest name a file system takes, in bytes. */
export const MAX_NAME_BYTES = 255;

export class FileError extends Error {
  /** `code` is one of: bad_path, not_found, not_a_directory, not_a_file, too_large, binary, outside, denied, exists. */
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/**
 * A relative path from the browser, as a clean list of segments. `""` is the home folder itself.
 * Returns null for anything that is not a plain relative path.
 */
export function cleanRelative(value) {
  if (value === null || value === undefined) return [];
  if (typeof value !== "string") return null;
  if (value.length > MAX_PATH_LENGTH) return null;
  if (value.includes("\0") || value.includes("\\")) return null;
  if (value.startsWith("/")) return null;
  const trimmed = value.replace(/\/+$/, "");
  if (trimmed === "") return [];
  const segments = trimmed.split("/");
  for (const segment of segments) {
    if (segment === "" || segment === "." || segment === "..") return null;
  }
  return segments;
}

/** True when `child` is `parent` or inside it. Both are already absolute and real. */
function inside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export async function resolveInside(home, segments) {
  const realHome = await fs.realpath(home);
  const wanted = path.join(realHome, ...segments);
  let real;
  try {
    real = await fs.realpath(wanted);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") throw new FileError("not_found", "No such file or folder.");
    if (error.code === "EACCES") throw new FileError("denied", "That is not readable.");
    throw error;
  }
  if (!inside(realHome, real)) throw new FileError("outside", "That link leads outside the home folder.");
  return { realHome, real };
}

function kindOf(stat, isLink) {
  if (isLink) return "link";
  if (stat.isDirectory()) return "dir";
  if (stat.isFile()) return "file";
  return "other";
}

/** Folders first, then files, each alphabetically without regard to case. */
export function sortEntries(entries) {
  const rank = (entry) => (entry.kind === "dir" ? 0 : 1);
  return [...entries].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || (a.name < b.name ? -1 : 1));
}

/** The entries of a folder inside the home folder. */
export async function listDirectory(home, relative) {
  const segments = cleanRelative(relative);
  if (segments === null) throw new FileError("bad_path", "That path is not allowed.");
  const { realHome, real } = await resolveInside(home, segments);
  const stat = await fs.stat(real);
  if (!stat.isDirectory()) throw new FileError("not_a_directory", "That is not a folder.");

  let names;
  try {
    names = await fs.readdir(real);
  } catch (error) {
    if (error.code === "EACCES") throw new FileError("denied", "That folder is not readable.");
    throw error;
  }

  const truncated = names.length > MAX_ENTRIES;
  const entries = [];
  for (const name of names.slice(0, MAX_ENTRIES)) {
    try {
      const link = await fs.lstat(path.join(real, name));
      const isLink = link.isSymbolicLink();
      let kind = kindOf(link, isLink);
      let size = link.isFile() ? link.size : null;
      if (isLink) {
        /* A link is followed only to say what it points at, and only when the target stays inside the home folder. */
        try {
          const target = await fs.realpath(path.join(real, name));
          if (inside(realHome, target)) {
            const targetStat = await fs.stat(target);
            kind = targetStat.isDirectory() ? "dir" : targetStat.isFile() ? "file" : "link";
            size = targetStat.isFile() ? targetStat.size : null;
          }
        } catch {
          /* a dangling link stays a link */
        }
      }
      entries.push({ name, kind, size, modified: Math.floor(link.mtimeMs / 1000) });
    } catch {
      /* gone between readdir and lstat */
    }
  }
  return { path: segments.join("/"), entries: sortEntries(entries), truncated };
}

/**
 * Does this look like text? A NUL byte, or bytes that are not valid UTF-8, say no. The whole file is checked and a
 * file over the size limit is refused before this runs, so there is no cut character to forgive at the end.
 */
export function looksLikeText(buffer) {
  if (buffer.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

/** The text of one small file inside the home folder. */
export async function readTextFile(home, relative) {
  const segments = cleanRelative(relative);
  if (segments === null || segments.length === 0) throw new FileError("bad_path", "That path is not allowed.");
  const { real } = await resolveInside(home, segments);
  const stat = await fs.stat(real);
  if (!stat.isFile()) throw new FileError("not_a_file", "That is not a file.");
  if (stat.size > MAX_FILE_BYTES) throw new FileError("too_large", "That file is too large to show here.");

  let handle;
  try {
    handle = await fs.open(real, "r");
  } catch (error) {
    if (error.code === "EACCES") throw new FileError("denied", "That file is not readable.");
    throw error;
  }
  try {
    /* Read at most one byte over the limit, so a file that grew since `stat` is still refused. */
    const buffer = Buffer.alloc(MAX_FILE_BYTES + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > MAX_FILE_BYTES) throw new FileError("too_large", "That file is too large to show here.");
    const content = buffer.subarray(0, bytesRead);
    if (!looksLikeText(content)) throw new FileError("binary", "That file is not text.");
    return { path: segments.join("/"), size: bytesRead, text: content.toString("utf8") };
  } finally {
    await handle.close();
  }
}

/** The largest file `readMedia` hands over: the same as the largest upload, so what can go in can be seen and downloaded. */
export const MAX_MEDIA_BYTES = MAX_UPLOAD_BYTES;

/** What a file is by its first bytes, for the kinds the page can show or name. Null when none matches. */
export function sniffMedia(buffer) {
  const starts = (...bytes) => bytes.every((byte, at) => buffer[at] === byte);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { kind: "image", mime: "image/png" };
  if (starts(0xff, 0xd8, 0xff)) return { kind: "image", mime: "image/jpeg" };
  if (starts(0x47, 0x49, 0x46, 0x38) && (buffer[4] === 0x37 || buffer[4] === 0x39) && buffer[5] === 0x61) return { kind: "image", mime: "image/gif" };
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString("latin1") === "RIFF" && buffer.subarray(8, 12).toString("latin1") === "WEBP") return { kind: "image", mime: "image/webp" };
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString("latin1") === "ftyp" && /^(avif|avis)$/.test(buffer.subarray(8, 12).toString("latin1"))) return { kind: "image", mime: "image/avif" };
  if (starts(0x42, 0x4d) && buffer.length > 14) return { kind: "image", mime: "image/bmp" };
  if (starts(0x00, 0x00, 0x01, 0x00)) return { kind: "image", mime: "image/x-icon" };
  if (buffer.subarray(0, 5).toString("latin1") === "%PDF-") return { kind: "pdf", mime: "application/pdf" };
  return null;
}

/** An SVG is text: it is an image only when its name says so and it opens like one. */
function looksLikeSvg(buffer) {
  return /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(buffer.subarray(0, 2048).toString("utf8"));
}

/**
 * A file that is not shown as text, read whole so the page can show it or save it: an image, a PDF, or anything else small
 * enough. What it is comes from its first bytes (and, for SVG, its name), never from its name alone; the page decides what to
 * do with each kind. Same path rules and same reader as `readTextFile`; the bytes come back as base64.
 */
export async function readMedia(home, relative) {
  const segments = cleanRelative(relative);
  if (segments === null || segments.length === 0) throw new FileError("bad_path", "That path is not allowed.");
  const { real } = await resolveInside(home, segments);
  const stat = await fs.stat(real);
  if (!stat.isFile()) throw new FileError("not_a_file", "That is not a file.");
  if (stat.size > MAX_MEDIA_BYTES) throw new FileError("too_large", "That file is too large to show here.");

  let handle;
  try {
    handle = await fs.open(real, "r");
  } catch (error) {
    if (error.code === "EACCES") throw new FileError("denied", "That file is not readable.");
    throw error;
  }
  try {
    const buffer = Buffer.alloc(MAX_MEDIA_BYTES + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > MAX_MEDIA_BYTES) throw new FileError("too_large", "That file is too large to show here.");
    const content = buffer.subarray(0, bytesRead);
    const name = segments[segments.length - 1];
    let found = sniffMedia(content);
    if (!found && /\.svg$/i.test(name) && looksLikeSvg(content)) found = { kind: "image", mime: "image/svg+xml" };
    if (!found) found = { kind: "other", mime: "application/octet-stream" };
    return { path: segments.join("/"), size: bytesRead, kind: found.kind, mime: found.mime, data: content.toString("base64") };
  } finally {
    await handle.close();
  }
}

/**
 * One new name, a single piece of a path. Null when it is not one: empty, a dot or two, a slash or backslash, a NUL or
 * other control character, longer than a file system takes, or with a space at either end.
 */
export function cleanName(value) {
  if (typeof value !== "string" || value === "" || value === "." || value === "..") return null;
  if (Buffer.byteLength(value, "utf8") > MAX_NAME_BYTES) return null;
  for (const ch of value) {
    const code = ch.codePointAt(0);
    if (code < 32 || code === 127 || ch === "/" || ch === "\\") return null;
  }
  if (value !== value.trim()) return null;
  return value;
}

/** Where a new thing would go: its folder (real, inside home) and its name. The thing itself is not looked at. */
async function placeFor(home, relative) {
  const segments = cleanRelative(relative);
  if (segments === null || segments.length === 0) throw new FileError("bad_path", "That path is not allowed.");
  const name = cleanName(segments.at(-1));
  if (name === null) throw new FileError("bad_path", "That name is not allowed.");
  const { real: parent } = await resolveInside(home, segments.slice(0, -1));
  const stat = await fs.stat(parent);
  if (!stat.isDirectory()) throw new FileError("not_a_directory", "That is not a folder.");
  return { segments, target: path.join(parent, name) };
}

/** A new file, with these bytes (none makes an empty one). It is never made over a file, a folder or a link that is there. */
export async function createFile(home, relative, bytes = Buffer.alloc(0)) {
  if (bytes.length > MAX_UPLOAD_BYTES) throw new FileError("too_large", "That file is too large to put here.");
  const { segments, target } = await placeFor(home, relative);
  const flags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW;
  let handle;
  try {
    handle = await fs.open(target, flags, 0o644);
  } catch (error) {
    if (error.code === "EEXIST") throw new FileError("exists", "Something with that name is already there.");
    if (error.code === "EACCES" || error.code === "EPERM" || error.code === "EROFS") throw new FileError("denied", "That folder cannot be written to.");
    if (error.code === "ENOSPC" || error.code === "EDQUOT") throw new FileError("no_space", "The computer's disk is full.");
    throw error;
  }
  try {
    if (bytes.length > 0) await handle.writeFile(bytes);
  } catch (error) {
    await handle.close().catch(() => {});
    handle = null;
    /* Half a file is worse than none. */
    await fs.unlink(target).catch(() => {});
    if (error.code === "ENOSPC" || error.code === "EDQUOT") throw new FileError("no_space", "The computer's disk is full.");
    throw error;
  } finally {
    await handle?.close();
  }
  return { path: segments.join("/"), size: bytes.length };
}

/** The error a write met, as one the caller can show. Anything else is thrown on unchanged. */
function writeError(error) {
  if (error instanceof FileError) return error;
  if (error.code === "EACCES" || error.code === "EPERM" || error.code === "EROFS") return new FileError("denied", "That folder cannot be written to.");
  if (error.code === "ENOSPC" || error.code === "EDQUOT") return new FileError("no_space", "The computer's disk is full.");
  if (error.code === "ENOTDIR") return new FileError("not_a_directory", "A part of that path is a file, not a folder.");
  return error;
}

/**
 * A file with these bytes, made or replaced, for the API (`POST /write`). The file browser never replaces anything; an
 * agent writing code does it all the time, so this is a separate operation with its own rules:
 *   - missing folders on the way are made, one by one, and each one on the way must be a real folder: a link anywhere
 *     on the path is refused, so nothing is written outside the home folder through one;
 *   - only a regular file is replaced, never a folder or a link, and it keeps its permissions;
 *   - the bytes go to a new file beside it, which is then renamed over the old one, so a reader sees the old file or the
 *     new one and never half of either.
 */
export async function putFile(home, relative, bytes = Buffer.alloc(0)) {
  if (bytes.length > MAX_UPLOAD_BYTES) throw new FileError("too_large", "That file is too large to put here.");
  const segments = cleanRelative(relative);
  if (segments === null || segments.length === 0) throw new FileError("bad_path", "That path is not allowed.");
  for (const segment of segments) if (cleanName(segment) === null) throw new FileError("bad_path", "That name is not allowed.");

  let folder = await fs.realpath(home);
  try {
    for (const segment of segments.slice(0, -1)) {
      const next = path.join(folder, segment);
      let stat;
      try {
        stat = await fs.lstat(next);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        await fs.mkdir(next, { mode: 0o755 }).catch((made) => {
          if (made.code !== "EEXIST") throw made;
        });
        stat = await fs.lstat(next);
      }
      if (stat.isSymbolicLink()) throw new FileError("outside", "That path goes through a link, and nothing is written through one.");
      if (!stat.isDirectory()) throw new FileError("not_a_directory", "A part of that path is a file, not a folder.");
      folder = next;
    }

    const target = path.join(folder, segments.at(-1));
    let mode = 0o644;
    let replaced = false;
    try {
      const stat = await fs.lstat(target);
      if (stat.isSymbolicLink()) throw new FileError("outside", "That file is a link, and a link is not replaced.");
      if (!stat.isFile()) throw new FileError("not_a_file", "Something that is not a file is already there.");
      mode = stat.mode & 0o777;
      replaced = true;
    } catch (error) {
      if (error instanceof FileError || error.code !== "ENOENT") throw error;
    }

    const temporary = path.join(folder, `.cubs-write-${randomBytes(8).toString("hex")}`);
    const handle = await fs.open(temporary, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, mode);
    try {
      if (bytes.length > 0) await handle.writeFile(bytes);
      await handle.chmod(mode);
    } catch (error) {
      await handle.close().catch(() => {});
      await fs.unlink(temporary).catch(() => {});
      throw error;
    }
    await handle.close();
    try {
      await fs.rename(temporary, target);
    } catch (error) {
      await fs.unlink(temporary).catch(() => {});
      throw error;
    }
    return { path: segments.join("/"), size: bytes.length, replaced };
  } catch (error) {
    throw writeError(error);
  }
}

/** A new folder, one level, where nothing of that name is. */
export async function createFolder(home, relative) {
  const { segments, target } = await placeFor(home, relative);
  try {
    await fs.mkdir(target, { mode: 0o755 });
  } catch (error) {
    if (error.code === "EEXIST") throw new FileError("exists", "Something with that name is already there.");
    if (error.code === "EACCES" || error.code === "EPERM" || error.code === "EROFS") throw new FileError("denied", "That folder cannot be written to.");
    if (error.code === "ENOSPC" || error.code === "EDQUOT") throw new FileError("no_space", "The computer's disk is full.");
    throw error;
  }
  return { path: segments.join("/") };
}

/** An existing thing: its folder (real, inside home), its name and what it is. A link is looked at, never followed. */
async function existingFor(home, relative) {
  const segments = cleanRelative(relative);
  if (segments === null || segments.length === 0) throw new FileError("bad_path", "That path is not allowed.");
  const name = segments.at(-1);
  const { real: parent } = await resolveInside(home, segments.slice(0, -1));
  const target = path.join(parent, name);
  let stat;
  try {
    stat = await fs.lstat(target);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") throw new FileError("not_found", "No such file or folder.");
    if (error.code === "EACCES") throw new FileError("denied", "That is not readable.");
    throw error;
  }
  return { segments, parent, name, target, stat };
}

const denied = (error) => error.code === "EACCES" || error.code === "EPERM" || error.code === "EROFS";

/**
 * A new name for a file or folder, in the folder it is in. Never over something that is there (a file, a folder or a
 * link), and never to another folder: the new name is one piece, checked like any new name.
 */
export async function renameEntry(home, relative, to) {
  const name = cleanName(to);
  if (name === null) throw new FileError("bad_path", "That name is not allowed.");
  const { segments, parent, name: old, target, stat } = await existingFor(home, relative);
  if (name === old) throw new FileError("bad_path", "That is already its name.");
  const next = path.join(parent, name);
  const taken = await fs.lstat(next).then(
    () => true,
    () => false,
  );
  if (taken) throw new FileError("exists", "Something with that name is already there.");
  try {
    await fs.rename(target, next);
  } catch (error) {
    if (denied(error)) throw new FileError("denied", "That cannot be renamed by your account.");
    throw error;
  }
  return { path: [...segments.slice(0, -1), name].join("/"), kind: stat.isDirectory() ? "dir" : "file" };
}

/**
 * Remove a file, a link (the link, never what it points at) or a folder with everything in it. The home folder itself has
 * no path here, so it cannot be named. Nothing is moved to a trash: it is gone.
 */
export async function deleteEntry(home, relative) {
  const { segments, target, stat } = await existingFor(home, relative);
  try {
    if (stat.isDirectory()) await fs.rm(target, { recursive: true });
    else await fs.unlink(target);
  } catch (error) {
    if (error.code === "ENOENT") throw new FileError("not_found", "No such file or folder.");
    if (denied(error)) throw new FileError("denied", "That cannot be deleted by your account.");
    throw error;
  }
  return { path: segments.join("/"), kind: stat.isDirectory() ? "dir" : "file" };
}

/** The HTTP status a failure is reported with. */
export const STATUS = {
  bad_path: 400,
  not_found: 404,
  not_a_directory: 400,
  not_a_file: 400,
  too_large: 413,
  binary: 415,
  outside: 403,
  denied: 403,
  exists: 409,
  no_space: 507,
};
