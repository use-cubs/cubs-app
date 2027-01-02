/**
 * How much processor time a shared computer has saved up.
 *
 * A computer with shared processors may always use a sixteenth of each. What it does not use is saved, up to 500 seconds for
 * each processor, and spent when it works harder than that. Once the savings are gone everything on it is slow, its owner's own
 * work as well. So practising, which can wait, only takes from savings that are large enough, and keeps its hands off the rest.
 * When somebody asked for it, it takes nearly all, and leaves enough for a few quick answers.
 *
 * The computer does not say what it has saved. It does say what it used since it started, and that is enough to keep count.
 */
import { existsSync, readFileSync } from "node:fs";

const PROC = process.env.CUBIT_PROC ?? "/proc", SHARE = 1 / 16, MOST = 500, AT_START = 50, TICKS = 100;

/** Seconds of work that a few quick answers take. A larger computer has saved more, but an answer is not more work there. */
const FEW = 20;
/**
 * Whether practising may go on with this much left: a part of the most that so many processors can save. It begins again a
 * little higher, or it would stop and start all the time.
 */
export function maySpend(left, asked, atWork, processors) {
  const all = MOST * processors, [stop, start] = asked ? [FEW / all, (FEW + 15) / all] : [0.25, 0.35];
  return left > (atWork ? stop : start);
}
/** Whether so little is left that even the next answers are slow. */
export const isSpent = (left, processors) => left * MOST * processors <= FEW / 2;

/** Seconds the processors worked since the start, seconds they were held back, and seconds since the start. */
export function readClock(stat = readFileSync(`${PROC}/stat`, "utf8"), uptime = readFileSync(`${PROC}/uptime`, "utf8")) {
  const [user, nice, system, , , irq, softirq, steal] = stat.slice(0, stat.indexOf("\n")).trim().split(/\s+/).slice(1).map(Number);
  return { worked: (user + nice + system + irq + softirq) / TICKS, heldBack: steal / TICKS, up: Number.parseFloat(uptime) };
}

export class Saved {
  #last; #saved;
  constructor(processors, clock = readClock()) {
    this.most = MOST * processors;
    this.share = SHARE * processors;
    this.#saved = Math.max(0, Math.min(this.most, AT_START * processors + this.share * clock.up - clock.worked));
    this.#last = clock;
  }
  /** Counts on to now. Held back for a good part of the time means that nothing is left, whatever the count says. */
  look(clock = readClock()) {
    const time = clock.up - this.#last.up, worked = clock.worked - this.#last.worked, heldBack = clock.heldBack - this.#last.heldBack;
    if (time > 0) {
      this.#saved = Math.max(0, Math.min(this.most, this.#saved + this.share * time - worked));
      if (time >= 2 && heldBack > 0.25 * (worked + heldBack) && heldBack > 0.2 * time) this.#saved = 0;
      this.#last = clock;
    }
    return this.#saved / this.most;
  }
}
/** Null on a computer that does not tell what it used. */
export const keepCount = (processors) => (existsSync(`${PROC}/stat`) ? new Saved(processors) : null);
