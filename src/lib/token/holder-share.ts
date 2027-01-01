/**
 * Sharing the $CUBS trading fees with the people who hold $CUBS (contracts/src/CubsHolderShare.sol, CubsHolderPayout.sol,
 * db/049_holder_cubs.sql). deploy/cubs-holder-share.timer has src/holder-share/main.ts look every hour whether a payout is
 * due, and one is due every ten hours.
 *
 * Pons pays the creator's part of every trading fee to the share contract. That sends 75% on to the Cubs wallet in ETH and
 * keeps 25% in a pot. When a payout is due, this module moves the pot to the payout contract, has it buy $CUBS in the pool
 * everyone trades in, and has it send that $CUBS to holders.
 *
 * Who gets what: a wallet counts with the lowest amount it had at the end of any block in the ten hours that have just
 * ended, adding what it has staked. $CUBS bought, borrowed or moved in during that time counts from the next payout, so
 * buying just before one earns nothing. Below `min` earns nothing. Contracts and the wallets in `leftOut` do not count.
 * What was bought is split in proportion and every share is rounded down.
 *
 * It cannot cost more than the fees brought in. What is bought is paid from the pot only, and so are the network's own
 * fees. If those would take more than 5% of it, the pot waits for the next payout.
 *
 * Nobody is paid twice. A payout is written to the database before anything is sent, every batch has a number, and the
 * contract takes each number once. What a run leaves unfinished, the next run finishes: every step starts from what is on
 * the chain, and no more ETH is moved while some is still waiting to be spent.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Pool } from "pg";
import { readState, writeState } from "../site-state.ts";
import { addr, fmtTokens, word } from "./evm-client.ts";
import { addressOf, applyTransfers, isContractCode, TRANSFER_TOPIC } from "./holders.ts";
import { cursorFrom, scanBlocks } from "./scan.ts";
import { fmtEth } from "./share-format.ts";
import { parseStakeLog, splitByWeight, STAKED_TOPIC, UNSTAKED_TOPIC, type ChainLog } from "./staking.ts";

/* The share contract. */
const COLLECTED_TOPIC = "0x8f0c3d4726e2d22ccf850efced91f2d0c1bea40229449223d795a6cff3276236";
const PAID_TOPIC = "0x4f2d18324ee95128de091ed2adc501295479000ce4c2cec607aeb1b67e189e2f";
const COLLECT = "0xe5225381";
const POT = "0x4ba2363a";
const HAND_ON = "0xced5b6b7";
/* The payout contract. */
const BOUGHT_TOPIC = "0x3ccb2ab6980b218b1dd4974b07365cd90a191e170c611da46262fecc208bd661";
const BATCH_PAID_TOPIC = "0x6559ef652b6dca3e4d0f81c50632e29e52614e74ce88a332160a1572729f078e";
const BUY = "0xd96a094a";
const PAY = "0x0e785fd3";
/* Both number their batches. */
const NEXT_BATCH = "0xe7c51f1b";
/* $CUBS and the staking contract. */
const BALANCE_OF = "0x70a08231";
const STAKED = "0x98807d84";
const TOTAL_STAKED = "0x817b1cd2";
/* Uniswap v4's pool manager, which has no function for a pool's price: it is read from where the contract stores it. */
const READ_STORAGE = "0x1e2eaeaf";
const ZERO = `0x${"0".repeat(40)}`;

/** Blocks left unread at the tip, about two seconds on Robinhood Chain. */
const CONFIRMATIONS = 20;
/** The widest range the node answers when one question names two contracts. */
const CHUNK = 100_000;
/** Payments in one transaction. The most they can cost together is a fifth of the chain's limit for one. */
const BATCH_SIZE = 150;
/**
 * The most gas a payment can take, which is to a wallet that has all its $CUBS staked. Others take about 10,000. Measured
 * on a copy of the chain on 1 Jan 2027: 1.23 million for 127 payments, and 334,000 for everything before them.
 */
const GAS_PER_PAYMENT = 30_000n;
const GAS_PER_BATCH = 60_000n;
/** …and everything before the first batch: collecting, moving the ETH and buying, which can be twice. */
const GAS_TO_BUY = 600_000n;
/** The share contract's own cap on network fees, in hundredths of a percent of the ETH it hands on. */
const MAX_NETWORK_FEE_BPS = 500n;
/** What the payer keeps for network fees. Each payout tops it back up to this and never above it. */
const PAYER_FLOAT = 10n ** 15n;
/**
 * The most one payout spends, as a share of the pool's ETH; more waits for the next one. That moves the price by less than
 * 6%, which is what somebody pays in trading fees to buy right before a purchase everybody can see coming and sell after it.
 */
const MAX_POOL_PERCENT = 3n;
/** A purchase has to bring this much of what the pool's price promises. The trading fee takes 3% and the size at most 3%. */
const LEAST_PERCENT = 90n;
/** What others may trade between the question and the purchase can take this much more off it. */
const SLIP_PERCENT = 3n;
/** Less $CUBS than this in the payout contract is what rounding left. */
const CRUMBS = 10n ** 18n;
const LEDGER_KEY = "holder_share_ledger";
/** The last payout time that was dealt with: paid, or nothing worth sending. */
const DONE_KEY = "holder_share_done";

export interface ShareConfig {
  token: string;
  staking: string;
  /** The contract the trading fees go to. */
  share: string;
  /** The contract that buys $CUBS with the holders' part and sends it out. */
  payout: string;
  /** The block it was deployed in. */
  payoutBlock: number;
  /** Where Pons keeps the fees until the share contract claims them. */
  escrow: string;
  /** The wallet that has both contracts do their work. */
  payer: string;
  /** Uniswap v4's pool manager, and the storage slot where the $CUBS pool begins in it. */
  poolManager: string;
  poolSlot: string;
  /** Payout times are `from` and every `everyMs` after it, both in milliseconds. */
  from: number;
  everyMs: number;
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
  /** How long to wait before asking a node again that is still a block behind. */
  pauseMs?: number;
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
 * Applies logs in chain order. `lowest` holds what each wallet had when the ten hours began; after each block it is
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

/** The payout time that has passed most recently, in milliseconds, or null before the first. */
export function lastCutoff(now: number, { from, everyMs }: Pick<ShareConfig, "from" | "everyMs">): number | null {
  return now < from ? null : from + Math.floor((now - from) / everyMs) * everyMs;
}

/** The next one. */
export function nextCutoff(now: number, config: Pick<ShareConfig, "from" | "everyMs">): number {
  const last = lastCutoff(now, config);
  return last === null ? config.from : last + config.everyMs;
}

/** Whether `eth` is worth sending to this many wallets: the most the network can charge for it is at most 5% of it. */
export function worthSending(eth: bigint, wallets: number, gasPrice: bigint): boolean {
  const batches = BigInt(Math.ceil(wallets / BATCH_SIZE));
  const network = gasPrice * (GAS_TO_BUY + batches * GAS_PER_BATCH + BigInt(wallets) * GAS_PER_PAYMENT);
  return wallets > 0 && network * 10_000n <= eth * MAX_NETWORK_FEE_BPS;
}

/** Splits what was bought over the wallets, largest first. */
export function planPayments(cubs: bigint, counted: ReadonlyMap<string, bigint>): Payment[] {
  return [...splitByWeight(cubs, new Map(counted))]
    .map(([wallet, amount]) => ({ wallet, counted: counted.get(wallet)!, amount }))
    .filter((p) => p.amount > 0n)
    .sort((a, b) => (a.amount === b.amount ? a.wallet.localeCompare(b.wallet) : a.amount > b.amount ? -1 : 1));
}

/** Calldata for pay(uint256 batch, address[] holders, uint256[] amounts) on the payout contract. */
export function encodePay(batch: bigint, payments: readonly Payment[]): string {
  const count = word(BigInt(payments.length));
  const holders = count + payments.map((p) => addr(p.wallet)).join("");
  const amounts = count + payments.map((p) => word(p.amount)).join("");
  const head = 3 * 32;
  return PAY + word(batch) + word(BigInt(head)) + word(BigInt(head + holders.length / 2)) + holders + amounts;
}

/** Calldata for pay(uint256 batch, address[] holders, uint256[] amounts, uint256 networkFee) on the share contract, to one address. */
export function encodeHandOn(batch: bigint, to: string, amount: bigint, networkFee: bigint): string {
  return HAND_ON + [word(batch), word(0x80n), word(0xc0n), word(networkFee), word(1n), addr(to), word(1n), word(amount)].join("");
}

/** A pool's price in $CUBS for one ETH is `root` squared, over 2^192. `eth` is how much ETH it trades with at that price. */
export interface PoolPrice {
  root: bigint;
  eth: bigint;
}

/** Reads the two words where Uniswap v4 stores a pool's price and its liquidity. */
export function parsePool(first: string, liquidity: string): PoolPrice {
  const root = BigInt(first) & ((1n << 160n) - 1n);
  if (root === 0n) throw new Error("the pool has no price");
  return { root, eth: ((BigInt(liquidity) & ((1n << 128n) - 1n)) << 96n) / root };
}

/** What `eth` is worth in $CUBS at the pool's price, before the trading fee. */
export const atPoolPrice = (eth: bigint, { root }: PoolPrice) => (eth * root * root) >> 192n;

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

/** How cast says that a transaction was refused before it was sent, as one of the node's servers does while it is a block behind. */
const NOT_SENT = /nonce too low|execution reverted/i;

type Run = (file: string, args: string[], options: { timeout: number; maxBuffer: number }) => Promise<{ stdout: string }>;

/**
 * Sends with Foundry's cast, which opens the payer's encrypted key file itself: the key never enters this process. What
 * was refused before it was sent is tried again; anything else is not, because it may be on its way.
 */
export function castSender(options: { cast: string; rpc: string; chainId: number; keystore: string; passwordFile: string; pausesMs?: readonly number[] }, run: Run = promisify(execFile)): ShareDeps["send"] {
  const { pausesMs = [] } = options;
  return async (to, data) => {
    const args = ["send", to, data, "--json", "--rpc-url", options.rpc, "--chain", String(options.chainId), "--keystore", options.keystore, "--password-file", options.passwordFile];
    for (let attempt = 0; ; attempt++) {
      try {
        return JSON.parse((await run(options.cast, args, { timeout: 180_000, maxBuffer: 16 * 1024 * 1024 })).stdout) as Receipt;
      } catch (error) {
        const said = ((error as { stderr?: string }).stderr || (error as Error).message).trim();
        const pause = pausesMs[attempt];
        if (pause === undefined || !NOT_SENT.test(said)) throw new Error(`cast: ${said.slice(0, 300)}`);
        await sleep(pause);
      }
    }
  };
}

/**
 * The last block before `time` (in seconds), between `low`, which is before it, and `high`. Asks for the times of seven
 * evenly spaced blocks at once, so millions of blocks take eight requests. Block times never go backwards.
 */
export async function lastBlockBefore(time: number, low: number, high: number, timesOf: (blocks: number[]) => Promise<number[]>): Promise<number> {
  if ((await timesOf([high]))[0]! < time) throw new Error("the chain has not reached that time yet");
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
  /** What to start from next time, so that a run reads the blocks since this one and not everything since launch. */
  saved: SavedLedger;
}

/** What each wallet counts with for the ten hours before `cutoff` (milliseconds). */
async function countHolders(d: ShareDeps, cutoff: number): Promise<Count> {
  const { config, node } = d;
  const tip = async () => Number(BigInt(await node.ask<string>("eth_blockNumber", []))) - CONFIRMATIONS;
  const timesOf = async (blocks: number[]) =>
    (await node.askAll<{ timestamp: string }>(blocks.map((block) => ["eth_getBlockByNumber", [hex(block), false]]))).map((block) => Number(BigInt(block.timestamp)));
  const to = await lastBlockBefore(cutoff / 1000, config.launchBlock - 1, await tip(), timesOf);
  const from = await lastBlockBefore((cutoff - config.everyMs) / 1000, config.launchBlock - 1, to, timesOf);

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

    /* $CUBS that was burned sits at the zero address, and the token refuses to send there: one such payment would stop them all. */
    const enough = [...lowest].filter(([wallet, amount]) => amount >= config.min && wallet !== ZERO && !config.leftOut.has(wallet));
    const code = await node.askAll<string>(enough.map(([wallet]) => ["eth_getCode", [wallet, "latest"]]));
    return { from, to, saved, counted: new Map(enough.filter((_, i) => !isContractCode(code[i]!))) };
  }
  throw new Error("the balances counted from the logs do not match the chain, so nothing was sent");
}

/* ── one payout ─────────────────────────────────────────────────────────────── */

const read = async (d: ShareDeps, to: string, data: string) => BigInt(await d.node.ask<string>("eth_call", [{ to, data }, "latest"]));
const mined = (receipt: Receipt, what: string) => {
  if (receipt.status !== "0x1") throw new Error(`${what} failed on the chain: ${receipt.transactionHash}`);
  return receipt;
};
const logged = (receipt: Receipt, contract: string, topic: string) => receipt.logs.filter((log) => log.address.toLowerCase() === contract.toLowerCase() && log.topics[0] === topic);

/** Asks again for a while: right after a transaction, another of the node's servers can still be a block behind. */
async function patiently<T>(d: ShareDeps, ask: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await ask();
    } catch (error) {
      if (tries === 5) throw error;
      await sleep(d.pauseMs ?? 3_000);
    }
  }
}

/**
 * Has the share contract claim its fees from Pons and split them. Returns the holders' pot, worked out from the contract's
 * own event, because the node can still answer with the pot from before it.
 */
async function collect(d: ShareDeps): Promise<bigint> {
  const { share, escrow } = d.config;
  const pot = await read(d, share, POT);
  const waiting = await read(d, escrow, BALANCE_OF + addr(share));
  if (waiting === 0n && BigInt(await d.node.ask<string>("eth_getBalance", [share, "latest"])) <= pot) return pot;
  const receipt = mined(await d.send(share, COLLECT), "collect");
  const [event] = logged(receipt, share, COLLECTED_TOPIC);
  if (!event) throw new Error(`collect left no event: ${receipt.transactionHash}`);
  return pot + BigInt(event.data.slice(0, 66));
}

/**
 * Moves holders' ETH from the share contract to the payout contract. Out of it, the payer gets back what it is short of
 * for network fees, within the share contract's cap.
 */
async function handOn(d: ShareDeps, amount: bigint): Promise<void> {
  const { share, payout, payer } = d.config;
  const batch = await read(d, share, NEXT_BATCH);
  const short = PAYER_FLOAT - BigInt(await d.node.ask<string>("eth_getBalance", [payer, "latest"]));
  const cap = (amount * MAX_NETWORK_FEE_BPS) / (10_000n + MAX_NETWORK_FEE_BPS);
  const fee = short <= 0n ? 0n : short < cap ? short : cap;
  const receipt = mined(await d.send(share, encodeHandOn(batch, payout, amount - fee, fee)), "moving the ETH");
  if (!logged(receipt, share, PAID_TOPIC).some((log) => addressOf(log.topics[2]!) === payout.toLowerCase())) {
    throw new Error(`the payout contract did not take the ETH: ${receipt.transactionHash}`);
  }
}

/** The two questions whose answers parsePool takes. */
export const poolCalls = (config: Pick<ShareConfig, "poolManager" | "poolSlot">): Call[] =>
  [0n, 3n].map((n) => ["eth_call", [{ to: config.poolManager, data: READ_STORAGE + word(BigInt(config.poolSlot) + n) }, "latest"]]);

interface Purchase {
  tx: string;
  spent: bigint;
  bought: bigint;
}

const purchaseOf = (log: ChainLog): Purchase => ({ tx: log.transactionHash, spent: BigInt(log.data.slice(0, 66)), bought: BigInt(`0x${log.data.slice(66)}`) });

/** Has the payout contract spend all its ETH on $CUBS, unless the pool gives far less for it than its price promises. */
async function buy(d: ShareDeps): Promise<Purchase> {
  const { payout, payer } = d.config;
  const least = await patiently(d, async () => {
    const [eth, first, liquidity, answer] = (await d.node.askAll<string>([
      ["eth_getBalance", [payout, "latest"]],
      ...poolCalls(d.config),
      ["eth_call", [{ from: payer, to: payout, data: BUY + word(0n) }, "latest"]],
    ])) as [string, string, string, string];
    const bought = BigInt(`0x${answer.slice(66)}`);
    const fair = atPoolPrice(BigInt(eth), parsePool(first, liquidity));
    if (bought * 100n < fair * LEAST_PERCENT) throw new Error(`the pool gives ${(bought * 100n) / fair}% of what its price promises, so nothing was bought`);
    return (bought * (100n - SLIP_PERCENT)) / 100n;
  });
  const receipt = mined(await d.send(payout, BUY + word(least)), "the purchase");
  const [event] = logged(receipt, payout, BOUGHT_TOPIC);
  if (!event) throw new Error(`the purchase left no event: ${receipt.transactionHash}`);
  d.log?.(`bought $CUBS: ${receipt.transactionHash}`);
  return purchaseOf({ ...event, transactionHash: receipt.transactionHash });
}

/** Purchases that no payout has in its books: a run that stopped right after buying did not get to writing them down. */
async function earlierPurchases(d: ShareDeps): Promise<Purchase[]> {
  const { payout, payoutBlock } = d.config;
  const books = await d.pool.query<{ to_block: string; buy_txs: string[] }>(`SELECT to_block::text, buy_txs FROM holder_payouts ORDER BY ends_at DESC`);
  const known = new Set(books.rows.flatMap((row) => row.buy_txs));
  const found: Purchase[] = [];
  await scanBlocks(
    cursorFrom(Number(books.rows[0]?.to_block ?? payoutBlock), CHUNK),
    Number(BigInt(await d.node.ask<string>("eth_blockNumber", []))),
    (from, to) => d.node.ask<ChainLog[]>("eth_getLogs", [{ address: payout, topics: [BOUGHT_TOPIC], fromBlock: hex(from), toBlock: hex(to) }]),
    (logs) => found.push(...logs.map(purchaseOf)),
  );
  return found.filter(({ tx }) => !known.has(tx));
}

/** The transaction that paid a batch, found by its event, for a run that stopped before writing it down. */
async function findBatch(d: ShareDeps, batch: bigint, fromBlock: number): Promise<Receipt> {
  const head = Number(BigInt(await d.node.ask<string>("eth_blockNumber", [])));
  const found: ChainLog[] = [];
  await scanBlocks(
    cursorFrom(fromBlock, CHUNK),
    head,
    (from, to) => d.node.ask<ChainLog[]>("eth_getLogs", [{ address: d.config.payout, topics: [BATCH_PAID_TOPIC, `0x${word(batch)}`], fromBlock: hex(from), toBlock: hex(to) }]),
    (logs) => found.push(...logs),
  );
  if (!found[0]) throw new Error(`batch ${batch} is on the chain, but its event was not found`);
  return d.node.ask<Receipt>("eth_getTransactionReceipt", [found[0].transactionHash]);
}

/** Sends what is not on the chain yet for one payout, batch by batch, and writes down each result from the $CUBS transfers it made. */
async function sendPayout(d: ShareDeps, end: Date): Promise<void> {
  const { pool, config } = d;
  const rows = await pool.query<{ batch: string; wallet: string; counted: string; amount: string; to_block: string }>(
    `SELECT w.batch::text, w.wallet, w.counted::text, w.amount::text, p.to_block::text
     FROM holder_payout_wallets w JOIN holder_payouts p USING (ends_at) WHERE w.ends_at = $1 AND w.tx_hash IS NULL ORDER BY w.batch, w.amount DESC, w.wallet`,
    [end],
  );
  const batches = new Map<string, Payment[]>();
  for (const row of rows.rows) {
    batches.set(row.batch, [...(batches.get(row.batch) ?? []), { wallet: row.wallet, counted: BigInt(row.counted), amount: BigInt(row.amount) }]);
  }

  let next = await read(d, config.payout, NEXT_BATCH);
  for (const [number, payments] of batches) {
    const batch = BigInt(number);
    if (next < batch) throw new Error(`batch ${batch} is planned, but the contract is still at ${next}`);
    const receipt = next > batch ? await findBatch(d, batch, Number(rows.rows[0]!.to_block)) : mined(await d.send(config.payout, encodePay(batch, payments)), `batch ${batch}`);

    const sent = new Map<string, bigint>();
    for (const log of logged(receipt, config.token, TRANSFER_TOPIC)) {
      if (addressOf(log.topics[1]!) === config.payout.toLowerCase()) sent.set(addressOf(log.topics[2]!), BigInt(log.data));
    }
    if (sent.size !== payments.length || payments.some((p) => sent.get(p.wallet) !== p.amount)) {
      throw new Error(`batch ${batch} on the chain is not the one planned: ${receipt.transactionHash}`);
    }
    await pool.query(`UPDATE holder_payout_wallets SET tx_hash = $3 WHERE ends_at = $1 AND batch = $2`, [end, number, receipt.transactionHash]);
    if (next === batch) next += 1n;
    d.log?.(`batch ${batch}: ${payments.length} wallets paid, ${receipt.transactionHash}`);
  }
  await pool.query(`UPDATE holder_payouts SET paid_at = now() WHERE ends_at = $1`, [end]);
}

const sum = <T>(list: readonly T[], of: (item: T) => bigint) => list.reduce((total, item) => total + of(item), 0n);

/**
 * Finishes what an earlier run left open, then sends the payout that is due, if one is. Returns a line for the log, or null
 * when there was nothing to do.
 */
export async function shareOnce(d: ShareDeps): Promise<string | null> {
  const { pool, config, node } = d;
  const open = await pool.query<{ ends_at: Date }>(`SELECT ends_at FROM holder_payouts WHERE paid_at IS NULL ORDER BY ends_at`);
  for (const { ends_at } of open.rows) await sendPayout(d, ends_at);

  const cutoff = lastCutoff((d.now ?? Date.now)(), config);
  if (cutoff === null) return null;
  const end = new Date(cutoff);
  if ((await readState<string>(pool, DONE_KEY))?.value === end.toISOString()) return null;
  const done = async (text: string) => {
    await writeState(pool, DONE_KEY, end.toISOString());
    return `${end.toISOString().slice(0, 16).replace("T", " ")} UTC: ${text}`;
  };
  if ((await pool.query(`SELECT 1 FROM holder_payouts WHERE ends_at = $1`, [end])).rowCount) return done("paid");

  /* ETH or $CUBS that is already in the payout contract was left there by a run that stopped. */
  const pot = await collect(d);
  const [left, cubs, gasPrice, ...pool4] = (await node.askAll<string>([
    ["eth_getBalance", [config.payout, "latest"]],
    ["eth_call", [{ to: config.token, data: BALANCE_OF + addr(config.payout) }, "latest"]],
    ["eth_gasPrice", []],
    ...poolCalls(config),
  ])) as [string, string, string, string, string];
  const [leftEth, leftCubs, market] = [BigInt(left), BigInt(cubs), parsePool(...pool4)];
  if (pot + leftEth === 0n && leftCubs < CRUMBS) return done("no fees have come in, so there is nothing to share");

  const count = await countHolders(d, cutoff);
  const worth = pot + leftEth + (leftCubs << 192n) / (market.root * market.root);
  if (!worthSending(worth, count.counted.size, BigInt(gasPrice))) {
    return done(`${fmtEth(worth)} for ${count.counted.size} wallets is too little to send, so it waits for the next payout`);
  }

  const purchases = leftCubs < CRUMBS ? [] : await earlierPurchases(d);
  let there = leftCubs;
  const spend = async () => {
    const purchase = await buy(d);
    purchases.push(purchase);
    there += purchase.bought;
  };
  if (leftEth > 0n) await spend();
  if (pot > 0n) {
    const most = (market.eth * MAX_POOL_PERCENT) / 100n;
    await handOn(d, pot < most ? pot : most);
    await spend();
  }
  const payments = planPayments(there, count.counted);

  const known = await pool.query<{ next: string }>(`SELECT (COALESCE(MAX(batch), -1) + 1)::text AS next FROM holder_payout_wallets`);
  const [here, chain] = [BigInt(known.rows[0]!.next), await read(d, config.payout, NEXT_BATCH)];
  const first = here > chain ? here : chain;
  const spent = sum(purchases, (p) => p.spent);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO holder_payouts (ends_at, from_block, to_block, counted, spent_wei, buy_txs) VALUES ($1, $2, $3, $4, $5, $6)`,
      [end, count.from, count.to, sum(payments, (p) => p.counted).toString(), spent.toString(), purchases.map((p) => p.tx)],
    );
    await client.query(
      `INSERT INTO holder_payout_wallets (ends_at, wallet, batch, counted, amount)
       SELECT $1, * FROM unnest($2::text[], $3::bigint[], $4::numeric[], $5::numeric[])`,
      [end, payments.map((p) => p.wallet), payments.map((_, i) => (first + BigInt(Math.floor(i / BATCH_SIZE))).toString()), payments.map((p) => p.counted.toString()), payments.map((p) => p.amount.toString())],
    );
    await writeState(client, LEDGER_KEY, count.saved);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  await sendPayout(d, end);
  return done(`${payments.length} wallets got ${fmtTokens(sum(payments, (p) => p.amount), 18)} $CUBS, bought with ${fmtEth(spent)}`);
}
