#!/usr/bin/env node
/**
 * The leaderboard (src/lib/token/leaderboard.ts): what counts as a burn and a win, the ranking, and reading the chain
 * with a node that refuses wide ranges. Runs offline with made-up logs.
 */
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");
const lb = await import(pathToFileURL(path.join(ROOT, "src", "lib", "token", "leaderboard.ts")).href);

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass += 1; console.log(`PASS ${name}`); } else { fail += 1; console.log(`FAIL ${name}${detail ? `: ${detail}` : ""}`); }
};

const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const PAY = "0x699812fb26607478b9c1ee5a765499c44131ee8f";
const TURBO = "0x2fafe4c337894f9a4247c5702be95c9c1f39650b";
const A = "0x" + "a".repeat(40), B = "0x" + "b".repeat(40), C = "0x" + "c".repeat(40);
const topic = (a) => "0x" + "0".repeat(24) + a.slice(2);
const hex = (n) => "0x" + BigInt(n).toString(16);
let n = 0;
const log = (from, to, value, extra = {}) => ({ topics: [TRANSFER, topic(from), topic(to)], data: hex(value), transactionHash: "0x" + (++n).toString(16).padStart(64, "0"), logIndex: "0x0", ...extra });

const sent = lb.emptySent();
const repeated = log(A, PAY, 1000);
lb.applySent(sent, [repeated, repeated, log(A, TURBO, 400), log(B, PAY, 4000), log(PAY, C, 999), log(A, B, 777), { ...log(C, PAY, 5), topics: [TRANSFER, topic(C)] }, { ...log(C, PAY, 5), topics: ["0x" + "1".repeat(64), topic(C), topic(PAY)] }], { pay: PAY, turbo: TURBO });
check("a log read twice counts once; only transfers into the two contracts count", sent.pay.get(A) === 1000n && sent.turbo.get(A) === 400n && sent.pay.get(B) === 4000n && !sent.pay.has(PAY) && !sent.pay.has(C), JSON.stringify([...sent.pay].map(([k, v]) => [k, String(v)])));

const bounty = (over) => ({ id: 1, poster: A, amount: "1000", deadline: 0, title: "", link: null, status: "paid", submissions: [], winner: C, paid: "950", burned: "25", byCubs: false, postedBlock: 1, postedTx: "0x", settledTx: "0x", ...over });
const bounties = [bounty({}), bounty({ id: 2, poster: B.toUpperCase().replace("0X", "0x"), winner: C, paid: "1900", burned: "50" }), bounty({ id: 3, status: "refunded", winner: null, paid: null, burned: null }), bounty({ id: 4, status: "open", winner: null, paid: null, burned: null })];
const burned = lb.burnsBy(sent, bounties);
check("burns: 25% of what was paid for credit, 50% of Turbo, and the burned fee of each paid bounty its poster posted", burned.get(A) === 250n + 200n + 25n && burned.get(B) === 1000n + 50n, JSON.stringify([...burned].map(([k, v]) => [k, String(v)])));
const won = lb.winsBy(bounties);
check("wins: paid bounties only, summed per winner, with a count", won.get(C)?.paid === 2850n && won.get(C)?.wins === 2 && won.size === 1);

const rows = lb.rank(new Map([[A, 5n * 10n ** 18n], [B, 9n * 10n ** 18n], [C, 5n * 10n ** 18n], ["0x" + "d".repeat(40), 0n]]), 10, 10n ** 18n, { [B]: "Cubs deployer" });
check("ranked largest first, ties by address, zero dropped, whole tokens, labels kept", rows.map((r) => `${r.address[2]}${r.amount}`).join(",") === "b9,a5,c5" && rows[0].label === "Cubs deployer" && rows[1].label === undefined);
check("the cut keeps the top N", lb.rank(new Map([[A, 3n], [B, 2n], [C, 1n]]), 2, 1n).length === 2);

/* A node that refuses any range over 1000 blocks: the index halves until it is answered, then reads every block once. */
const asked = [];
const fakeFetch = async (_url, init) => {
  const body = JSON.parse(init.body);
  if (body.method === "eth_blockNumber") return new Response(JSON.stringify({ result: hex(5000) }));
  const q = body.params[0];
  const from = Number(BigInt(q.fromBlock)), to = Number(BigInt(q.toBlock));
  if (to - from >= 1000) return new Response(JSON.stringify({ error: { message: "range too large" } }));
  asked.push([from, to]);
  const logs = from <= 1200 && 1200 <= to ? [log(A, PAY, 8)] : [];
  return new Response(JSON.stringify({ result: logs }));
};
const index = new lb.SentIndex({ rpc: "http://rpc", token: "0x" + "e".repeat(40), pay: PAY, turbo: TURBO, fromBlock: 100, chunk: 4000, fetchImpl: fakeFetch });
await index.refresh();
const covered = asked.every(([f, t], i) => i === 0 ? f === 100 : f === asked[i - 1][1] + 1) && asked.at(-1)[1] === 5000;
check("a node that refuses a wide range is asked again narrower, and every block is read once", covered && index.sent.pay.get(A) === 8n, JSON.stringify(asked.slice(0, 3)));
await index.refresh();
check("a second refresh with no new blocks reads nothing again", index.sent.pay.get(A) === 8n);

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
