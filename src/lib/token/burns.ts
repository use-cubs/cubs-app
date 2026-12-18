/**
 * What the Cubs payment contract has received and passed on, counted from the chain itself.
 *
 * The contract (contracts/src/CubsPaymentSplitter.sol) has no owner. Customers send $CUBS to it, and each call of its
 * `split()` sends 25% of what it holds to the dead address and 75% to the Cubs wallet. The token page shows the
 * totals and the latest splits. Like the holders list (holders.ts), this reads ERC-20 Transfer logs from the chain's
 * public RPC, only those to or from the contract, from the block it was deployed in, and each refresh reads only
 * the blocks since the last one.
 */
import { TRANSFER_TOPIC } from "./holders.ts";

export interface PaymentLog {
  topics: string[];
  data: string;
  transactionHash: string;
  blockNumber: string;
}

export interface SplitRow {
  tx: string;
  block: number;
  /** Tokens sent to the dead address in this split. */
  burned: number;
  /** Tokens sent to the Cubs wallet in this split. */
  toWallet: number;
  /** When the split's block was made, ISO 8601. Missing when the chain did not say. */
  time?: string;
  note?: string;
}

export interface BurnTotals {
  /** Tokens the contract has received, from anyone. */
  received: number;
  /** Tokens it has sent to the dead address. */
  burned: number;
  /** Tokens it has sent to the Cubs wallet. */
  toWallet: number;
  /** Tokens still in the contract, waiting for the next split. */
  pending: number;
  /** Transfers into the contract. */
  transfersIn: number;
  /** Calls of split() that moved tokens. */
  splits: number;
}

export interface BurnSnapshot extends BurnTotals {
  latest: SplitRow[];
  block: number;
  updatedAt: string;
}

export interface Parties {
  contract: string;
  dead: string;
  wallet: string;
}

const addressOf = (topic: string) => `0x${topic.slice(-40).toLowerCase()}`;
const topicOf = (address: string) => `0x${"0".repeat(24)}${address.slice(2).toLowerCase()}`;

/** Running sums in raw token units, kept between refreshes. */
export interface Ledger {
  received: bigint;
  burned: bigint;
  toWallet: bigint;
  /** Sent somewhere other than the two fixed addresses. The contract cannot do that; counted so the sums still add up. */
  other: bigint;
  transfersIn: number;
  /** Per split transaction, in the order first seen. */
  splits: Map<string, { block: number; burned: bigint; toWallet: bigint }>;
  /** Logs already counted (transaction hash and log position), so a log read twice is counted once. */
  seen: Set<string>;
}

export function emptyLedger(): Ledger {
  return { received: 0n, burned: 0n, toWallet: 0n, other: 0n, transfersIn: 0, splits: new Map(), seen: new Set() };
}

/**
 * Count Transfer logs into the ledger. Logs that are not a standard Transfer (three topics), or that neither come
 * from nor go to the contract, are skipped. `key` identifies a log so a repeated one is not counted again.
 */
export function applyPaymentLogs(ledger: Ledger, logs: readonly (PaymentLog & { logIndex?: string })[], parties: Parties): void {
  const contract = parties.contract.toLowerCase();
  const dead = parties.dead.toLowerCase();
  const wallet = parties.wallet.toLowerCase();
  for (const log of logs) {
    if (log.topics.length !== 3 || log.topics[0]?.toLowerCase() !== TRANSFER_TOPIC) continue;
    const key = `${log.transactionHash.toLowerCase()}:${log.logIndex ?? ""}`;
    if (log.logIndex !== undefined && ledger.seen.has(key)) continue;
    const from = addressOf(log.topics[1]);
    const to = addressOf(log.topics[2]);
    if (from !== contract && to !== contract) continue;
    if (from === to) continue;
    if (log.logIndex !== undefined) ledger.seen.add(key);
    const value = BigInt(log.data === "0x" ? 0 : log.data);
    if (to === contract) {
      ledger.received += value;
      ledger.transfersIn += 1;
      continue;
    }
    const tx = log.transactionHash.toLowerCase();
    const split = ledger.splits.get(tx) ?? { block: Number(BigInt(log.blockNumber)), burned: 0n, toWallet: 0n };
    if (to === dead) {
      ledger.burned += value;
      split.burned += value;
    } else if (to === wallet) {
      ledger.toWallet += value;
      split.toWallet += value;
    } else {
      ledger.other += value;
    }
    ledger.splits.set(tx, split);
  }
}

/** Raw units to tokens, rounded down to two decimals. */
export function toTokens(raw: bigint, unit: bigint): number {
  const cents = unit >= 100n ? raw / (unit / 100n) : raw * 100n;
  return Number(cents) / 100;
}

export function totalsOf(ledger: Ledger, unit: bigint): BurnTotals {
  const out = ledger.burned + ledger.toWallet + ledger.other;
  const pending = ledger.received > out ? ledger.received - out : 0n;
  return {
    received: toTokens(ledger.received, unit),
    burned: toTokens(ledger.burned, unit),
    toWallet: toTokens(ledger.toWallet, unit),
    pending: toTokens(pending, unit),
    transfersIn: ledger.transfersIn,
    splits: [...ledger.splits.values()].filter((s) => s.burned + s.toWallet > 0n).length,
  };
}

/** The newest splits first. */
export function latestSplits(ledger: Ledger, unit: bigint, limit: number, notes: Readonly<Record<string, string>> = {}): SplitRow[] {
  const rows = [...ledger.splits].filter(([, s]) => s.burned + s.toWallet > 0n);
  rows.sort((a, b) => b[1].block - a[1].block);
  return rows.slice(0, limit).map(([tx, s]) => {
    const row: SplitRow = { tx, block: s.block, burned: toTokens(s.burned, unit), toWallet: toTokens(s.toWallet, unit) };
    const note = notes[tx];
    if (note) row.note = note;
    return row;
  });
}

interface IndexOptions extends Parties {
  rpc: string;
  token: string;
  fromBlock: number;
  /** 10^decimals. */
  unit: bigint;
  /** Notes shown beside particular splits, by transaction hash in lower case. */
  notes?: Readonly<Record<string, string>>;
  /** Largest block range asked for in one eth_getLogs. Halved when the node refuses. */
  chunk?: number;
  /** A snapshot younger than this is served without asking the chain. */
  maxAgeMs?: number;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export class BurnIndex {
  private ledger = emptyLedger();
  private nextBlock: number;
  private chunk: number;
  private snapshot: BurnSnapshot | null = null;
  private fetchedAt = 0;
  private inFlight: Promise<BurnSnapshot> | null = null;
  /** Block times never change, so each is asked for once. */
  private blockTimes = new Map<number, string>();
  private readonly opts: Required<Omit<IndexOptions, "fetchImpl" | "now">> & { fetchImpl: typeof fetch; now: () => number };

  constructor(options: IndexOptions) {
    this.opts = { chunk: 400_000, maxAgeMs: 60_000, notes: {}, fetchImpl: fetch, now: Date.now, ...options };
    this.nextBlock = options.fromBlock;
    this.chunk = this.opts.chunk;
  }

  /** The latest snapshot, refreshing first when it is older than maxAgeMs. Concurrent callers share one refresh. */
  async get(limit = 5): Promise<BurnSnapshot> {
    const fresh = this.snapshot && this.opts.now() - this.fetchedAt < this.opts.maxAgeMs;
    if (!fresh) {
      this.inFlight ??= this.refresh(limit).finally(() => (this.inFlight = null));
      await this.inFlight;
    }
    return this.snapshot as BurnSnapshot;
  }

  /** The last good snapshot without asking the chain, for when a refresh fails. */
  latest(): BurnSnapshot | null {
    return this.snapshot;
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

  private async refresh(limit: number): Promise<BurnSnapshot> {
    const head = Number(BigInt(await this.rpc<string>("eth_blockNumber", [])));
    const contractTopic = topicOf(this.opts.contract);
    let tries = 0;
    while (this.nextBlock <= head) {
      const to = Math.min(this.nextBlock + this.chunk - 1, head);
      const range = { address: this.opts.token, fromBlock: `0x${this.nextBlock.toString(16)}`, toBlock: `0x${to.toString(16)}` };
      let logs: (PaymentLog & { logIndex?: string })[];
      try {
        const [outgoing, incoming] = await Promise.all([
          this.rpc<(PaymentLog & { logIndex?: string })[]>("eth_getLogs", [{ ...range, topics: [TRANSFER_TOPIC, contractTopic] }]),
          this.rpc<(PaymentLog & { logIndex?: string })[]>("eth_getLogs", [{ ...range, topics: [TRANSFER_TOPIC, null, contractTopic] }]),
        ]);
        logs = [...incoming, ...outgoing];
      } catch (error) {
        /* A node that refuses a wide range answers again for a narrower one; give up after a few halvings. */
        if (++tries > 12 || this.chunk <= 50) throw error;
        this.chunk = Math.floor(this.chunk / 2);
        continue;
      }
      applyPaymentLogs(this.ledger, logs, this.opts);
      this.nextBlock = to + 1;
    }
    const rows = latestSplits(this.ledger, this.opts.unit, limit, this.opts.notes);
    for (const row of rows) {
      if (!this.blockTimes.has(row.block)) {
        try {
          const block = await this.rpc<{ timestamp: string }>("eth_getBlockByNumber", [`0x${row.block.toString(16)}`, false]);
          this.blockTimes.set(row.block, new Date(Number(BigInt(block.timestamp)) * 1000).toISOString());
        } catch {
          /* Shown without a time this once; asked again on the next refresh. */
        }
      }
      const time = this.blockTimes.get(row.block);
      if (time) row.time = time;
    }
    this.snapshot = { ...totalsOf(this.ledger, this.opts.unit), latest: rows, block: head, updatedAt: new Date(this.opts.now()).toISOString() };
    this.fetchedAt = this.opts.now();
    return this.snapshot;
  }
}
