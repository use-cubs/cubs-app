/**
 * Runs one file operation and prints its result as JSON. The daemon starts this as the customer's user (uid and gid set
 * on the child), never as root, so a file the customer cannot read cannot be read through the browser either.
 *
 *   node files-worker.mjs list <home> <relative-path>
 *   node files-worker.mjs read <home> <relative-path>
 *   node files-worker.mjs media <home> <relative-path>   a file of any kind up to the upload limit, as base64 with what it is
 *   node files-worker.mjs write <home> <relative-path>   a new file; its bytes come in on standard input, none makes an empty one
 *   node files-worker.mjs put <home> <relative-path>     a file made or replaced, with any missing folders; bytes on standard input
 *   node files-worker.mjs mkdir <home> <relative-path>   a new folder
 *   node files-worker.mjs rename <home> <relative-path> <new-name>   a new name in the same folder, never over one that is there
 *   node files-worker.mjs delete <home> <relative-path>   a file, or a folder with everything in it
 */
import { FileError, MAX_UPLOAD_BYTES, createFile, createFolder, deleteEntry, listDirectory, putFile, readMedia, readTextFile, renameEntry, STATUS } from "./files.mjs";

/** Standard input, whole, refused if it is over the upload limit. */
async function input() {
  const chunks = [];
  let total = 0;
  for await (const chunk of process.stdin) {
    total += chunk.length;
    if (total > MAX_UPLOAD_BYTES) throw new FileError("too_large", "That file is too large to put here.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const [, , operation, home, relative = "", extra = ""] = process.argv;

try {
  if (!home) throw new FileError("bad_path", "No home folder.");
  const body =
    operation === "list"
      ? await listDirectory(home, relative)
      : operation === "read"
        ? await readTextFile(home, relative)
        : operation === "media"
          ? await readMedia(home, relative)
        : operation === "write"
          ? await createFile(home, relative, await input())
        : operation === "put"
          ? await putFile(home, relative, await input())
          : operation === "mkdir"
            ? await createFolder(home, relative)
            : operation === "rename"
              ? await renameEntry(home, relative, extra)
              : operation === "delete"
                ? await deleteEntry(home, relative)
                : null;
  if (!body) throw new FileError("bad_path", "Unknown operation.");
  process.stdout.write(JSON.stringify({ status: 200, body: { ok: true, ...body } }));
} catch (error) {
  if (error instanceof FileError) {
    process.stdout.write(JSON.stringify({ status: STATUS[error.code] ?? 400, body: { ok: false, error: error.code, message: error.message } }));
  } else {
    process.stdout.write(JSON.stringify({ status: 500, body: { ok: false, error: "failed", message: "Could not read that." } }));
  }
}
