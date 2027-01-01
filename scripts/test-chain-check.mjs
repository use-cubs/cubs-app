#!/usr/bin/env node
/**
 * The check on /check/ must be able to fail. Each row is run against a stand-in for the chain and for our own site,
 * first with figures that agree, then with one side changed, then with one side silent.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");
const load = (...parts) => import(pathToFileURL(path.join(ROOT, ...parts)).href);
const { runCheck, summary, compare, amountText, ROW_IDS, CALLS, TRANSFER, BATCH_PAID } = await load("src", "lib", "token", "chain-check.ts");
const { brand } = await load("brand.config.ts");
const { TRANSFER_TOPIC } = await load("src", "lib", "token", "holders.ts");

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else {
    fail += 1;
    console.log(`[FAIL] ${name}${detail ? ` — ${detail}` : ""}`);
  }
};

const t = brand.token;
const config = { rpc: t.rpc, token: t.contract, dead: t.payBurnAddress, payContract: t.payContract, buybackWallet: t.buybackWallet, shareContract: t.shareContract, payoutContract: t.payoutContract, payoutBlock: t.payoutContractBlock, fromBlock: t.launchBlock, decimals: 18, supply: t.supply, burnPercent: 25, sharePercent: t.sharePercent };
const E = 10n ** 18n;
const word = (n) => BigInt(n).toString(16).padStart(64, "0");
const pad = (a) => `0x${a.slice(2).toLowerCase().padStart(64, "0")}`;
const BLOCK = 146_000_000;

/** A world where both sides agree. `change` edits it before a run. */
function world(change = () => {}) {
  const w = {
    site: {
      "/api/token/holders": { ok: true, burned: { amount: 14_606_841, percent: 1.4606 }, block: BLOCK },
      "/api/token/burns": { ok: true, burned: 30_160.31, block: BLOCK },
      "/api/token/buybacks": { ok: true, burned: 164_135.48, block: BLOCK },
      "/api/token/share": { ok: true, cubs: "749926387255149992307635", wei: "62962900327920876" },
    },
    supply: BigInt(t.supply) * E,
    dead: 14_606_841n * E + 9n * (E / 10n),
    pay: [25n * E, 30_135_310_669n * (E / 1_000_000n)],
    buy: [164_135_486n * (E / 1000n)],
    batches: [7918377726827678n, 55044522601093198n],
    totalPaid: 749926387255149992307635n,
    burnBps: 2500n,
    holderBps: 2500n,
    refuse: () => false,
    asked: [],
    open: 0,
    mostOpen: 0,
  };
  change(w);
  w.fetch = async (url, init) => {
    if (url.startsWith("/")) {
      const body = w.site[url];
      return new Response(JSON.stringify(body ?? { ok: false }), { status: body ? 200 : 503 });
    }
    w.open += 1;
    w.mostOpen = Math.max(w.mostOpen, w.open);
    await new Promise((r) => setTimeout(r, 1));
    w.open -= 1;
    const { method, params } = JSON.parse(init.body);
    w.asked.push({ url, method, params, init });
    if (w.refuse(method, params, w.asked.length)) return new Response(JSON.stringify({ error: { message: "Too Many Requests" } }), { status: 429 });
    const say = (result) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
    const [q] = params;
    if (method === "eth_call") {
      const to = q.to.toLowerCase();
      if (to === t.contract.toLowerCase() && q.data === CALLS.totalSupply) return say(`0x${word(w.supply)}`);
      if (to === t.contract.toLowerCase() && q.data === CALLS.balanceOf + pad(t.payBurnAddress).slice(2)) return say(`0x${word(w.dead)}`);
      if (to === t.payContract.toLowerCase() && q.data === CALLS.BURN_BPS) return say(`0x${word(w.burnBps)}`);
      if (to === t.shareContract.toLowerCase() && q.data === CALLS.HOLDER_BPS) return say(`0x${word(w.holderBps)}`);
      if (to === t.payoutContract.toLowerCase() && q.data === CALLS.totalPaid) return say(`0x${word(w.totalPaid)}`);
      return say("0x");
    }
    const logs = (list, tail = "") => say(list.map((n) => ({ data: `0x${word(n)}${tail}` })));
    if (q.address === t.shareContract && q.topics[0] === BATCH_PAID) return logs(w.batches, word(123n));
    if (q.address === t.contract && q.topics[0] === TRANSFER && q.topics[2] === pad(t.payBurnAddress)) {
      if (q.topics[1] === pad(t.payContract)) return logs(w.pay);
      if (q.topics[1] === pad(t.buybackWallet)) return logs(w.buy);
    }
    return say([]);
  };
  return w;
}
const run = async (w) => {
  const seen = [];
  const rows = await runCheck(config, (row) => seen.push(row.id), w.fetch, async () => {});
  return { rows, seen, by: Object.fromEntries(rows.map((r) => [r.id, r])) };
};

console.log("== both sides agree ==");
{
  const w = world();
  const { rows, seen, by } = await run(w);
  for (const row of rows) check(`${row.id} matches`, row.state === "match", JSON.stringify(row));
  check("every row is reported once, in the end too", rows.map((r) => r.id).join() === ROW_IDS.join() && [...seen].sort().join() === [...ROW_IDS].sort().join());
  check("the summary says so", summary(rows).text === `${ROW_IDS.length} of ${ROW_IDS.length} match`);
  check("amounts are cut, not rounded up", by.burned.chain === "14,606,841" && by.buyback.chain === "164,135.48" && by.holders.chain === "749,926.38" && by.holdersEth.chain === "0.062962 ETH", JSON.stringify(by));
  check("the node is asked one question at a time", w.mostOpen === 1, String(w.mostOpen));
  check("it asks only the chain's node", w.asked.every((a) => a.url === t.rpc));
  check("it sends no cookie and no referrer", w.asked.every((a) => a.init.credentials === "omit" && a.init.referrerPolicy === "no-referrer"));
  const upTo = w.asked.filter((a) => a.method === "eth_getLogs" && a.params[0].address === t.contract).map((a) => a.params[0]);
  check("burns are read from the first block to the block the site counted to", upTo.length === 2 && upTo.every((q) => Number(q.toBlock) === BLOCK && Number(q.fromBlock) === t.launchBlock));
  const inEth = w.asked.filter((a) => a.method === "eth_getLogs" && a.params[0].address === t.shareContract).map((a) => a.params[0]);
  check("ETH payouts are read up to the block the payout contract began in: what the fee contract sends after it goes there", inEth.length === 1 && Number(inEth[0].fromBlock) === t.launchBlock && Number(inEth[0].toBlock) === t.payoutContractBlock && t.payoutContractBlock > t.launchBlock);
}

console.log("== one side is wrong ==");
const lies = {
  supply: (w) => (w.supply += E),
  burned: (w) => (w.site["/api/token/holders"].burned.amount += 1),
  payments: (w) => (w.site["/api/token/burns"].burned += 0.01),
  buyback: (w) => w.buy.push(E),
  payBps: (w) => (w.burnBps = 2400n),
  holders: (w) => (w.totalPaid -= E),
  holdersEth: (w) => (w.site["/api/token/share"].wei = "72962900327920876"),
  shareBps: (w) => (w.holderBps = 2501n),
};
check("every row has a lie to catch", Object.keys(lies).sort().join() === [...ROW_IDS].sort().join());
for (const [id, lie] of Object.entries(lies)) {
  const { rows, by } = await run(world(lie));
  check(`a wrong ${id} is caught, and only it`, by[id].state === "differs" && rows.filter((r) => r.state !== "match").length === 1, JSON.stringify(rows.filter((r) => r.state !== "match")));
  check(`and the summary says it (${id})`, summary(rows).state === "differs" && summary(rows).text === `1 of ${ROW_IDS.length} differ`);
}

console.log("== one side is silent ==");
{
  const down = await run(world((w) => (w.refuse = () => true)));
  check("a node that never answers gives no match", down.rows.every((r) => r.state === "unread" && r.chain === null));
  check("and the summary does not claim one", summary(down.rows).state === "unread" && summary(down.rows).text.startsWith("0 of"));
  const mute = await run(world((w) => (w.site = {})));
  check("our site not answering is not a match", ["burned", "payments", "buyback", "holders", "holdersEth"].every((id) => mute.by[id].state === "unread" && mute.by[id].site === null));
  const busy = world((w) => (w.refuse = (_m, _p, n) => n % 3 === 1));
  check("a refused question is asked again", (await run(busy)).rows.every((r) => r.state === "match"));
  const gone = await run(world((w) => (w.site["/api/token/burns"] = { ok: true, burned: 0, block: BLOCK })));
  check("a burn the site leaves out is a difference", gone.by.payments.state === "differs");
  const empty = { ...config, payContract: "0x0000000000000000000000000000000000000001" };
  const rows = await runCheck(empty, () => {}, world().fetch, async () => {});
  check("an address with no contract is not read as zero", rows.find((r) => r.id === "payBps").state === "unread");
}

console.log("== small parts ==");
check("no thousands are lost", amountText(1_234_567n * E + E / 20n, 18, 2) === "1,234,567.05" && amountText(0n, 18, 2) === "0");
check("null is never a match", compare("supply", null, null).state === "unread");
check("it reads the same event as the server", TRANSFER === TRANSFER_TOPIC);
{
  const source = async (n) => readFile(path.join(ROOT, "contracts", "src", n), "utf8");
  check("the contracts have the constants it asks for", /uint256 public constant BURN_BPS/.test(await source("CubsPaymentSplitter.sol")) && /uint256 public constant HOLDER_BPS/.test(await source("CubsHolderShare.sol")));
  check("the payout contract keeps the count it asks for", /uint256 public totalPaid;/.test(await source("CubsHolderPayout.sol")));
  check("the payout event is the one it adds up", (await source("CubsHolderShare.sol")).includes("event BatchPaid(uint256 indexed batch, uint256 paid, uint256 networkFee);"));
  const page = await readFile(path.join(ROOT, "src", "pages", "check.astro"), "utf8");
  check("the page has a row for each check", ROW_IDS.every((id) => page.includes(`{ id: "${id}", `)));
  check("nothing is asked before a press", /if \(location\.hash === "#now"\) void check\(\);/.test(page) && (page.match(/void check\(\)/g) ?? []).length === 2);
}

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
