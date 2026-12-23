/**
 * Sharing the $CUBS trading fees with the people who hold $CUBS (contracts/src/CubsHolderShare.sol,
 * db/034_holder_share.sql). deploy/cubs-holder-share.timer runs it once a day through src/holder-share/main.ts.
 *
 * Pons pays the creator's part of every trading fee to the contract. The contract sends 75% on to the Cubs wallet and
 * keeps 25% in a pot. This module shares the pot out for the 24 hours that ended at 12:00 UTC.
 *
 * Who gets what: a wallet counts with the lowest amount it had at the end of any block in those 24 hours, adding what
 * it has staked. $CUBS bought, borrowed or moved in during that time counts from the next payout, so buying just before
 * one earns nothing. Below `min` earns nothing. Contracts and the wallets in `leftOut` do not count. The pot is split in
 * proportion and every share is rounded down.
 *
 * It cannot cost more than the fees brought in. The contract pays from the pot only, and the network's own fees come out
 * of the pot too. If those would take more than 5% of it, the pot waits for the next day.
 *
 * Nobody is paid twice. A payout is written to the database before anything is sent, every batch has a number, and the
 * contract takes each number once. What a run leaves unfinished, the next run finishes.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Pool } from "pg";
import { readState, writeState } from "../site-state.ts";
import { addr, word } from "./evm-client.ts";
import { addressOf, applyTransfers, isContractCode, TRANSFER_TOPIC } from "./holders.ts";
import { cursorFrom, scanBlocks } from "./scan.ts";
import { DAY_MS, dayOf, parseStakeLog, splitByWeight, STAKED_TOPIC, UNSTAKED_TOPIC, type ChainLog } from "./staking.ts";

const COLLECTED_TOPIC = "0x8f0c3d4726e2d22ccf850efced91f2d0c1bea40229449223d795a6cff3276236";
const PAID_TOPIC = "0x4f2d18324ee95128de091ed2adc501295479000ce4c2cec607aeb1b67e189e2f";
const SKIPPED_TOPIC = "0x7d97edec1e1f4d9cce71aef7b28e745baf5e21d4caf8cc15f9c90a3c232c472b";
const BATCH_PAID_TOPIC = "0x8e2558716a4569cb0d0f5d5be2ee1f8433ae71cd290a38e799c4898eb5f344cd";
const BALANCE_OF = "0x70a08231";
const STAKED = "0x98807d84";
const TOTAL_STAKED = "0x817b1cd2";
const COLLECT = "0xe5225381";
const POT = "0x4ba2363a";
const NEXT_BATCH = "0xe7c51f1b";
const PAY = "0xced5b6b7";
const ZERO = `0x${"0".repeat(40)}`;

/** Blocks left unread at the tip, about two seconds on Robinhood Chain. */
const CONFIRMATIONS = 20;
/** The widest range the node answers when one question names two contracts. */
const CHUNK = 100_000;
/** Payments in one transaction. The most they can cost together is a fifth of the chain's limit for one. */
const BATCH_SIZE = 150;
/** The most gas a payment and a batch can take: a refused payment, or the first ETH an address ever gets. */
const GAS_PER_PAYMENT = 45_000n;
const GAS_PER_BATCH = 120_000n;
/** The contract's own cap on network fees, in hundredths of a percent of what a batch pays. */
const MAX_NETWORK_FEE_BPS = 500n;
/** What the payer keeps for network fees. Each batch tops it back up to this and never above it. */
const PAYER_FLOAT = 10n ** 15n;
const LEDGER_KEY = "holder_share_ledger";

export interface ShareConfig {
  token: string;
  staking: string;
  /** The contract the trading fees go to. */
  share: string;
  /** Where Pons keeps them until the contract claims them. */
  escrow: string;
  /** The wallet that sends the payouts. */
  payer: string;
  /** The block of the first $CUBS transfer. */
  launchBlock: number;
  /** A wallet with less than this earns nothing. In the token's smallest unit, like every amount here. */
  min: bigint;
  /** Lower case. */
  leftOut: ReadonlySet<string>;
}

type Call = [method: string, params: unknown[]];

export interface ChainNode {
  ask<T>(method: string, params: unknown[]): Promise<T>;
  /** Several questions in one request, answered in the same order. */
  askAll<T>(calls: Call[]): Promise<T[]>;
}

export interface Receipt {
  status: string;
  transactionHash: string;
  logs: ChainLog[];
}

export interface ShareDeps {
  pool: Pool;
  config: ShareConfig;
  node: ChainNode;
  /** Sends a transaction from the payer and waits until it is in a block. */
  send: (to: string, data: string) => Promise<Receipt>;
  now?: () => number;
  log?: (line: string) => void;
}

export interface Payment {
  wallet: string;
  counted: bigint;
  amount: bigint;
}

const hex = (n: number) => `0x${n.toString(16)}`;

/* ── the rule ───────────────────────────────────────────────────────────────── */

/** What every wallet had at the end of `block`: in the wallet itself, and staked. */
export interface Ledger {
  block: number;
  held: Map<string, bigint>;
  staked: Map<string, bigint>;
}

const totalOf = (ledger: Ledger, wallet: string) => (ledger.held.get(wallet) ?? 0n) + (ledger.staked.get(wallet) ?? 0n);

export function totals(ledger: Ledger): Map<string, bigint> {
  return new Map([...new Set([...ledger.held.keys(), ...ledger.staked.keys()])].map((wallet) => [wallet, totalOf(ledger, wallet)]));
}

/**
 * Applies logs in chain order. `lowest` holds what each wallet had when the 24 hours began; after each block it is
 * lowered to what the wallet has then. Looking only at the end of a block means that staking, which moves the tokens
 * out of the wallet and counts them as staked in the same transaction, changes nothing.
 */
export function applyLogs(ledger: Ledger, logs: readonly ChainLog[], config: Pick<ShareConfig, "token" | "staking">, lowest?: Map<string, bigint>): void {
  let touched = new Set<string>();
  logs.forEach((log, i) => {
    if (log.address.toLowerCase() === config.token.toLowerCase()) {
      applyTransfers(ledger.held, [log]);
      for (const topic of log.topics.slice(1, 3)) touched.add(addressOf(topic));
    } else {
      const event = parseStakeLog(log, config.staking);
      if (event && event.balance !== null) {
        ledger.staked.set(event.wallet, event.balance);
        touched.add(event.wallet);
      }
    }
    if (logs[i + 1]?.blockNumber === log.blockNumber) return;
    for (const wallet of touched) {
      const floor = lowest?.get(wallet);
      const now = totalOf(ledger, wallet);
      if (floor !== undefined && now < floor) lowest!.set(wallet, now);
    }
    touched = new Set();
  });
}

/** The most recent 12:00 UTC, in milliseconds. */
export const lastCutoff = (now: number) => Math.floor((now - DAY_MS / 2) / DAY_MS) * DAY_MS + DAY_MS / 2;

/**
 * Splits the pot over the wallets, largest first. The most the network can charge for sending it is kept back; the part
 * of that which is not needed stays in the pot. Empty when nobody counts or when that charge is above 5% of the pot.
 */
export function planPayments(pot: bigint, counted: ReadonlyMap<string, bigint>, gasPrice: bigint): Payment[] {
  const batches = BigInt(Math.ceil(counted.size / BATCH_SIZE));
  const network = gasPrice * (batches * GAS_PER_BATCH + BigInt(counted.size) * GAS_PER_PAYMENT);
  if (network * 10_000n > pot * MAX_NETWORK_FEE_BPS) return [];
  const shares = splitByWeight(pot - network, new Map(counted));
  return [...shares]
    .map(([wallet, amount]) => ({ wallet, counted: counted.get(wallet)!, amount }))
    .filter((p) => p.amount > 0n)
    .sort((a, b) => (a.amount === b.amount ? a.wallet.localeCompare(b.wallet) : a.amount > b.amount ? -1 : 1));
}

/** Calldata for pay(uint256 batch, address[] holders, uint256[] amounts, uint256 networkFee). */
export function encodePay(batch: bigint, payments: readonly Payment[], networkFee: bigint): string {
  const count = word(BigInt(payments.length));
  const holders = count + payments.map((p) => addr(p.wallet)).join("");
  const amounts = count + payments.map((p) => word(p.amount)).join("");
  const head = 4 * 32;
  return PAY + word(batch) + word(BigInt(head)) + word(BigInt(head + holders.length / 2)) + word(networkFee) + holders + amounts;
}

/* ── the chain ──────────────────────────────────────────────────────────────── */

interface Reply {
  id: number;
  result?: unknown;
  error?: { message?: string };
}

interface NodeOptions {
  /** How long to wait after each question. The public node refuses more than about 200 in a few seconds, however they are grouped. */
  msPerCall?: number;
  /** How long to wait before each further try when the node is busy or unreachable. */
  pausesMs?: readonly number[];
  fetchImpl?: typeof fetch;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A node to ask. Without options it neither waits nor tries again, which is what a page wants. */
export function chainNode(url: string, { msPerCall = 0, pausesMs = [], fetchImpl = fetch }: NodeOptions = {}): ChainNode {
  const post = async (body: string): Promise<Reply[] | Reply> => {
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await fetchImpl(url, { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(30_000) });
        if (!response.ok) throw new Error(`the node answered ${response.status}`);
        return (await response.json()) as Reply[] | Reply;
      } catch (error) {
        const pause = pausesMs[attempt];
        if (pause === undefined) throw error;
        await sleep(pause);
      }
    }
  };
  const askAll = async <T>(calls: Call[]): Promise<T[]> => {
    const out: T[] = [];
    for (let i = 0; i < calls.length; i += 50) {
      const part = calls.slice(i, i + 50);
      const body = await post(JSON.stringify(part.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))));
      if (!Array.isArray(body)) throw new Error(`the node answered: ${body.error?.message ?? "nothing"}`);
      const replies = new Map(body.map((reply) => [reply.id, reply]));
      part.forEach(([method], id) => {
        const reply = replies.get(id);
        if (!reply || reply.error || reply.result === undefined) throw new Error(`${method}: ${reply?.error?.message ?? "no answer"}`);
        out.push(reply.result as T);
      });
      if (msPerCall) await sleep(msPerCall * part.length);
    }
    return out;
  };
  return { askAll, ask: async <T>(method: string, params: unknown[]) => (await askAll<T>([[method, params]]))[0]! };
}

/** Sends with Foundry's cast, which opens the payer's encrypted key file itself: the key never enters this process. */
export function castSender(options: { cast: string; rpc: string; chainId: number; keystore: string; passwordFile: string }): ShareDeps["send"] {
  const run = promisify(execFile);
  return async (to, data) => {
    const args = ["send", to, data, "--json", "--rpc-url", options.rpc, "--chain", String(options.chainId), "--keystore", options.keystore, "--password-file", options.passwordFile];
    const { stdout } = await run(options.cast, args, { timeout: 180_000, maxBuffer: 16 * 1024 * 1024 }).catch((error: { stderr?: string; message: string }) => {
      throw new Error(`cast: ${(error.stderr || error.message).trim().slice(0, 300)}`);
    });
    return JSON.parse(stdout) as Receipt;
  };
}

/**
 * The last block before `time` (in seconds), between `low`, which is before it, and `high`. Asks for the times of seven
 * evenly spaced blocks at once, so millions of blocks take eight requests. Block times never go backwards.
 */
export async function lastBlockBefore(time: number, low: number, high: number, timesOf: (blocks: number[]) => Promise<number[]>): Promise<number> {
  if ((await timesOf([high]))[0]! < time) throw new Error("the chain has not reached 12:00 UTC yet");
  while (high - low > 1) {
    const step = Math.ceil((high - low) / 8);
    const blocks: number[] = [];
    for (let block = low + step; block < high; block += step) blocks.push(block);
    const times = await timesOf(blocks);
    const after = times.findIndex((t) => t >= time);
    if (after !== 0) low = blocks.at(after < 0 ? -1 : after - 1)!;
    if (after >= 0) high = blocks[after]!;
  }
  return low;
}

async function readTo(d: ShareDeps, ledger: Ledger, block: number, lowest?: Map<string, bigint>): Promise<void> {
  const { token, staking } = d.config;
  await scanBlocks(
    cursorFrom(ledger.block + 1, CHUNK),
    block,
    (from, to) => d.node.ask<ChainLog[]>("eth_getLogs", [{ address: [token, staking], topics: [[TRANSFER_TOPIC, STAKED_TOPIC, UNSTAKED_TOPIC]], fromBlock: hex(from), toBlock: hex(to) }]),
    (logs) => applyLogs(ledger, logs, d.config, lowest),
  );
  ledger.block = Math.max(ledger.block, block);
}

/**
 * The first address the chain gives a different balance for, or null. A log the node left out always shows: the sender's
 * balance stays too high here.
 */
async function firstDifference(d: ShareDeps, ledger: Ledger): Promise<string | null> {
  const { token, staking, min } = d.config;
  const checks: Array<{ who: string; expected: bigint; to: string; data: string }> = [];
  for (const [who, expected] of ledger.held) {
    if (who !== ZERO && expected >= min) checks.push({ who, expected, to: token, data: BALANCE_OF + addr(who) });
  }
  let sum = 0n;
  for (const [who, expected] of ledger.staked) {
    sum += expected;
    if (expected > 0n) checks.push({ who, expected, to: staking, data: STAKED + addr(who) });
  }
  checks.push({ who: "the staking total", expected: sum, to: staking, data: TOTAL_STAKED });
  const answers = await d.node.askAll<string>(checks.map(({ to, data }) => ["eth_call", [{ to, data }, hex(ledger.block)]]));
  return checks.find(({ expected }, i) => BigInt(answers[i]!) !== expected)?.who ?? null;
}

type SavedLedger = { block: number; held: Record<string, string>; staked: Record<string, string> };
const pack = (amounts: Map<string, bigint>) => Object.fromEntries([...amounts].filter(([, v]) => v > 0n).map(([wallet, v]) => [wallet, v.toString()]));
const unpack = (saved: Record<string, string>) => new Map(Object.entries(saved).map(([wallet, v]) => [wallet, BigInt(v)]));

interface Count {
  from: number;
  to: number;
  counted: Map<string, bigint>;
  /** What to start from tomorrow, so that a run reads one day of blocks and not everything since launch. */
  saved: SavedLedger;
}

/** What each wallet counts with for the 24 hours before `cutoff` (milliseconds). */
async function countHolders(d: ShareDeps, cutoff: number): Promise<Count> {
  const { config, node } = d;
  const tip = async () => Number(BigInt(await node.ask<string>("eth_blockNumber", []))) - CONFIRMATIONS;
  const timesOf = async (blocks: number[]) =>
    (await node.askAll<{ timestamp: string }>(blocks.map((block) => ["eth_getBlockByNumber", [hex(block), false]]))).map((block) => Number(BigInt(block.timestamp)));
  const to = await lastBlockBefore(cutoff / 1000, config.launchBlock - 1, await tip(), timesOf);
  const from = await lastBlockBefore((cutoff - DAY_MS) / 1000, config.launchBlock - 1, to, timesOf);

  const earlier = (await readState<SavedLedger>(d.pool, LEDGER_KEY))?.value;
  const launch = (): Ledger => ({ block: config.launchBlock - 1, held: new Map(), staked: new Map() });
  const starts = [launch()];
  if (earlier && earlier.block <= from) starts.unshift({ block: earlier.block, held: unpack(earlier.held), staked: unpack(earlier.staked) });

  for (const ledger of starts) {
    await readTo(d, ledger, from);
    const lowest = totals(ledger);
    await readTo(d, ledger, to, lowest);
    const saved = { block: to, held: pack(ledger.held), staked: pack(ledger.staked) };

    /* The node keeps balances for a few minutes only, so the ledger is compared with it at the newest block. */
    await readTo(d, ledger, await tip());
    const wrong = await firstDifference(d, ledger);
    if (wrong) {
      d.log?.(`the balance of ${wrong} does not match the chain`);
      continue;
    }

    const enough = [...lowest].filter(([wallet, amount]) => amount >= config.min && !config.leftOut.has(wallet));
    const code = await node.askAll<string>(enough.map(([wallet]) => ["eth_getCode", [wallet, "latest"]]));
    return { from, to, saved, counted: new Map(enough.filter((_, i) => !isContractCode(code[i]!))) };
  }
  throw new Error("the balances counted from the logs do not match the chain, so nothing was sent");
}

/* ── one day ────────────────────────────────────────────────────────────────── */

const read = async (d: ShareDeps, to: string, data: string) => BigInt(await d.node.ask<string>("eth_call", [{ to, data }, "latest"]));
const mined = (receipt: Receipt, what: string) => {
  if (receipt.status !== "0x1") throw new Error(`${what} failed on the chain: ${receipt.transactionHash}`);
  return receipt;
};

/**
 * Has the contract claim its fees from Pons and split them. Returns the holders' pot, worked out from the contract's own
 * event: right after a transaction, another of the node's servers can still answer with the pot from before it.
 */
async function collect(d: ShareDeps): Promise<bigint> {
  const { share, escrow } = d.config;
  const pot = await read(d, share, POT);
  const waiting = await read(d, escrow, BALANCE_OF + addr(share));
  if (waiting === 0n && BigInt(await d.node.ask<string>("eth_getBalance", [share, "latest"])) <= pot) return pot;
  const receipt = mined(await d.send(share, COLLECT), "collect");
  const event = receipt.logs.find((log) => log.address.toLowerCase() === share.toLowerCase() && log.topics[0] === COLLECTED_TOPIC);
  if (!event) throw new Error(`collect left no event: ${receipt.transactionHash}`);
  return pot + BigInt(event.data.slice(0, 66));
}

/**
 * What the payer gets back with this batch: enough to be at its float again, within the contract's cap and without
 * touching ETH planned for holders in this payout. Wallets that refuse their ETH lower the cap; then it asks nothing.
 */
async function networkFee(d: ShareDeps, batch: bigint, payments: Payment[], stillPlanned: bigint): Promise<bigint> {
  const { share, payer } = d.config;
  const call = (fee: bigint) => ({ from: payer, to: share, data: encodePay(batch, payments, fee) });
  const [gas, gasPrice, balance] = (await d.node.askAll<string>([
    ["eth_estimateGas", [call(0n)]],
    ["eth_gasPrice", []],
    ["eth_getBalance", [payer, "latest"]],
  ])).map(BigInt) as [bigint, bigint, bigint];
  const total = payments.reduce((sum, p) => sum + p.amount, 0n);
  const limits = [PAYER_FLOAT + gas * gasPrice - balance, (total * MAX_NETWORK_FEE_BPS) / 10_000n, (await read(d, share, POT)) - stillPlanned];
  const fee = limits.reduce((a, b) => (a < b ? a : b));
  if (fee <= 0n) return 0n;
  return d.node.ask("eth_call", [call(fee), "latest"]).then(
    () => fee,
    () => 0n,
  );
}

/** The transaction that paid a batch, found by its event, for a run that stopped before writing it down. */
async function findBatch(d: ShareDeps, batch: bigint, fromBlock: number): Promise<Receipt> {
  const head = Number(BigInt(await d.node.ask<string>("eth_blockNumber", [])));
  const found: ChainLog[] = [];
  await scanBlocks(
    cursorFrom(fromBlock, CHUNK),
    head,
    (from, to) => d.node.ask<ChainLog[]>("eth_getLogs", [{ address: d.config.share, topics: [BATCH_PAID_TOPIC, `0x${word(batch)}`], fromBlock: hex(from), toBlock: hex(to) }]),
    (logs) => found.push(...logs),
  );
  if (!found[0]) throw new Error(`batch ${batch} is on the chain, but its event was not found`);
  return d.node.ask<Receipt>("eth_getTransactionReceipt", [found[0].transactionHash]);
}

/** Sends what is not on the chain yet for one payout, batch by batch, and writes down each result from the contract's events. */
async function sendRound(d: ShareDeps, day: string): Promise<void> {
  const { pool, config } = d;
  const rows = await pool.query<{ batch: string; wallet: string; counted: string; amount_wei: string; to_block: string }>(
    `SELECT p.batch::text, p.wallet, p.counted::text, p.amount_wei::text, r.to_block::text
     FROM holder_payments p JOIN holder_rounds r USING (day) WHERE p.day = $1 AND p.tx_hash IS NULL ORDER BY p.batch, p.amount_wei DESC, p.wallet`,
    [day],
  );
  const batches = new Map<string, Payment[]>();
  let planned = 0n;
  for (const row of rows.rows) {
    const payment = { wallet: row.wallet, counted: BigInt(row.counted), amount: BigInt(row.amount_wei) };
    batches.set(row.batch, [...(batches.get(row.batch) ?? []), payment]);
    planned += payment.amount;
  }

  let next = await read(d, config.share, NEXT_BATCH);
  for (const [number, payments] of batches) {
    const batch = BigInt(number);
    if (next < batch) throw new Error(`batch ${batch} is planned, but the contract is still at ${next}`);
    const receipt = next > batch
      ? await findBatch(d, batch, Number(rows.rows[0]!.to_block))
      : mined(await d.send(config.share, encodePay(batch, payments, await networkFee(d, batch, payments, planned))), `batch ${batch}`);

    const sent = new Map<string, { amount: bigint; refused: boolean }>();
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== config.share.toLowerCase() || (log.topics[0] !== PAID_TOPIC && log.topics[0] !== SKIPPED_TOPIC)) continue;
      sent.set(addressOf(log.topics[2]!), { amount: BigInt(log.data), refused: log.topics[0] === SKIPPED_TOPIC });
    }
    if (sent.size !== payments.length || payments.some((p) => sent.get(p.wallet)?.amount !== p.amount)) {
      throw new Error(`batch ${batch} on the chain is not the one planned: ${receipt.transactionHash}`);
    }
    const refused = [...sent].filter(([, s]) => s.refused).map(([wallet]) => wallet);
    await pool.query(`UPDATE holder_payments SET tx_hash = $3, refused = wallet = ANY($4::text[]) WHERE day = $1 AND batch = $2`, [day, number, receipt.transactionHash, refused]);
    planned -= payments.reduce((sum, p) => sum + p.amount, 0n);
    if (next === batch) next += 1n;
    d.log?.(`batch ${batch}: ${payments.length - refused.length} wallets paid, ${refused.length} refused, ${receipt.transactionHash}`);
  }
  await pool.query(`UPDATE holder_rounds SET paid_at = now() WHERE day = $1`, [day]);
}

/** Finishes what an earlier run left open, then pays the last 24 hours if that has not been done. Returns a line for the log. */
export async function shareOnce(d: ShareDeps): Promise<string> {
  const { pool } = d;
  const open = await pool.query<{ day: string }>(`SELECT day::text FROM holder_rounds WHERE paid_at IS NULL ORDER BY day`);
  for (const { day } of open.rows) await sendRound(d, day);

  const cutoff = lastCutoff((d.now ?? Date.now)());
  const day = dayOf(cutoff);
  if ((await pool.query(`SELECT 1 FROM holder_rounds WHERE day = $1`, [day])).rowCount) return `${day}: paid`;

  const pot = await collect(d);
  if (pot === 0n) return `${day}: no fees have come in, so there is nothing to share`;
  const count = await countHolders(d, cutoff);
  const payments = planPayments(pot, count.counted, BigInt(await d.node.ask<string>("eth_gasPrice", [])));
  if (payments.length === 0) return `${day}: ${pot} wei for ${count.counted.size} wallets is too little to send, so it waits for tomorrow`;

  const known = await pool.query<{ next: string }>(`SELECT (COALESCE(MAX(batch), -1) + 1)::text AS next FROM holder_payments`);
  const [here, there] = [BigInt(known.rows[0]!.next), await read(d, d.config.share, NEXT_BATCH)];
  const first = here > there ? here : there;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO holder_rounds (day, from_block, to_block, counted) VALUES ($1, $2, $3, $4)`, [day, count.from, count.to, payments.reduce((sum, p) => sum + p.counted, 0n).toString()]);
    await client.query(
      `INSERT INTO holder_payments (day, wallet, batch, counted, amount_wei)
       SELECT $1, * FROM unnest($2::text[], $3::bigint[], $4::numeric[], $5::numeric[])`,
      [day, payments.map((p) => p.wallet), payments.map((_, i) => (first + BigInt(Math.floor(i / BATCH_SIZE))).toString()), payments.map((p) => p.counted.toString()), payments.map((p) => p.amount.toString())],
    );
    await writeState(client, LEDGER_KEY, count.saved);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  await sendRound(d, day);
  return `${day}: ${payments.length} wallets, ${payments.reduce((sum, p) => sum + p.amount, 0n)} wei`;
}
