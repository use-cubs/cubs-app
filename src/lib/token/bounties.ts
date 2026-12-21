/**
 * Bounties (contracts/src/CubsBounties.sol), read from the contract's own events on the chain.
 *
 * The contract holds the rewards and enforces every rule; this file only lists what happened, so the page can show it.
 * Like burns.ts, it reads eth_getLogs from the block the contract was deployed in, and each refresh reads only the
 * blocks it has not seen. Titles and links are whatever the poster or solver typed: they are returned as plain text,
 * and a link is passed on only when it is an https:// address, so nothing here can become markup or a script link.
 */

export const BOUNTY_TOPICS = {
  posted: "0x62b22bcd75f98fd3953c79bd56733f4e5064393aecf96a65fffacd66b2c69eb6",
  submitted: "0x71aec0d50e8a69a1d4f07d89042ebd0492b15296f29acb0d797a68ca4bffcaa7",
  awarded: "0x6c1f1b69ffeff9cf7f16c19bbce836e340827146e39bc51981ec376c17b2587b",
  refunded: "0x957b29e564a03d6f5672ace52e43d040b4450c9ccdd4c2a0200125971af012eb",
} as const;

/** The contract's fixed periods (CubsBounties.sol), in seconds. */
export const REVIEW_SECONDS = 7 * 86_400;
export const RESOLVE_SECONDS = 30 * 86_400;

export interface BountyLog {
  topics: string[];
  data: string;
  blockNumber: string;
  transactionHash: string;
  logIndex?: string;
}

export interface Submission {
  solver: string;
  link: string | null;
  block: number;
}

export interface Bounty {
  id: number;
  poster: string;
  /** The reward in the token's smallest unit, as a decimal string. */
  amount: string;
  /** Unix seconds. */
  deadline: number;
  title: string;
  link: string | null;
  status: "open" | "paid" | "refunded";
  submissions: Submission[];
  winner: string | null;
  paid: string | null;
  burned: string | null;
  byCubs: boolean;
  postedBlock: number;
  postedTx: string;
  settledTx: string | null;
}

/**
 * Where an open bounty stands at `nowSeconds`: taking submissions, waiting for its poster, waiting for Cubs, or open to
 * its poster to reclaim. A settled bounty is "done".
 */
export type Phase = "submitting" | "review" | "cubs" | "reclaim" | "done";

export function phaseOf(b: Pick<Bounty, "status" | "deadline" | "submissions">, nowSeconds: number): Phase {
  if (b.status !== "open") return "done";
  if (nowSeconds < b.deadline) return "submitting";
  if (nowSeconds < b.deadline + REVIEW_SECONDS) return "review";
  if (b.submissions.length > 0 && nowSeconds < b.deadline + REVIEW_SECONDS + RESOLVE_SECONDS) return "cubs";
  return b.submissions.length > 0 ? "reclaim" : "review";
}

const word = (data: string, index: number) => data.slice(2 + index * 64, 2 + (index + 1) * 64);
const addressOf = (topic: string) => `0x${topic.slice(-40).toLowerCase()}`;

/** The ABI string whose offset is in word `index` of the log data, or null when the data is malformed. */
export function readString(data: string, index: number): string | null {
  try {
    const offset = Number(BigInt(`0x${word(data, index)}`));
    if (offset % 32 !== 0 || offset > data.length) return null;
    const lengthAt = 2 + offset * 2;
    const length = Number(BigInt(`0x${data.slice(lengthAt, lengthAt + 64)}`));
    if (length > 1024) return null;
    const hex = data.slice(lengthAt + 64, lengthAt + 64 + length * 2);
    if (hex.length !== length * 2) return null;
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } catch {
    return null;
  }
}

/** Plain, single-line text: control characters and bidirectional overrides removed, spaces collapsed. */
export function cleanText(text: string, max: number): string {
  return text
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** An https:// link with a host, or null. Anything else (javascript:, data:, http:, bare text) is dropped. */
export function safeLink(text: string | null): string | null {
  if (!text) return null;
  const value = cleanText(text, 300);
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

export interface BountyState {
  byId: Map<number, Bounty>;
  seen: Set<string>;
}

export function emptyState(): BountyState {
  return { byId: new Map(), seen: new Set() };
}

/**
 * Apply the contract's logs in chain order. A log that is not one of the four events, is malformed, or was already
 * applied is skipped, so a repeated read changes nothing.
 */
export function applyBountyLogs(state: BountyState, logs: readonly BountyLog[]): void {
  const ordered = [...logs].sort(
    (a, b) => Number(BigInt(a.blockNumber) - BigInt(b.blockNumber)) || Number(BigInt(a.logIndex ?? "0x0") - BigInt(b.logIndex ?? "0x0")),
  );
  for (const log of ordered) {
    const key = `${log.transactionHash.toLowerCase()}:${log.logIndex ?? ""}`;
    if (state.seen.has(key)) continue;
    const topic = log.topics[0]?.toLowerCase();
    if (log.topics.length !== 3 || !/^0x[0-9a-f]*$/i.test(log.data)) continue;
    const id = Number(BigInt(log.topics[1]));
    const who = addressOf(log.topics[2]);
    const block = Number(BigInt(log.blockNumber));
    const bounty = state.byId.get(id);
    if (topic === BOUNTY_TOPICS.posted) {
      if (bounty) continue;
      const title = readString(log.data, 2);
      const link = readString(log.data, 3);
      if (title === null) continue;
      state.byId.set(id, {
        id,
        poster: who,
        amount: BigInt(`0x${word(log.data, 0)}`).toString(),
        deadline: Number(BigInt(`0x${word(log.data, 1)}`)),
        title: cleanText(title, 140) || "Untitled",
        link: safeLink(link),
        status: "open",
        submissions: [],
        winner: null,
        paid: null,
        burned: null,
        byCubs: false,
        postedBlock: block,
        postedTx: log.transactionHash.toLowerCase(),
        settledTx: null,
      });
    } else if (topic === BOUNTY_TOPICS.submitted && bounty) {
      const link = safeLink(readString(log.data, 0));
      const existing = bounty.submissions.find((s) => s.solver === who);
      if (existing) {
        existing.link = link;
        existing.block = block;
      } else {
        bounty.submissions.push({ solver: who, link, block });
      }
    } else if (topic === BOUNTY_TOPICS.awarded && bounty) {
      bounty.status = "paid";
      bounty.winner = who;
      bounty.paid = BigInt(`0x${word(log.data, 0)}`).toString();
      bounty.burned = BigInt(`0x${word(log.data, 1)}`).toString();
      bounty.byCubs = BigInt(`0x${word(log.data, 3)}`) !== 0n;
      bounty.settledTx = log.transactionHash.toLowerCase();
    } else if (topic === BOUNTY_TOPICS.refunded && bounty) {
      bounty.status = "refunded";
      bounty.byCubs = BigInt(`0x${word(log.data, 1)}`) !== 0n;
      bounty.settledTx = log.transactionHash.toLowerCase();
    } else {
      continue;
    }
    state.seen.add(key);
  }
}

export interface BountySnapshot {
  bounties: Bounty[];
  block: number;
  updatedAt: string;
}

interface IndexOptions {
  rpc: string;
  contract: string;
  fromBlock: number;
  chunk?: number;
  maxAgeMs?: number;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export class BountyIndex {
  private state = emptyState();
  private nextBlock: number;
  private chunk: number;
  private snapshot: BountySnapshot | null = null;
  private fetchedAt = 0;
  private inFlight: Promise<BountySnapshot> | null = null;
  private readonly opts: Required<Omit<IndexOptions, "fetchImpl" | "now">> & { fetchImpl: typeof fetch; now: () => number };

  constructor(options: IndexOptions) {
    this.opts = { chunk: 400_000, maxAgeMs: 20_000, fetchImpl: fetch, now: Date.now, ...options };
    this.nextBlock = options.fromBlock;
    this.chunk = this.opts.chunk;
  }

  /** The latest snapshot, refreshing first when it is older than maxAgeMs. Concurrent callers share one refresh. */
  async get(): Promise<BountySnapshot> {
    const fresh = this.snapshot && this.opts.now() - this.fetchedAt < this.opts.maxAgeMs;
    if (!fresh) {
      this.inFlight ??= this.refresh().finally(() => (this.inFlight = null));
      await this.inFlight;
    }
    return this.snapshot as BountySnapshot;
  }

  latest(): BountySnapshot | null {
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

  private async refresh(): Promise<BountySnapshot> {
    const head = Number(BigInt(await this.rpc<string>("eth_blockNumber", [])));
    let tries = 0;
    while (this.nextBlock <= head) {
      const to = Math.min(this.nextBlock + this.chunk - 1, head);
      let logs: BountyLog[];
      try {
        logs = await this.rpc<BountyLog[]>("eth_getLogs", [
          { address: this.opts.contract, fromBlock: `0x${this.nextBlock.toString(16)}`, toBlock: `0x${to.toString(16)}` },
        ]);
      } catch (error) {
        /* A node that refuses a wide range answers again for a narrower one; give up after a few halvings. */
        if (++tries > 12 || this.chunk <= 50) throw error;
        this.chunk = Math.floor(this.chunk / 2);
        continue;
      }
      applyBountyLogs(this.state, logs);
      this.nextBlock = to + 1;
    }
    const bounties = [...this.state.byId.values()]
      .map((b) => ({ ...b, submissions: b.submissions.map((s) => ({ ...s })) }))
      .sort((a, b) => b.id - a.id);
    this.snapshot = { bounties, block: head, updatedAt: new Date(this.opts.now()).toISOString() };
    this.fetchedAt = this.opts.now();
    return this.snapshot;
  }
}
