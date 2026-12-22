#!/usr/bin/env node
/**
 * Reading the chain in block ranges (src/lib/token/scan.ts). Offline. The case that matters most happened live on
 * 2026-12-22: a node that was busy for a moment was answered with ever smaller ranges, and one read of 30 requests
 * became thousands.
 */
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");
const { cursorFrom, isTooWide, scanBlocks } = await import(pathToFileURL(path.join(ROOT, "src", "lib", "token", "scan.ts")).href);

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass += 1; console.log(`PASS ${name}`); } else { fail += 1; console.log(`FAIL ${name}${detail ? `: ${detail}` : ""}`); }
};

const HEAD = 3_000_000, LIMIT = 100_000;
/** A node that answers at most LIMIT blocks and is busy on the request numbers in `busy`. */
function node(busy = () => false) {
  const seen = { asked: 0, ranges: [], slept: [] };
  return {
    seen,
    ask: async (from, to) => {
      seen.asked += 1;
      if (busy(seen.asked)) throw new Error("rpc eth_getLogs answered 429");
      if (to - from + 1 > LIMIT) throw new Error(`rpc eth_getLogs: query spans ${to - from + 1} blocks, but only ${LIMIT} are allowed for this request`);
      return [from, to];
    },
    take: (range) => seen.ranges.push(range),
    sleep: async (ms) => void seen.slept.push(ms),
  };
}
const scan = (cursor, n, head = HEAD) => scanBlocks(cursor, head, n.ask, n.take, n.sleep);
const whole = (ranges, from, to) => ranges[0]?.[0] === from && ranges.at(-1)?.[1] === to && ranges.every(([f], i) => i === 0 || f === ranges[i - 1][1] + 1);

const calm = node(), c1 = cursorFrom(1, 400_000);
await scan(c1, calm);
check("a refused range is halved until it is accepted, and every block is read once, in order", c1.chunk === LIMIT && whole(calm.seen.ranges, 1, HEAD) && calm.seen.asked === 32, JSON.stringify([c1, calm.seen.asked]));

const flaky = node((i) => i % 3 === 0), c2 = cursorFrom(1, 400_000);
await scan(c2, flaky);
check("a node that is busy now and then does not shrink the range", c2.chunk === LIMIT && whole(flaky.seen.ranges, 1, HEAD) && flaky.seen.asked < 60, JSON.stringify([c2, flaky.seen.asked]));

const down = node((i) => i > 10), c3 = cursorFrom(1, 400_000);
const threw = await scan(c3, down).then(() => false, () => true);
const reached = c3.next;
check("a node that stays busy is given up on after four pauses, without shrinking the range", threw && c3.chunk === LIMIT && down.seen.slept.join() === "250,500,1000,2000" && down.seen.asked === 15);
const back = node();
await scan(c3, back);
check("the next scan goes on from where the last one stopped", reached > 1 && whole([...down.seen.ranges, ...back.seen.ranges], 1, HEAD) && back.seen.ranges[0][0] === reached);

const none = node();
await scan(c3, none);
check("with no new blocks nothing is asked", none.seen.asked === 0);
const never = { ask: async () => { throw new Error("block range too large"); }, take: () => undefined, sleep: async () => undefined };
check("a node that refuses every range ends in an error, not a loop", await scanBlocks(cursorFrom(1, 400_000), HEAD, never.ask, never.take, never.sleep).then(() => false, () => true));

const wide = ["rpc eth_getLogs: query spans 400000 blocks (1 to 2), but only 100000 are allowed for this request", "rpc eth_getLogs: query returned more than 10000 results", "range too large", "rpc eth_getLogs answered 413"];
const busy = ["rpc eth_getLogs answered 429", "rpc eth_getLogs answered 503", "rpc eth_getLogs: rate limit exceeded", "rpc eth_getLogs: Too Many Requests", "fetch failed", "The operation was aborted due to timeout", "rpc eth_getLogs: no result", "rpc eth_getLogs: one of the blocks specified in filter cannot be found"];
check("refused ranges are told apart from a busy or unreachable node", wide.every((m) => isTooWide(new Error(m))) && busy.every((m) => !isTooWide(new Error(m))), JSON.stringify([wide.filter((m) => !isTooWide(m)), busy.filter((m) => isTooWide(m))]));

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
