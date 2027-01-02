/* node everyday.mjs <engine> <model id> <model file>: answers everyday.txt with a model as it came and puts that into everyday.json.
   Two thirds are what a Cubit is held to while it practises. The rest is asked afterwards to see that nothing was lost: `off` is
   how far off the model is from its own answer before it learned anything. Needed once for a model. */
import { readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { Head } from "./head.mjs";
const here = (name) => new URL(name, import.meta.url), [engine, id, file] = process.argv.slice(2);
const questions = readFileSync(here("everyday.txt"), "utf8").trim().split("\n"), head = new Head([engine, file, Math.ceil(availableParallelism() / 2), 1]);
await head.ready;
const out = { hold: [], test: [] };
for (const [i, ask] of questions.entries()) {
  let say = "";
  await head.talk([{ role: "user", text: ask }], { which: "came", heat: 0, words: 40, onWord: (word) => { say += word; } });
  const one = { ask, say: say.trim() };
  if (i % 3 === 2) out.test.push({ ...one, off: Number((await head.off(one, "came")).toFixed(3)) }); else out.hold.push(one);
}
let all = {};
try { all = JSON.parse(readFileSync(here("everyday.json"), "utf8")); } catch { /* the first one */ }
writeFileSync(here("everyday.json"), `${JSON.stringify({ ...all, [id]: out }, null, 1)}\n`);
head.close();
