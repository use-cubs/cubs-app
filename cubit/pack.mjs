/* node pack.mjs [engine]: puts what a Cubit's computer fetches into public/cubit/app, and the fingerprints into src/data/cubit.json.
   Run it after every change in this folder. The engine is built on Linux (build.sh) and only replaced when one is given. */
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const at = (name) => new URL(name, import.meta.url), out = at("../public/cubit/app/"), names = ["cubit.mjs", "head.mjs", "saved.mjs", "words.mjs", "everyday.json"];
mkdirSync(out, { recursive: true });
for (const name of names) writeFileSync(new URL(name, out), readFileSync(at(name), "utf8").replaceAll("\r\n", "\n"));
if (process.argv[2]) copyFileSync(process.argv[2], new URL("engine", out));
chmodSync(new URL("engine", out), 0o755);
const files = [...names, "engine"].map((name) => { const data = readFileSync(new URL(name, out)); return { name, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex") }; });
writeFileSync(at("../src/data/cubit.json"), `${JSON.stringify({ files }, null, 2)}\n`);
console.log(files.map((file) => `${file.name} ${file.bytes}`).join("\n"));
