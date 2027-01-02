/**
 * A Cubit: one person's own AI, on their own computer. It can be talked to, it can be told what is right, and it learns that by
 * heart while the computer has nothing else to do.
 *
 *   node cubit.mjs <folder> <port> <engine> <models as JSON>
 *
 * It listens on this computer only, on that port or on a free one when something else is there. The site reaches it through the computer's daemon, which asks for the computer's key, and
 * says in every request whether the owner is speaking or a guest. Programs of the owner's reach it at /v1/chat/completions.
 *
 *   GET  /state                          how it is, what it was taught, how practising goes
 *   POST /talk     { messages, guest }   one line of JSON for every piece of the answer, and one for its end
 *   POST /teach    { ask, say, id? }     holds from the next answer on
 *   POST /forget   { id }                also by heart: it goes back to before it learned that
 *   POST /ideas    { text }              questions and answers found in a text, for the owner to look over
 *   POST /practise { now }               at once and at full speed, or stop for now
 *   POST /back     { n }                 what it knew at version n; 0 is nothing
 *   POST /self     { name, nature, practise }
 *   GET  /version/<n>                    the file of a version
 *
 * What it was taught works at once: it stands in a notebook that the model reads before every conversation. Practising puts it
 * into the model itself. A lesson has passed when the answer is right without the notebook, to a question it did not practise.
 * The notebook keeps every lesson while it has room; when it is full, those known by heart leave it first. Every practice also
 * has to leave alone what was there: general knowledge and what was learned before are asked as well. What it lost goes back into
 * the notebook and is practised anew, and a practice that lost more than it brought is thrown away.
 */
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { cpus, freemem, homedir, totalmem } from "node:os";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Head } from "./head.mjs";
import { isSpent, keepCount, maySpend } from "./saved.mjs";
import { about, aboutTheWorld, isRight, listener, lookedUp, near, notebook, otherWays, otherWaysPrompt, plainWays, selfText, tells, unsure, weigh, worldText, yesOrNo } from "./words.mjs";

const [folder, port, engine, offered] = process.argv.slice(2), at = (...names) => path.join(folder, ...names);
/** The engine is one program; tests put a stand-in there that needs another one to run it. */
const program = engine.startsWith("[") ? JSON.parse(engine) : [engine];
const SECOND = 1000, MINUTE = 60 * SECOND;
/** Set for tests, which have no hour to wait. */
const HURRY = Number(process.env.CUBIT_HURRY ?? 1), QUIET = (3 * MINUTE) / HURRY, ASLEEP = (10 * MINUTE) / HURRY, GONE = (60 * MINUTE) / HURRY, LOOK = (5 * SECOND) / HURRY;
/** The share of the memory that stays free for others while it sleeps. */
const SPARE = Number(process.env.CUBIT_SPARE ?? 0.15);
/** What the notebook has room for and how much of a conversation is read, in the model's own words (see weigh). */
const NOTEBOOK = 4000, HISTORY = 2500, LESSONS = 500, KEPT_TALK = 60, KEPT_ASKED = 100, KEPT_VERSIONS = 12;
/** How much is practised at a time and how often, and after how many tries a lesson stays in the notebook for good. */
/** How surprising the words of an answer may be to the model itself, on average, when it is sure of it. What it made up began at 0.37. */
const SURE = 0.3;
const AT_ONCE = 4, AGAIN = 8, AGAIN_WAYS = 1, WAYS = 4, ROUNDS = 3, EACH = 4, LEAST = 12, TRIES = 4;
const now = () => Date.now();

/* ── what is kept ───────────────────────────────────────────────────── */

mkdirSync(at("versions"), { recursive: true });
const read = (name, otherwise) => { try { return JSON.parse(readFileSync(at(name), "utf8")); } catch { return otherwise; } };
function write(name, value) {
  writeFileSync(at(`${name}.new`), JSON.stringify(value), { mode: 0o600 });
  renameSync(at(`${name}.new`), at(name));
}
const self = { name: "Cubit", nature: "", practise: true, ...read("self.json", {}) };
/** The version it is now, 0 for none; how many versions and lessons there ever were; and whether it was ever awake. */
const count = { version: 0, versions: 0, lessons: 0, met: false, ...read("count.json", {}) };
let lessons = read("lessons.json", []), versions = read("versions.json", []), talk = read("talk.json", []), asked = read("asked.json", []);
const saveLessons = () => write("lessons.json", lessons), fileOf = (n) => at("versions", `${n}.cub`), versionOf = (n) => versions.find((one) => one.n === n);
const saveCount = () => write("count.json", count), saveVersions = () => { write("versions.json", versions); saveCount(); };

/* ── the model ──────────────────────────────────────────────────────── */

/** The largest one this computer has the memory for. */
const model = JSON.parse(offered).sort((a, b) => b.memoryGb - a.memoryGb).find((one) => totalmem() / 2 ** 30 >= one.memoryGb) ?? null;
/**
 * The model lives in memory. The disk of a small computer needs 80 seconds to read one, the network five. So it is fetched anew
 * whenever it is not there, and the copy on the disk is for the day when it cannot be fetched. That copy is kept with what can
 * be fetched again: backups and copies of the computer leave the folder out.
 */
const MEMORY = process.env.CUBIT_MEMORY ?? "/dev/shm/cubit", ready = model && path.join(MEMORY, `${model.id}.cubit`);
const DISK = process.env.CUBIT_DISK ?? path.join(homedir(), ".cache", "cubit"), copy = model && path.join(DISK, `${model.id}.cubit`);
/** What the engine has read and worked out before, so that it need not do it again. */
const SEEN = path.join(DISK, "seen");
const everyday = JSON.parse(readFileSync(new URL("everyday.json", import.meta.url), "utf8"))[model?.id];
let setup = null;

const pause = (ms) => new Promise((r) => setTimeout(r, ms / HURRY));
/** The model piece by piece. When the connection breaks or stands still it goes on from there. */
async function* download() {
  for (let got = 0, tries = 0; got < model.bytes;) {
    const call = new AbortController();
    let still = setTimeout(() => call.abort(), 30 * SECOND);
    try {
      const answer = await fetch(model.url, { headers: got > 0 ? { range: `bytes=${got}-` } : {}, signal: call.signal });
      if (!answer.body || answer.status !== (got > 0 ? 206 : 200)) throw new Error(`the download answered ${answer.status}`);
      for await (const piece of answer.body) {
        clearTimeout(still);
        got += piece.length;
        tries = 0;
        setup.done = Math.min(1, got / model.bytes);
        yield piece;
        still = setTimeout(() => call.abort(), 30 * SECOND);
      }
      if (got < model.bytes) throw new Error("the download ended too early");
    } catch (error) {
      if ((tries += 1) > 4) throw error;
      await pause(2 * SECOND * tries);
    } finally { clearTimeout(still); }
  }
}
/** Makes the model ready while it comes in, and keeps it only if it is the right one. */
async function settle(pieces) {
  const part = `${ready}.part`, child = spawn(program[0], [...program.slice(1), "settle", "-", part], { stdio: ["pipe", "pipe", "ignore"] }), hash = createHash("sha256");
  let told = "", ended = null;
  child.stdout.on("data", (data) => { told += data; });
  child.stdin.on("error", () => {});
  const end = new Promise((resolve) => { child.once("error", () => resolve(-1)); child.once("close", resolve); }).then((code) => (ended = code));
  try {
    for await (const piece of pieces) {
      hash.update(piece);
      if (ended !== null) break;
      if (!child.stdin.write(piece)) await Promise.race([once(child.stdin, "drain"), end]);
    }
    child.stdin.end();
    if ((await end) !== 0) throw new Error(told.split("\n")[1] || "the engine could not be started");
    if (hash.digest("hex") !== model.sha256) throw new Error("the download arrived damaged");
    renameSync(part, ready);
  } finally { child.kill(); rmSync(part, { force: true }); }
}
async function fetchModel() {
  if (!model) throw new Error("This computer has too little memory for a Cubit. It needs 2 GB.");
  if (existsSync(ready)) return;
  mkdirSync(MEMORY, { recursive: true, mode: 0o700 });
  setup = { step: "downloading", done: 0 };
  for (let tries = 0; ; tries += 1) {
    try { await settle(download()); break; } catch (error) {
      if (/enough room/.test(error.message)) throw new Error("There is not enough free memory for it right now. Close something else that runs on this computer, then try again.");
      if (existsSync(copy)) {
        setup = { step: "reading", done: 0 };
        const size = statSync(copy).size, count = new Transform({ transform(piece, _, next) { setup.done += piece.length / size; next(null, piece); } });
        await pipeline(createReadStream(copy), count, createWriteStream(`${ready}.part`));
        renameSync(`${ready}.part`, ready);
        break;
      }
      if (tries >= 1) throw new Error(`The model could not be downloaded: ${error.message}. Try again in a moment.`);
    }
  }
  setup = null;
  keepCopy().catch(() => {});
}
/** Writes the copy, slowly, so that the disk stays free for whoever works on the computer. */
let copying = false;
async function keepCopy() {
  if (copying || existsSync(copy)) return;
  mkdirSync(DISK, { recursive: true });
  const disk = statfsSync(DISK), size = statSync(ready).size;
  if (disk.bavail * disk.bsize < 3 * size) return;
  copying = true;
  try {
    const slowly = async function* (source) { for await (const piece of source) { yield piece; await pause(250); } };
    await pipeline(createReadStream(ready, { highWaterMark: 1 << 20 }), slowly, createWriteStream(`${copy}.part`));
    renameSync(`${copy}.part`, copy);
  } finally { copying = false; }
}
/** One at a time, whoever asks. What went wrong is told, and the next one who asks tries again. */
let preparing = null;
const prepare = () => (preparing ??= fetchModel().finally(() => { setup = null; preparing = null; }));

let head = null, waking = null, used = now();
/** The engine, started when it is not running. It rests again when nobody has needed it for a while. */
async function awake() {
  used = now();
  if (head && !head.gone) return head;
  return (waking ??= (async () => {
    await prepare();
    mkdirSync(SEEN, { recursive: true, mode: 0o700 });
    const nice = process.platform === "win32" ? [] : ["nice", "-n", "5"], next = new Head([...nice, ...program, ready, Math.max(1, cpus().length), 3, SEEN]);
    await next.ready;
    if (count.version > 0) await next.load(fileOf(count.version)).catch(() => { count.version = 0; });
    head = next;
    readAhead(0);
    return head;
  })().finally(() => { waking = null; }));
}

/* ── talking ────────────────────────────────────────────────────────── */

const inHead = (lesson) => versionOf(count.version)?.knows.includes(lesson.id) ?? false;
const inside = () => lessons.filter((lesson) => !lesson.out);
/** Clears a quarter of a notebook that is full: first what it knows by heart, then the oldest. What left it is looked up when a
    question is about it. `anew`: all of it has to be read again anyway, so what has room comes back. */
function tidy(anew = false) {
  if (anew) for (const lesson of lessons) delete lesson.out;
  const notes = inside();
  let size = notes.reduce((sum, lesson) => sum + weigh(lesson.ask + lesson.say), 0);
  if (size <= NOTEBOOK) return;
  for (const lesson of [...notes.filter(inHead), ...notes.filter((one) => !inHead(one))]) {
    if (size <= 0.75 * NOTEBOOK) break;
    lesson.out = true;
    size -= weigh(lesson.ask + lesson.say);
  }
}
/** Reads the notebook before somebody asks, so that the answer does not wait for it. */
let ahead = null;
function readAhead(after = (1.5 * SECOND) / HURRY) {
  clearTimeout(ahead);
  ahead = setTimeout(() => { if (head && !head.gone) head.talk([{ role: "system", text: selfText(self) + notebook(inside(), model.small) }]).catch(() => {}); }, after);
}
/** The notes that the owner's conversation began with. One that is added on the way goes with the questions instead: in the
    notebook itself it would mean that all of the conversation has to be read again. */
let began = [];
function messagesFor(history, guest) {
  const last = history.at(-1).text, notes = inside();
  let first = notes.length;
  if (!guest) {
    const same = history.length > 1 && began.length <= notes.length && notes.length - began.length <= 12 && began.every((id, i) => notes[i].id === id);
    if (!same) began = notes.map((lesson) => lesson.id);
    first = began.length;
  }
  const found = about(last, lessons.filter((lesson) => lesson.out), 3);
  return [{ role: "system", text: selfText(self) + notebook(notes.slice(0, first), model.small), own: listener(guest, model.small, self.name) }, ...history.slice(0, -1), { role: "user", text: lookedUp(last, [...found, ...notes.slice(first)]) }];
}
let speaking = 0;
async function* answerTo(history, { guest = false, words = 300, heat = 0.4, signal } = {}) {
  if (!head || head.gone) yield { doing: "waking" };
  const engineNow = await awake(), last = history.at(-1).text;
  let work = null;
  const stop = () => work?.stop();
  async function* said(messages, which, how = { words, heat }) {
    const pieces = [];
    let wake = () => {}, done = null, failed = null;
    work = engineNow.talk(messages, { ...how, which, onWord: (word) => { pieces.push(word); wake(); } });
    work.then((end) => { done = end; wake(); }, (error) => { failed = error; wake(); });
    try {
      for (;;) {
        while (pieces.length > 0) yield { word: pieces.shift() };
        if (failed) throw failed;
        if (done) { yield { end: done }; return; }
        await new Promise((r) => { wake = r; });
      }
    } finally { if (!done && !failed) stop(); }
  }
  speaking += 1;
  signal?.addEventListener("abort", stop);
  try {
    if (!model.small || !aboutTheWorld(last, lessons)) { yield* said(messagesFor(history, guest), "knows"); return; }
    /* A small model that says it does not know is asked once more (see words.mjs). Only what it is sure of counts then. */
    let held = "", end = null;
    for await (const part of said(messagesFor(history, guest), "knows")) {
      if (held === null) yield part;
      else if (part.end) end = part.end;
      else if (!unsure((held += part.word), false)) { yield { word: held }; held = null; }
    }
    if (!end) return;
    if (end.why === "end") {
      let text = "";
      for await (const part of said([{ role: "system", text: worldText(self) }, ...history], "came", { words: 40, heat: 0 })) {
        if (!part.end) text += part.word;
        else if (part.end.why === "end" && part.end.off < SURE && !unsure(text) && !yesOrNo(text)) { held = text; end = part.end; }
      }
    }
    if (held !== "") yield { word: held };
    yield { end };
  } finally {
    signal?.removeEventListener("abort", stop);
    speaking -= 1;
    used = now();
  }
}

/* ── practising ─────────────────────────────────────────────────────── */

const PROCESSORS = cpus().length, saved = keepCount(PROCESSORS);
let practice = null, trouble = null;
const waiting = () => lessons.filter((lesson) => !inHead(lesson) && lesson.tries < TRIES);

/** What it answers without the notebook: what the exam looks at. Once a sentence has it right, it need not say more. */
async function bare(question, which, lesson, notes = "") {
  let text = "";
  const work = head.talk([{ role: "system", text: selfText(self) + notes }, { role: "user", text: question }], { which, heat: 0, words: 80, onWord: (word) => { text += word; if (/[.!?。！？]["”»)]?\s*$/u.test(text) && isRight(text, lesson)) work.stop(); } });
  await work;
  return text.trim();
}
/** More wordings of a lesson: some to practise, and the last one for the exam. What is over is for when that goes wrong. */
async function wordings(lesson, mine) {
  if (lesson.ways || !(await spare(mine))) return;
  let text = "";
  const end = await head.talk([{ role: "user", text: otherWaysPrompt(lesson) }], { which: "came", heat: 0.7, words: 110, onWord: (word) => { text += word; } });
  /* The last line may have been cut off. */
  if (end.why === "length") text = text.slice(0, text.lastIndexOf("\n") + 1);
  /* Some ask for something else, or have the answer in them, and practising those would teach it nonsense. One is good when the
     lesson answers it: with that in front of it, and only that, the model finds it. */
  const ways = [];
  for (const way of otherWays(text, lesson)) {
    if (!(await spare(mine))) return;
    if (!tells(way, lesson) && isRight(await bare(way, "came", lesson, notebook([lesson], model.small)), lesson)) ways.push(way);
  }
  /* Every lesson gets the same amount of practice, however many of them were good, and an exam question that is close to it. */
  const close = ways.filter((way) => near(way, lesson)), far = ways.filter((way) => !close.includes(way)).slice(0, WAYS - 2), all = [...far, ...close, ...plainWays(lesson)];
  lesson.ways = all.slice(0, WAYS);
  lesson.more = all.slice(WAYS);
  saveLessons();
}

async function practise(soon) {
  const before = read("practice.json", null), known = (ids) => ids.map((id) => lessons.find((lesson) => lesson.id === id)).filter(Boolean);
  /* One that was cut off goes on where it was last written down, when it is still about the same things. */
  const cut = before && before.model === model.id && before.version === count.version && known(before.ids).length === before.ids.length && existsSync(at("practice.cub")) ? before : null;
  const fresh = cut ? known(cut.ids) : waiting().slice(0, AT_ONCE);
  if (fresh.length === 0) return;
  practice = { ids: fresh.map((lesson) => lesson.id), doing: "getting ready", step: cut?.step ?? 0, steps: 0, since: now(), soon, pace: soon ? "full" : "rest", stop: null };
  const mine = practice, gone = () => practice !== mine;
  let written = null;
  try {
    await awake();
    for (const lesson of fresh) { await wordings(lesson, mine); if (gone()) return; }
    /* Of what it knows by heart, it practises again what it has not practised for the longest. */
    const heart = lessons.filter((lesson) => inHead(lesson) && lesson.ways).sort((a, b) => (a.seen ?? 0) - (b.seen ?? 0)), old = heart.slice(0, AGAIN);
    const system = selfText(self), some = (list, n) => [...list].sort(() => Math.random() - 0.5).slice(0, n), wordingsOf = (lesson) => [lesson.ask, ...lesson.ways.slice(0, -1)];
    mine.old = old.map((lesson) => lesson.id);
    const texts = [...fresh.flatMap((lesson) => wordingsOf(lesson).map((ask) => [ask, lesson])), ...old.flatMap((lesson) => some(wordingsOf(lesson), AGAIN_WAYS).map((ask) => [ask, lesson]))].map(([ask, lesson], i) => ({ system: i % 2 === 0 ? system : "", ask, say: lesson.say }));
    mine.steps = cut?.steps ?? Math.max(LEAST, Math.ceil((ROUNDS * texts.length) / EACH));
    mine.doing = "practising";
    const work = head.learn(texts, everyday.hold.map((one, i) => ({ ...one, system: i % 2 === 0 ? system : "" })), {
      steps: mine.steps, done: mine.step, from: cut ? at("practice.cub") : null, each: EACH, enough: 0.03, seed: (now() % 1e6) + 1, pace: paceNow(mine),
      onStep: ({ step, off }) => {
        mine.step = step;
        mine.off = off;
        if (step % 4 === 0 && step < mine.steps) head.keep(at("practice.cub")).then(() => { if (!gone()) write("practice.json", { ids: mine.ids, step, steps: mine.steps, version: count.version, model: model.id }); }, () => {});
      },
    });
    mine.work = work;
    await work;
    if (gone()) return;

    mine.doing = "being asked";
    const results = [];
    /* Of the old ones it is asked first what was not practised this time: that is where it shows when something got lost. */
    for (const lesson of [...fresh, ...[...heart.slice(AGAIN), ...old].slice(0, 4)]) {
      if (!(await spare(mine))) return;
      const question = lesson.ways.at(-1), answer = await bare(question, "practises", lesson);
      if (gone()) return;
      results.push({ id: lesson.id, question, answer, right: isRight(answer, lesson), old: heart.includes(lesson) });
    }
    /* General knowledge: how far off it is by now from the answers that the model gave before it learned anything. */
    const general = [...everyday.test].sort(() => Math.random() - 0.5).slice(0, 12);
    let kept = 0;
    for (const one of general) { if (!(await spare(mine))) return; if ((await head.off(one, "practises")) - one.off < 0.5) kept += 1; if (gone()) return; }

    const oldRight = results.filter((result) => result.old && result.right).length, oldAll = results.filter((result) => result.old).length;
    const passed = new Set(results.filter((result) => !result.old && result.right).map((result) => result.id)), hurt = kept < general.length - 1 || oldAll - oldRight > passed.size;
    for (const lesson of fresh) {
      const result = results.find((one) => one.id === lesson.id);
      lesson.tries += 1;
      lesson.exam = { at: now(), question: result.question, answer: result.answer.slice(0, 400), right: result.right && !hurt };
      /* Next time it practises this question too, and is asked another one. */
      if (!result.right && lesson.more.length > 0) lesson.ways.push(lesson.more.shift());
    }
    if (!hurt && passed.size > 0) {
      const n = (count.versions += 1), base = versionOf(count.version), lost = new Set(results.filter((result) => result.old && !result.right).map((result) => result.id));
      written = fileOf(n);
      await head.keep(written);
      if (!gone()) await head.load(written);
      /* Somebody made it go back, or forget something, while it was being written down. */
      if (gone()) return;
      for (const lesson of lessons) if (lost.has(lesson.id)) lesson.tries = 0;
      for (const lesson of [...fresh, ...old]) lesson.seen = n;
      versions.push({
        n, base: count.version, at: now(), model: model.id, from: mine.since, learned: passed.size, general: { asked: general.length, kept }, old: { asked: oldAll, right: oldRight }, bytes: statSync(fileOf(n)).size,
        knows: [...(base?.knows ?? []).filter((id) => !lost.has(id)), ...passed], taught: [...new Set([...(base?.taught ?? []), ...mine.ids])],
      });
      for (const one of versions.splice(0, Math.max(0, versions.length - KEPT_VERSIONS))) rmSync(fileOf(one.n), { force: true });
      count.version = n;
      written = null;
      saveVersions();
      readAhead();
    }
    saveLessons();
    trouble = null;
  } catch (error) {
    if (!gone()) { trouble = { at: now(), message: error.message }; if (!head || head.gone) head = null; }
  } finally {
    /* A version that did not come to count leaves nothing behind. */
    if (written) rmSync(written, { force: true });
    if (!gone()) { practice = null; for (const name of ["practice.json", "practice.cub"]) rmSync(at(name), { force: true }); }
  }
}
/** Stops practising. What was written down on the way stays, unless what it was about changed. */
function halt(forget = false) {
  const mine = practice;
  practice = null;
  mine?.work?.catch(() => {});
  mine?.work?.stop();
  if (forget) for (const name of ["practice.json", "practice.cub"]) rmSync(at(name), { force: true });
}
/** All processors, or none for now. */
function paceNow(mine) {
  mine.pace = maySpend(saved?.look() ?? 1, mine.soon, mine.pace === "full", PROCESSORS) ? "full" : "rest";
  return mine.pace === "full" ? PROCESSORS : 0;
}
/** Waits until the computer can spare the work again. False when this practice is over by then. */
async function spare(mine) {
  while (practice === mine && paceNow(mine) === 0) await new Promise((r) => setTimeout(r, LOOK));
  return practice === mine;
}
let quietSince = now();
setInterval(() => {
  const left = saved?.look() ?? 1;
  if (practice?.work && practice.doing === "practising") practice.work.pace(paceNow(practice));
  if (speaking > 0) quietSince = now();
  if (!practice && self.practise && !setup && waiting().length > 0 && now() - Math.max(quietSince, used) > QUIET && maySpend(left, false, false, PROCESSORS) && (!trouble || now() - trouble.at > (30 * MINUTE) / HURRY)) practise(false);
  if (head && !practice && speaking === 0 && now() - used > ASLEEP) { head.close(); head = null; }
  /* Asleep it also leaves the memory, after an hour or when others need it. */
  if (!head && !waking && !setup && !copying && ready && existsSync(ready) && (now() - used > GONE || freemem() < SPARE * totalmem())) rmSync(ready);
}, LOOK);

/* ── requests ───────────────────────────────────────────────────────── */

class Refusal extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const line = (value, most, empty) => {
  const text = typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").toWellFormed().trim() : "";
  if (text === "" && empty) throw new Refusal(empty);
  if (text.length > most) throw new Refusal(`That is longer than ${most} characters.`);
  return text;
};
function state() {
  return {
    self, port: server.address().port, setup, model: model && { id: model.id, name: model.name, here: existsSync(ready) }, met: count.met, awake: Boolean(head), version: count.version, talk,
    versions: versions.map(({ knows, taught, ...one }) => ({ ...one, heart: knows.filter((id) => lessons.some((lesson) => lesson.id === id)).length })),
    lessons: lessons.map(({ ways, was, ...lesson }) => ({ ...lesson, by: inHead(lesson) ? "heart" : "notebook" })),
    notebook: Math.min(100, Math.round((100 * inside().reduce((sum, lesson) => sum + weigh(lesson.ask + lesson.say), 0)) / NOTEBOOK)),
    practice: practice && { ids: practice.ids, doing: practice.doing, step: practice.step, steps: practice.steps, pace: practice.pace, soon: practice.soon, since: practice.since },
    waiting: waiting().length, trouble, asked, saved: saved ? Math.round(saved.look() * 100) : null, slow: saved ? isSpent(saved.look(), PROCESSORS) : false,
  };
}
function historyOf(messages, most) {
  if (!Array.isArray(messages) || messages.length === 0) throw new Refusal("Say something first.");
  const list = messages.slice(-most).map((m) => ({ role: m?.role === "assistant" ? "assistant" : "user", text: line(m?.text, 4000, m?.role === "assistant" ? undefined : "Say something first.") }));
  while (list[0]?.role === "assistant") list.shift();
  if (list.at(-1)?.role !== "user") throw new Refusal("Say something first.");
  /* The oldest go first when it is too much to read. */
  while (list.length > 1 && list.reduce((sum, m) => sum + weigh(m.text), 0) > HISTORY) list.splice(0, 2);
  return list;
}
async function speak(request, response, body) {
  const guest = body.guest === true, history = historyOf(body.messages, guest ? 8 : 24);
  if (speaking >= 6) throw new Refusal("It is talking to others right now. Try again in a moment.", 429);
  const gone = new AbortController();
  response.on("close", () => gone.abort());
  response.writeHead(200, { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" });
  const say = (value) => response.write(`${JSON.stringify(value)}\n`);
  let said = "";
  try {
    for await (const part of answerTo(history, { guest, words: guest ? 200 : 400, signal: gone.signal })) { if (part.word !== undefined) said += part.word; say(part); }
  } catch (error) { say({ error: error.message }); }
  const question = history.at(-1).text;
  if (said.trim() !== "") {
    if (guest) { asked = [...asked, { at: now(), ask: question, said: said.trim().slice(0, 600) }].slice(-KEPT_ASKED); write("asked.json", asked); }
    else { talk = [...talk, { role: "user", text: question, at: now() }, { role: "assistant", text: said.trim(), at: now() }].slice(-KEPT_TALK); write("talk.json", talk); }
  }
  response.end();
}
/** Questions and answers in a text, one pair after the other. */
async function ideas(text) {
  const found = [];
  await awake();
  for (const piece of text.match(/[^]{1,1400}(?=\n|$)|[^]{1,1400}/g)?.slice(0, 6) ?? []) {
    let out = "";
    await head.talk([{ role: "user", text: `${piece.trim()}\n\n---\nWrite down what is worth knowing in the text above, as questions somebody could ask and their answers. Use only what the text says, and its language. Every answer is one full sentence that makes sense by itself. At most 8. Like this:\nQ: question\nA: answer` }], { which: "came", heat: 0.3, words: 420, onWord: (word) => { out += word; } });
    for (const m of out.matchAll(/^\W*(?:Q|Question)\W*:\W*(.+?)\s*\n+\W*(?:A|Answer)\W*:\W*(.+?)\s*$/gim)) found.push({ ask: m[1].replace(/\*\*/g, "").trim(), say: m[2].replace(/\*\*/g, "").trim() });
  }
  return found.filter((one) => one.ask.length <= 300 && one.say.length <= 600).slice(0, 30);
}

async function goTo(n) {
  used = now();
  if (head) await head.load(n === 0 ? null : fileOf(n));
  count.version = n;
  for (const lesson of lessons) if (!inHead(lesson)) lesson.tries = Math.min(lesson.tries, TRIES - 1);
  saveVersions();
}
const posts = {
  async teach(body) {
    const ask = line(body.ask, 300, "Write the question."), say = line(body.say, 600, "Write the right answer."), same = lessons.find((lesson) => lesson.id === body.id) ?? lessons.find((lesson) => lesson.ask.toLowerCase() === ask.toLowerCase());
    if (same?.ask === ask && same.say === say) return;
    if (!same && lessons.length >= LESSONS) throw new Refusal(`It can hold ${LESSONS} lessons. Let it forget something first.`);
    if (practice && same && [...practice.ids, ...(practice.old ?? [])].includes(same.id)) halt(true);
    lessons = lessons.filter((lesson) => lesson !== same);
    /* A changed one is a new one: what it knows by heart of the old one does not count. */
    lessons.push({ id: (count.lessons += 1), ask, say, at: now(), tries: 0, ...(same && { was: [...(same.was ?? []), same.id] }) });
    saveCount();
    tidy();
    saveLessons();
    readAhead();
  },
  async forget(body) {
    const lesson = lessons.find((one) => one.id === body.id);
    if (!lesson) throw new Refusal("That lesson is gone already.", 404);
    const ids = [lesson.id, ...(lesson.was ?? [])], saw = (one) => one.taught.some((id) => ids.includes(id)), full = versions.some(saw);
    if (full || practice) halt(true);
    lessons = lessons.filter((one) => one !== lesson);
    /* What it knows by heart cannot be taken out of it again. So it goes back to before it practised that, every version that did
       is deleted, and what it learned since is waiting to be practised again. */
    if (full) {
      let n = count.version;
      while (n > 0 && versionOf(n) && saw(versionOf(n))) n = versionOf(n).base;
      if (n > 0 && !versionOf(n)) n = versions.filter((one) => one.n < count.version && !saw(one)).at(-1)?.n ?? 0;
      for (const one of versions.filter(saw)) rmSync(fileOf(one.n), { force: true });
      versions = versions.filter((one) => !saw(one));
      await goTo(n);
    }
    tidy(true);
    saveLessons();
    readAhead();
  },
  async practise(body) {
    if (body.now !== true) { halt(); used = now(); return; }
    if (practice) { practice.soon = true; practice.work?.pace(paceNow(practice)); return; }
    for (const lesson of lessons) if (!inHead(lesson) && lesson.tries >= TRIES) lesson.tries = TRIES - 1;
    if (waiting().length === 0) throw new Refusal("There is nothing to practise. Teach it something first.");
    practise(true);
  },
  async back(body) {
    const n = body.n;
    if (n !== 0 && !versions.some((one) => one.n === n && one.model === model?.id)) throw new Refusal("That version is not there any more.", 404);
    halt(true);
    await goTo(n);
    tidy(true);
    saveLessons();
    readAhead();
  },
  async self(body) {
    const was = { ...self };
    if (body.name !== undefined) self.name = line(body.name, 24, "Give it a name.");
    if (body.nature !== undefined) self.nature = line(body.nature, 600);
    if (typeof body.practise === "boolean") self.practise = body.practise;
    write("self.json", self);
    /* All of it began with who it is. */
    if (self.name !== was.name || self.nature !== was.nature) { halt(true); rmSync(SEEN, { recursive: true, force: true }); mkdirSync(SEEN, { recursive: true, mode: 0o700 }); readAhead(); }
  },
  async ideas(body) { return { ideas: await ideas(line(body.text, 8000, "Paste a text first.")) }; },
  async clear(body) { if (body.what === "asked") write("asked.json", (asked = [])); else write("talk.json", (talk = [])); },
  async wake() { awake().catch((error) => { trouble = { at: now(), message: error.message }; }); },
};

/** The usual way programs talk to a model, so that the owner's own can use it. */
async function completions(request, response, body) {
  const all = Array.isArray(body.messages) ? body.messages.map((m) => ({ role: m?.role, text: typeof m?.content === "string" ? m.content : (m?.content ?? []).map((part) => part?.text ?? "").join("") })) : [];
  const history = historyOf(all.filter((m) => m.role !== "system").map((m) => ({ role: m.role, text: m.text })), 24), rules = all.filter((m) => m.role === "system").map((m) => m.text).join("\n").slice(0, 3000);
  if (rules) history[0].text = `${rules}\n\n${history[0].text}`;
  const id = `chatcmpl-${now().toString(36)}`, created = Math.floor(now() / 1000), base = { id, created, model: self.name }, gone = new AbortController();
  response.on("close", () => gone.abort());
  let said = "", end = null;
  const options = { words: Math.min(1500, Number(body.max_tokens ?? body.max_completion_tokens) || 400), heat: Number.isFinite(body.temperature) ? Math.max(0, Math.min(1.5, body.temperature)) : 0.6, signal: gone.signal };
  if (body.stream === true) response.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store" });
  const event = (delta, finish = null) => response.write(`data: ${JSON.stringify({ ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
  for await (const part of answerTo(history, options)) {
    if (part.end) end = part.end;
    else if (body.stream === true) event({ content: part.word });
    else said += part.word;
  }
  const finish = end?.why === "length" ? "length" : "stop";
  if (body.stream === true) { event({}, finish); return response.end("data: [DONE]\n\n"); }
  send(response, 200, { ...base, object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: said }, finish_reason: finish }], usage: { prompt_tokens: end.read, completion_tokens: end.said, total_tokens: end.read + end.said } });
}

const send = (response, status, value) => { response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }); response.end(JSON.stringify(value)); };
async function bodyOf(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) { if ((size += chunk.length) > 256 * 1024) throw new Refusal("That is too long.", 413); chunks.push(chunk); }
  try { const value = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); if (value && typeof value === "object" && !Array.isArray(value)) return value; } catch { /* told below */ }
  throw new Refusal("That request could not be read.");
}
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://cubit");
  try {
    /* A page in somebody's browser cannot speak to it: those requests carry an Origin. */
    if (request.headers.origin) throw new Refusal("Only programs on this computer can talk to it.", 403);
    if (request.method === "GET" && pathname === "/state") return send(response, 200, state());
    if (request.method === "GET" && pathname === "/v1/models") return send(response, 200, { object: "list", data: [{ id: self.name, object: "model", owned_by: "you" }] });
    const file = /^\/version\/(\d{1,6})$/.exec(pathname);
    if (request.method === "GET" && file) {
      const one = versions.find((entry) => entry.n === Number(file[1]));
      if (!one) throw new Refusal("That version is not there any more.", 404);
      response.writeHead(200, { "content-type": "application/octet-stream", "content-length": one.bytes });
      return await pipeline(createReadStream(fileOf(one.n)), response);
    }
    if (request.method !== "POST") throw new Refusal("There is nothing here.", 404);
    const body = await bodyOf(request);
    if (pathname === "/talk") return await speak(request, response, body);
    if (pathname === "/v1/chat/completions") return await completions(request, response, body);
    const post = Object.hasOwn(posts, pathname.slice(1)) ? posts[pathname.slice(1)] : null;
    if (!post) throw new Refusal("There is nothing here.", 404);
    const extra = await post(body);
    send(response, 200, { ...state(), ...extra });
  } catch (error) {
    if (response.headersSent) return response.destroy();
    send(response, error.status ?? 500, { error: error.message });
  }
});
server.on("listening", () => { writeFileSync(at("running.json"), JSON.stringify({ pid: process.pid, port: server.address().port }), { mode: 0o600 }); });
server.on("error", (error) => { if (error.code === "EADDRINUSE" && !server.listening) server.listen(0, "127.0.0.1"); else process.exit(3); });
server.listen(Number(port), "127.0.0.1");
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => { head?.close(); process.exit(0); });
if (model && !count.met) prepare().then(() => { count.met = true; saveCount(); }, (error) => { trouble = { at: now(), message: error.message }; });
