/**
 * Who holds the token, counted from the chain itself.
 *
 * The token page shows the largest holders. No explorer API is used: Blockscout and Etherscan sit behind bot
 * checks, so the server reads ERC-20 Transfer logs from the chain's public RPC, from the launch block onward,
 * and keeps a running balance per address in memory. Each refresh reads only the blocks since the last one.
 */
import { cursorFrom, scanBlocks, type Cursor } from "./scan.ts";

/** keccak256("Transfer(address,address,uint256)") */
export const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

export interface TransferLog {
  topics: string[];
  data: string;
}

export interface HolderRow {
  address: string;
  /** Whole tokens held, rounded down. */
  amount: number;
  /** Share of the total supply, 0..100. */
  percent: number;
  label?: string;
  /** True when the address has code on chain (a pool, a vault, a router), not a person's wallet. */
  contract?: boolean;
}

export interface HolderSnapshot {
  holders: number;
  top: HolderRow[];
  /** Everything at the burn address, whoever sent it. Kept apart from `top`, which that address can drop out of. */
  burned: Pick<HolderRow, "amount" | "percent">;
  block: number;
  updatedAt: string;
}

/**
 * Whether code on an address makes it a contract. An EIP-7702 delegation (0xef0100 followed by a 20-byte address,
 * 23 bytes in all) is a person's wallet that has switched on smart-wallet features, so it is not one.
 */
export function isContractCode(code: string): boolean {
  const hex = code.toLowerCase();
  if (hex === "" || hex === "0x") return false;
  return !(hex.startsWith("0xef0100") && hex.length === 2 + 46);
}

export const addressOf = (topic: string) => `0x${topic.slice(-40).toLowerCase()}`;

/** Apply Transfer logs to a balance map. Logs that are not a standard Transfer (three topics) are skipped. */
export function applyTransfers(balances: Map<string, bigint>, logs: readonly TransferLog[]): void {
  for (const log of logs) {
    if (log.topics.length !== 3 || log.topics[0]?.toLowerCase() !== TRANSFER_TOPIC) continue;
    const value = BigInt(log.data === "0x" ? 0 : log.data);
    const from = addressOf(log.topics[1]);
    const to = addressOf(log.topics[2]);
    balances.set(from, (balances.get(from) ?? 0n) - value);
    balances.set(to, (balances.get(to) ?? 0n) + value);
  }
}

const shareOf = (balance: bigint, supply: bigint, unit: bigint) => ({ amount: Number(balance / unit), percent: Number((balance * 1_000_000n) / supply) / 10_000 });

/** The largest holders as shares of `supply`. The zero address is the mint source, not a holder. */
export function rankHolders(balances: ReadonlyMap<string, bigint>, supply: bigint, limit: number, labels: Readonly<Record<string, string>> = {}, unit = 1n): { holders: number; top: HolderRow[] } {
  const zero = "0x0000000000000000000000000000000000000000";
  const held = [...balances].filter(([address, balance]) => address !== zero && balance > 0n);
  held.sort((a, b) => (a[1] === b[1] ? a[0].localeCompare(b[0]) : a[1] > b[1] ? -1 : 1));
  const top = held.slice(0, limit).map(([address, balance]) => {
    const row: HolderRow = { address, ...shareOf(balance, supply, unit) };
    const label = labels[address];
    if (label) row.label = label;
    return row;
  });
  return { holders: held.length, top };
}

interface IndexOptions {
  rpc: string;
  contract: string;
  fromBlock: number;
  supply: bigint;
  /** 10^decimals, so amounts are whole tokens. */
  unit?: bigint;
  labels: Readonly<Record<string, string>>;
  burnAddress: string;
  /** Largest block range asked for in one eth_getLogs. Halved when the node refuses. */
  chunk?: number;
  /** A snapshot younger than this is served without asking the chain. */
  maxAgeMs?: number;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export class HolderIndex {
  private balances = new Map<string, bigint>();
  private readonly cursor: Cursor;
  private snapshot: HolderSnapshot | null = null;
  private fetchedAt = 0;
  private inFlight: Promise<HolderSnapshot> | null = null;
  /** Whether an address has code. An address's code does not change once it is a contract, so this is kept. */
  private hasCode = new Map<string, boolean>();
  private readonly opts: Required<Omit<IndexOptions, "fetchImpl" | "now">> & { fetchImpl: typeof fetch; now: () => number };

  constructor(options: IndexOptions) {
    this.opts = { chunk: 400_000, maxAgeMs: 60_000, unit: 1n, fetchImpl: fetch, now: Date.now, ...options };
    this.cursor = cursorFrom(options.fromBlock, this.opts.chunk);
  }

  /** The latest snapshot, refreshing first when it is older than maxAgeMs. Concurrent callers share one refresh. */
  async get(limit = 20): Promise<HolderSnapshot> {
    const fresh = this.snapshot && this.opts.now() - this.fetchedAt < this.opts.maxAgeMs;
    if (!fresh) {
      this.inFlight ??= this.refresh(limit).finally(() => (this.inFlight = null));
      await this.inFlight;
    }
    return this.snapshot as HolderSnapshot;
  }

  /** The last good snapshot without asking the chain, for when a refresh fails. */
  latest(): HolderSnapshot | null {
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

  private async refresh(limit: number): Promise<HolderSnapshot> {
    const head = Number(BigInt(await this.rpc<string>("eth_blockNumber", [])));
    await scanBlocks(
      this.cursor,
      head,
      (from, to) => this.rpc<TransferLog[]>("eth_getLogs", [{ address: this.opts.contract, topics: [TRANSFER_TOPIC], fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` }]),
      (logs) => applyTransfers(this.balances, logs),
    );
    const { holders, top } = rankHolders(this.balances, this.opts.supply, limit, this.opts.labels, this.opts.unit);
    for (const row of top) {
      /* A wallet can become a contract later (CREATE2 to a known address), so only "is a contract" is cached. */
      if (!this.hasCode.get(row.address)) {
        try {
          const code = await this.rpc<string>("eth_getCode", [row.address, "latest"]);
          this.hasCode.set(row.address, isContractCode(code));
        } catch {
          /* Unknown this time; the row is shown without the mark and asked again next refresh. */
        }
      }
      if (this.hasCode.get(row.address)) row.contract = true;
    }
    const burned = shareOf(this.balances.get(this.opts.burnAddress.toLowerCase()) ?? 0n, this.opts.supply, this.opts.unit);
    this.snapshot = { holders, top, burned, block: head, updatedAt: new Date(this.opts.now()).toISOString() };
    this.fetchedAt = this.opts.now();
    return this.snapshot;
  }
}
