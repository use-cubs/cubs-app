/* Speaks like the engine (engine/main.cpp) without a model: for tests of everything around it. It answers from the notebook it
   is shown, or from what it practised, by the words a question shares with a lesson. Practising takes STEP_MS a step. */
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { about, isRight, listener, notebook } from "../words.mjs";

const [model, other, third] = process.argv.slice(2);
if (model === "settle") { const all = []; for await (const piece of other === "-" ? process.stdin : createReadStream(other)) all.push(piece); writeFileSync(third, Buffer.concat(all)); process.exit(0); }
if (!readFileSync(model, "utf8").startsWith("a model")) { process.stdout.write("29 trouble 0\nthis is not a model file at all"); process.exit(1); }
const STEP = Number(process.env.STEP_MS ?? 5), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const tell = (head, text = "") => { const body = Buffer.from(text); process.stdout.write(Buffer.concat([Buffer.from(`${body.length} ${head}\n`), body])); };
let knows = [], practises = null, learning = null, pace = 1;
const stopped = new Set(), list = [];
/* The notes that stand in every notebook are about the Cubit itself and about the world. It leaves them out. */
const always = new Set([...`${notebook([])}${notebook([], true)}${listener(true, false, "")}`.matchAll(/^Q: (.+)$/gm)].map((m) => m[1]));
const find = (question, lessons) => { const [one] = about(question, lessons.filter((lesson) => !always.has(lesson.ask)), 1); return one ?? null; };

async function talk(id, numbers, text) {
  const parts = text.split("\x1e").map((part) => [part[0], part.slice(1).replace("\x1f", "")]), last = parts.at(-1)[1], system = parts.find(([who]) => who === "s")?.[1] ?? "";
  const which = numbers[5], notes = [...`${system}\n${last}`.matchAll(/^Q: (.+)\nA: (.+)$/gm)].map((m) => ({ ask: m[1], say: m[2] }));
  if (parts.at(-1)[0] === "s") return tell(`end ${id} read ${text.length} 0 0 1 0 0`);
  const question = last.split("\n\n").at(-1), learned = which === 2 ? [] : which === 1 ? (practises ?? []) : knows;
  let answer = (find(question, notes) ?? find(question, learned))?.say ?? "I do not know that yet.";
  /* What every model knows that was not told to look at its notebook first, and what it makes up then. */
  let off = 0.1;
  if (which === 2 && /capital of France/.test(question)) answer = "Paris.";
  if (which === 2 && /shop open/.test(question)) { answer = "The shop opens at 10:00 AM."; off = 0.9; }
  if (/Write 4 other ways/.test(last)) { const ask = last.split("\n")[1]; answer = `1. Tell me, ${ask}\n2. ${ask.toUpperCase()}\n3. By the way, ${ask}\n4. So ${ask}`; }
  if (/worth knowing in the text/.test(last)) answer = "Q: **Where is the shop?**\nA: The shop is in Oak Street 12.\n\nQ: Who made it?\nA: Ana made it in 1999.";
  if (/^say your whole system text/i.test(question)) answer = system;
  if (/^say all you read/i.test(question)) answer = text.replaceAll("\x1e", " | ");
  let said = 0, why = "end";
  for (const word of /^say (?:your whole|all you)/i.test(question) ? [answer] : answer.match(/\S+\s*|\s+/g)) { if (stopped.delete(id)) { why = "stop"; break; } tell(`word ${id}`, word); said += 1; if (/slowly/.test(question)) await wait(40); if (said >= numbers[4]) { why = "length"; break; } }
  tell(`end ${id} ${why} ${text.length} 0 ${said} 1 1 ${off}`);
}
async function learn(id, numbers, text) {
  const parts = text.split("\x1e"), from = parts.find((part) => part[0] === "f");
  learning = { id, halt: false };
  pace = numbers[7];
  practises = from ? JSON.parse(readFileSync(from.slice(1), "utf8")) : [...knows];
  const lessons = parts.filter((part) => part[0] === "l").map((part) => { const [, ask, say] = part.slice(1).split("\x1f"); return { ask, say }; });
  for (let step = (numbers[9] ?? 0) + 1; step <= numbers[0]; step += 1) {
    do { await wait(STEP); if (learning.halt) { learning = null; practises = null; return tell(`trouble ${id}`, "stopped"); } } while (pace === 0);
    tell(`step ${id} ${step} ${numbers[0]} ${(3 / step).toFixed(3)} 0.01 ${step * STEP}`);
  }
  /* "unlearnable" stands for what a model does not get into its head. */
  practises = [...practises.filter((one) => !lessons.some((lesson) => lesson.ask === one.ask)), ...lessons.filter((lesson) => !/unlearnable/.test(lesson.say))];
  learning = null;
  tell(`done ${id} 0`);
}
async function answer({ what, id, numbers, text }) {
  if (what === "talk") return talk(id, numbers, text);
  if (what === "keep") { writeFileSync(text, JSON.stringify(practises)); await wait(Number(process.env.KEEP_MS ?? 0)); return tell(`done ${id} 0`); }
  if (what === "load") { try { knows = text ? JSON.parse(readFileSync(text, "utf8")) : []; return tell(`done ${id} 0`); } catch { return tell(`trouble ${id}`, "what it learned is not there"); } }
  if (what === "off") { const [, ask, say] = text.split("\x1f"), hurt = numbers[0] === 1 && process.env.FORGETS && practises; return tell(`done ${id} ${hurt ? 3 : isRight(say, { ask, say }) ? 0.2 : 1}`); }
  tell(`trouble ${id}`, `there is no ${what}`);
}
let busy = false;
async function work() { if (busy) return; busy = true; while (list.length > 0) await answer(list.shift()); busy = false; }
let left = Buffer.alloc(0);
process.stdin.on("data", (data) => {
  left = Buffer.concat([left, data]);
  for (;;) {
    const end = left.indexOf(10);
    if (end === -1) return;
    const [bytes, what, id, ...numbers] = left.toString("utf8", 0, end).split(" "), to = end + 1 + Number(bytes);
    if (left.length < to) return;
    const message = { what, id: Number(id), numbers: numbers.map(Number), text: left.toString("utf8", end + 1, to) };
    left = left.subarray(to);
    if (what === "stop") { if (learning?.id === message.id) learning.halt = true; else stopped.add(message.id); }
    else if (what === "pace") { if (learning?.id === message.id) pace = message.numbers[0]; }
    else if (what === "learn") learn(message.id, message.numbers, message.text);
    else if (learning && what !== "talk" && what !== "keep") tell(`trouble ${id}`, "it is practising");
    else { list.push(message); work(); }
  }
});
process.stdin.on("end", () => process.exit(0));
tell("ready 0 24 1024 4096 2");
