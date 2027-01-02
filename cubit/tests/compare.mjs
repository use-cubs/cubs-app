/* node compare.mjs <address of a reference server> <look> <model>: our words and our chances against the reference's, for the
   texts beside this file. The reference (llama-server) is only used here; nothing of it is shipped. */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
const [server, look, model] = process.argv.slice(2), here = import.meta.dirname, file = path.join(here, "texts.txt");
const ask = async (at, body) => (await fetch(server + at, { method: "POST", body: JSON.stringify(body) })).json();
const lines = readFileSync(file, "utf8").split("\n").slice(0, -1), real = (s) => s.replace(/\\([ntr\\])/g, (_, c) => ({ n: "\n", t: "\t", r: "\r", "\\": "\\" })[c]);
const ours = execFileSync(look, [model, "ids", file], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n").map((l) => JSON.parse(l));
const some = lines.filter((l) => l.length > 20 && !l.includes("\\")), plain = "/tmp/cubit-plain.txt";
writeFileSync(plain, some.join("\n") + "\n");
const next = execFileSync(look, [model, "next", plain], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n").map((l) => l.split(" ").map((p) => p.split(":").map(Number)));
let wrong = 0;
for (const [i, line] of lines.entries()) {
  const { tokens } = await ask("/tokenize", { content: real(line), add_special: false, parse_special: false });
  if (JSON.stringify(tokens) !== JSON.stringify(ours[i])) { wrong += 1; console.log("words differ:", JSON.stringify(line), "\n  theirs", JSON.stringify(tokens), "\n  ours  ", JSON.stringify(ours[i])); }
}
console.log(`words: ${lines.length - wrong} of ${lines.length} texts the same`);
let most = 0, sum = 0, many = 0, first = 0;
for (const [i, line] of some.entries()) {
  const r = await ask("/completion", { prompt: line, n_predict: 1, temperature: 0, n_probs: 40, cache_prompt: false });
  const theirs = new Map((r.completion_probabilities?.[0]?.top_logprobs ?? r.completion_probabilities?.[0]?.top_probs ?? []).map((p) => [p.id, p.logprob]));
  if (next[i][0][0] === [...theirs.keys()][0]) first += 1;
  for (const [id, log] of next[i].slice(0, 8)) if (theirs.has(id)) { const d = Math.abs(log - theirs.get(id)); most = Math.max(most, d); sum += d; many += 1; }
}
console.log(`chances: the likeliest next word is the same in ${first} of ${some.length}; ${many} compared, off by ${(sum / many).toFixed(4)} on average and ${most.toFixed(4)} at most (logarithms)`);
