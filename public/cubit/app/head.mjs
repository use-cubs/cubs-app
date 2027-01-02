/**
 * Speaking with a Cubit's head (engine/main.cpp): one running engine, asked by name, answering with promises.
 *
 * The engine does one thing at a time. Talking goes first; practising waits in between two layers of its work.
 */
import { spawn } from "node:child_process";

const PART = "\x1e", FIELD = "\x1f";
/** What people write, without the two characters that divide parts. */
const plain = (text) => String(text).replace(/[\x1e\x1f]/g, " ");

export class Head {
  #child; #next = 1; #asked = new Map(); #left = Buffer.alloc(0); #ready;
  /** Rejects or resolves once the model is open. */
  ready;

  /** `command`: the engine with what it is started with: [engine, model, threads, conversations]. */
  constructor([program, ...args]) {
    this.#child = spawn(program, args.map(String), { stdio: ["pipe", "pipe", "ignore"] });
    this.ready = new Promise((resolve, reject) => { this.#ready = { resolve, reject }; });
    this.ready.catch(() => {});
    this.#child.stdout.on("data", (data) => this.#hear(data));
    this.#child.stdin.on("error", () => {});
    const gone = (why) => { this.gone ??= why; this.#ready.reject(new Error(why)); for (const { reject } of this.#asked.values()) reject(new Error(why)); this.#asked.clear(); };
    this.#child.on("error", () => gone("The engine could not be started."));
    this.#child.on("exit", (code, signal) => gone(signal === "SIGKILL" ? "The engine ran out of memory." : `The engine ended (${code ?? signal}).`));
  }

  close() { this.#child.kill(); }

  #hear(data) {
    this.#left = this.#left.length ? Buffer.concat([this.#left, data]) : data;
    for (;;) {
      const line = this.#left.indexOf(10);
      if (line === -1) return;
      const [bytes, what, id, ...rest] = this.#left.toString("utf8", 0, line).split(" "), end = line + 1 + Number(bytes);
      if (this.#left.length < end) return;
      const text = this.#left.toString("utf8", line + 1, end);
      this.#left = this.#left.subarray(end);
      if (what === "ready") { this.#ready.resolve({ layers: Number(rest[0]), width: Number(rest[1]), room: Number(rest[2]), threads: Number(rest[3]) }); continue; }
      if (what === "trouble" && id === "0") { this.gone = text; this.#ready.reject(new Error(text)); continue; }
      const asked = this.#asked.get(Number(id));
      if (!asked) continue;
      if (what === "word") asked.onWord?.(text);
      else if (what === "step") asked.onStep?.({ step: Number(rest[0]), steps: Number(rest[1]), off: Number(rest[2]), moved: Number(rest[3]), ms: Number(rest[4]) });
      else {
        this.#asked.delete(Number(id));
        if (what === "trouble") asked.reject(new Error(text));
        else if (what === "end") asked.resolve({ why: rest[0], read: Number(rest[1]), known: Number(rest[2]), said: Number(rest[3]), readMs: Number(rest[4]), saidMs: Number(rest[5]), off: Number(rest[6]) });
        else asked.resolve(Number(rest[0]));
      }
    }
  }

  #ask(what, numbers, text, on = {}) {
    const id = this.#next++;
    const body = Buffer.from(text, "utf8");
    const done = new Promise((resolve, reject) => {
      if (this.gone) return reject(new Error(this.gone));
      this.#asked.set(id, { resolve, reject, ...on });
      this.#child.stdin.write(`${body.length} ${what} ${id}${numbers.map((n) => ` ${n}`).join("")}\n`);
      this.#child.stdin.write(body);
    });
    return Object.assign(done, { id, stop: () => this.#tell("stop", id) });
  }
  #tell(what, id, ...numbers) { if (this.#asked.has(id)) this.#child.stdin.write(`0 ${what} ${id}${numbers.map((n) => ` ${n}`).join("")}\n`); }

  /**
   * Answers a conversation: [{ role: "system" | "user" | "assistant", text, own }]. `which`: what it knows, what it is practising,
   * or as it came. Of the system text, `text` is read once and kept, and `own` belongs to this conversation. A conversation
   * with nothing but a system text is read and not answered, so that the next one that starts with it is answered sooner.
   */
  talk(messages, { onWord, heat = 0.6, most = 0.8, of = 20, again = 1.05, words = 300, which = "knows" } = {}) {
    return this.#ask("talk", [heat, most, of, again, words, ["knows", "practises", "came"].indexOf(which)], messages.map((m) => `${m.role[0]}${plain(m.text)}${m.own ? `${FIELD}${plain(m.own)}` : ""}`).join(PART), { onWord });
  }
  /** What it knows from now on: a file that `keep` wrote, or nothing. */
  load(file) { return this.#ask("load", [], file ?? ""); }
  /**
   * Practises: lessons and everyday talk as { system, ask, say }, from what it knows or from a file, `done` steps into it, and no
   * longer than until a whole round was less than `enough` off. What came of it is asked with `which: "practises"`, and written
   * down with `keep`, also in the middle.
   */
  learn(lessons, talk, { steps, done = 0, from = null, each = 4, holds = 2, weight = 40, rate = 1e-3, rank = 16, layers = 6, enough = 0, pace = 1, seed = 1, onStep } = {}) {
    const part = (kind) => (l) => `${kind}${plain(l.system ?? "")}${FIELD}${plain(l.ask)}${FIELD}${plain(l.say)}`;
    const work = this.#ask("learn", [steps, each, holds, weight, rate, rank, layers, pace, seed, done, enough], [...(from ? [`f${from}`] : []), ...lessons.map(part("l")), ...talk.map(part("h"))].join(PART), { onStep });
    /** The share of one processor it may use from now on. Nothing: it rests until it is told otherwise. */
    return Object.assign(work, { pace: (share) => this.#tell("pace", work.id, share) });
  }
  keep(file) { return this.#ask("keep", [], file); }
  /** How far off an answer is, from 0. */
  off(lesson, which = "knows") { return this.#ask("off", [["knows", "practises", "came"].indexOf(which)], `${plain(lesson.system ?? "")}${FIELD}${plain(lesson.ask)}${FIELD}${plain(lesson.say)}`); }
}
