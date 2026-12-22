/**
 * The leaderboard: who has staked the most $CUBS, whose use of Cubs has burned the most, and who has won the most in
 * bounties. Every number comes from the chain or from staking events read from it, so anyone can check a row.
 *
 * Burns are counted where they start. $CUBS sent to the payment contract is 25% burned when it is split, and $CUBS sent
 * to the Turbo contract is 50% burned (both shares are constants in contracts/src, and neither contract has an owner who
 * could change them). A paid bounty burns half of its fee, which the bounties index already reads as `burned`. So a
 * wallet's burn is its share of what it sent, not a guess about which split carried it.
 */
import type { Pool } from "pg";
import { TRANSFER_TOPIC } from "./holders.ts";
import type { Bounty } from "./bounties.ts";

/** CubsPaymentSplitter.BURN_BPS and CubsTurboSplitter.BURN_BPS. */
export const PAY_BURN_BPS = 2500n;
export const TURBO_BURN_BPS = 5000n;

export interface TransferLog {
  topics: string[];
  data: string;
  transactionHash: string;
  logIndex?: string;
}

export interface Row {
  address: string;
  /** Whole tokens, rounded down. */
  amount: number;
  label?: string;
  /** Bounties won, on the hunters board. */
  wins?: number;
}

export interface Board {
  stakers: Row[];
  burners: Row[];
  hunters: Row[];
  /** Wallets with a stake, a burn or a win: how many are on each board before the cut. */
  counts: { stakers: number; burners: number; hunters: number };
  updatedAt: string;
}

const addressOf = (topic: string) => `0x${topic.slice(-40).toLowerCase()}`;
const topicOf = (address: string) => `0x${"0".repeat(24)}${address.slice(2).toLowerCase()}`;

/** What each wallet has sent to the payment and Turbo contracts, in raw units. Kept between refreshes. */
export interface Sent {
  pay: Map<string, bigint>;
  turbo: Map<string, bigint>;
  seen: Set<string>;
}

export function emptySent(): Sent {
  return { pay: new Map(), turbo: new Map(), seen: new Set() };
}

/** Count Transfer logs into the two contracts. Anything else, and a log already counted, is skipped. */
export function applySent(sent: Sent, logs: readonly TransferLog[], contracts: { pay: string; turbo: string }): void {
  const pay = contracts.pay.toLowerCase();
  const turbo = contracts.turbo.toLowerCase();
  for (const log of logs) {
    if (log.topics.length !== 3 || log.topics[0]?.toLowerCase() !== TRANSFER_TOPIC) continue;
    const key = `${log.transactionHash.toLowerCase()}:${log.logIndex ?? ""}`;
    if (log.logIndex !== undefined) {
      if (sent.seen.has(key)) continue;
      sent.seen.add(key);
    }
    const from = addressOf(log.topics[1]!);
    const to = addressOf(log.topics[2]!);
    const into = to === pay ? sent.pay : to === turbo ? sent.turbo : null;
    if (!into || from === to) continue;
    const value = BigInt(log.data === "0x" ? 0 : log.data);
    into.set(from, (into.get(from) ?? 0n) + value);
  }
}

/** Raw units burned per wallet: its share of what it sent, plus the burned half of the fee on each bounty it posted and paid. */
export function burnsBy(sent: Sent, bounties: readonly Bounty[]): Map<string, bigint> {
  const burned = new Map<string, bigint>();
  const add = (address: string, value: bigint) => {
    if (value > 0n) burned.set(address, (burned.get(address) ?? 0n) + value);
  };
  for (const [address, value] of sent.pay) add(address, (value * PAY_BURN_BPS) / 10_000n);
  for (const [address, value] of sent.turbo) add(address, (value * TURBO_BURN_BPS) / 10_000n);
  for (const b of bounties) if (b.status === "paid" && b.burned) add(b.poster.toLowerCase(), BigInt(b.burned));
  return burned;
}

/** Raw units won and bounties won per wallet, from paid bounties. */
export function winsBy(bounties: readonly Bounty[]): Map<string, { paid: bigint; wins: number }> {
  const won = new Map<string, { paid: bigint; wins: number }>();
  for (const b of bounties) {
    if (b.status !== "paid" || !b.winner || !b.paid) continue;
    const key = b.winner.toLowerCase();
    const row = won.get(key) ?? { paid: 0n, wins: 0 };
    row.paid += BigInt(b.paid);
    row.wins += 1;
    won.set(key, row);
  }
  return won;
}

/** The largest first, ties by address so the order never shuffles; amounts in whole tokens. */
export function rank(values: ReadonlyMap<string, bigint>, limit: number, unit: bigint, labels: Readonly<Record<string, string>> = {}): Row[] {
  return [...values]
    .filter(([, value]) => value > 0n)
    .sort((a, b) => (a[1] === b[1] ? a[0].localeCompare(b[0]) : a[1] > b[1] ? -1 : 1))
    .slice(0, limit)
    .map(([address, value]) => {
      const row: Row = { address, amount: Number(value / unit) };
      const label = labels[address];
      if (label) row.label = label;
      return row;
    });
}

/** Each wallet's stake now: the balance after its latest staking event. */
export async function stakes(pool: Pool): Promise<Map<string, bigint>> {
  const rows = await pool.query<{ wallet: string; balance: string }>(
    `SELECT wallet, balance::text FROM (
       SELECT DISTINCT ON (wallet) wallet, balance FROM stake_events WHERE balance IS NOT NULL ORDER BY wallet, block_number DESC, log_index DESC) s
      WHERE balance > 0`,
  );
  return new Map(rows.rows.map((r) => [r.wallet.toLowerCase(), BigInt(r.balance)]));
}

interface SentOptions {
  rpc: string;
  token: string;
  pay: string;
  turbo: string;
  fromBlock: number;
  chunk?: number;
  fetchImpl?: typeof fetch;
}

/** Reads Transfer logs into the payment and Turbo contracts, from their deploy block, and each refresh only the new blocks. */
export class SentIndex {
  readonly sent = emptySent();
  private nextBlock: number;
  private chunk: number;
  private readonly opts: SentOptions & { fetchImpl: typeof fetch };

  constructor(options: SentOptions) {
    this.opts = { fetchImpl: fetch, ...options };
    this.nextBlock = options.fromBlock;
    this.chunk = options.chunk ?? 400_000;
  }

  private async rpc<T>(method: string, params: unknown[]): Promise<T> {
    const response = await this.opts.fetchImpl(this.opts.rpc, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`rpc ${method} answered ${response.status}`);
    const body = (await response.json()) as { result?: T; error?: { message?: string } };
    if (body.error || body.result === undefined) throw new Error(`rpc ${method}: ${body.error?.message ?? "no result"}`);
    return body.result;
  }

  async refresh(): Promise<void> {
    const head = Number(BigInt(await this.rpc<string>("eth_blockNumber", [])));
    const into = [topicOf(this.opts.pay), topicOf(this.opts.turbo)];
    let tries = 0;
    while (this.nextBlock <= head) {
      const to = Math.min(this.nextBlock + this.chunk - 1, head);
      let logs: TransferLog[];
      try {
        logs = await this.rpc<TransferLog[]>("eth_getLogs", [
          { address: this.opts.token, fromBlock: `0x${this.nextBlock.toString(16)}`, toBlock: `0x${to.toString(16)}`, topics: [TRANSFER_TOPIC, null, into] },
        ]);
      } catch (error) {
        /* A node that refuses a wide range answers again for a narrower one; give up after a few halvings. */
        if (++tries > 12 || this.chunk <= 50) throw error;
        this.chunk = Math.floor(this.chunk / 2);
        continue;
      }
      applySent(this.sent, logs, this.opts);
      this.nextBlock = to + 1;
    }
  }
}
