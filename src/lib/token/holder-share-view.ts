/**
 * What /holders/ shows: the pot and who receives the fees, read from the chain, and every payout so far, read from the
 * database, where holder-share.ts writes it from the contract's own events.
 */
import type { Pool } from "pg";
import { addr } from "./evm-client.ts";
import { lastCutoff, type ChainNode, type ShareConfig } from "./holder-share.ts";
import { isContractCode } from "./holders.ts";
import { DAY_MS } from "./staking.ts";

const BALANCE_OF = "0x70a08231";
const STAKED = "0x98807d84";
const POT = "0x4ba2363a";
const GET_LAUNCHED_TOKEN = "0x3cf28b5a";
/** The factory's record of a launch starts with the token, its pool, the creator and the address the fees go to. */
const RECIPIENT_WORD = 3;

/** Look-ups that may reach the chain in one minute, over all visitors, so the page cannot be used to exhaust the node. */
const LOOKUPS_A_MINUTE = 60;

export interface LiveShare {
  /** Whether Pons pays the trading fees to the contract now. */
  on: boolean;
  /** What holders have waiting: the pot, and their part of fees the contract has not split yet. */
  potWei: string;
  /** The next 12:00 UTC. */
  nextAt: string;
}

const call = (to: string, data: string): [string, unknown[]] => ["eth_call", [{ to, data }, "latest"]];

export async function readLive(node: ChainNode, config: ShareConfig & { factory: string; percent: number }, now = Date.now()): Promise<LiveShare> {
  const { share, escrow, factory, token } = config;
  const answers = await node.askAll<string>([
    call(share, POT),
    ["eth_getBalance", [share, "latest"]],
    call(escrow, BALANCE_OF + addr(share)),
    call(factory, GET_LAUNCHED_TOKEN + addr(token)),
  ]);
  const [pot, balance, waiting] = answers.slice(0, 3).map(BigInt) as [bigint, bigint, bigint];
  const recipient = answers[3]!.slice(2 + RECIPIENT_WORD * 64 + 24, 2 + (RECIPIENT_WORD + 1) * 64);
  return {
    on: `0x${recipient}`.toLowerCase() === share.toLowerCase(),
    potWei: (pot + ((balance - pot + waiting) * BigInt(config.percent)) / 100n).toString(),
    nextAt: new Date(lastCutoff(now) + DAY_MS).toISOString(),
  };
}

export interface PaidRound {
  day: string;
  wei: string;
  wallets: number;
  txs: string[];
}

export interface ShareHistory {
  /** All the ETH holders have been sent, and how many different wallets got some. */
  wei: string;
  wallets: number;
  rounds: PaidRound[];
}

const PAID = `tx_hash IS NOT NULL AND NOT refused`;

export async function shareHistory(pool: Pool, limit = 30): Promise<ShareHistory> {
  const all = await pool.query<{ wei: string; wallets: number }>(`SELECT COALESCE(SUM(amount_wei), 0)::text AS wei, COUNT(DISTINCT wallet)::int AS wallets FROM holder_payments WHERE ${PAID}`);
  const rounds = await pool.query<PaidRound>(
    `SELECT day::text, SUM(amount_wei)::text AS wei, COUNT(*)::int AS wallets, array_agg(DISTINCT tx_hash) AS txs
     FROM holder_payments WHERE ${PAID} GROUP BY day ORDER BY day DESC LIMIT $1`,
    [limit],
  );
  return { ...all.rows[0]!, rounds: rounds.rows };
}

export interface WalletShare {
  /** Why it counts or not: "few" holds too little, "contract" has code, "left_out" is on the list of wallets that never count. */
  standing: "counts" | "few" | "contract" | "left_out";
  /** In the token's smallest unit. */
  held: string;
  staked: string;
  /** Its part of all the $CUBS that counted in the last payout, 0..100; null before the first payout. */
  percent: number | null;
  wei: string;
  payments: Array<{ day: string; wei: string; tx: string }>;
}

export class WalletLookup {
  private times: number[] = [];
  private readonly pool: Pool;
  private readonly node: ChainNode;
  private readonly config: ShareConfig;
  private readonly now: () => number;

  constructor(pool: Pool, node: ChainNode, config: ShareConfig, now: () => number = Date.now) {
    this.pool = pool;
    this.node = node;
    this.config = config;
    this.now = now;
  }

  /** `wallet` in lower case. Null when too many people are asking at once. */
  async get(wallet: string): Promise<WalletShare | null> {
    this.times = this.times.filter((at) => at > this.now() - 60_000);
    if (this.times.length >= LOOKUPS_A_MINUTE) return null;
    this.times.push(this.now());

    const { token, staking, min, leftOut } = this.config;
    const [held, staked, code] = await this.node.askAll<string>([call(token, BALANCE_OF + addr(wallet)), call(staking, STAKED + addr(wallet)), ["eth_getCode", [wallet, "latest"]]]);
    const total = BigInt(held!) + BigInt(staked!);
    const standing = leftOut.has(wallet) ? "left_out" : isContractCode(code!) ? "contract" : total < min ? "few" : "counts";

    const last = await this.pool.query<{ counted: string }>(`SELECT counted::text FROM holder_rounds WHERE paid_at IS NOT NULL ORDER BY day DESC LIMIT 1`);
    const counted = last.rows[0] ? BigInt(last.rows[0].counted) : 0n;
    const all = await this.pool.query<{ wei: string }>(`SELECT COALESCE(SUM(amount_wei), 0)::text AS wei FROM holder_payments WHERE wallet = $1 AND ${PAID}`, [wallet]);
    const payments = await this.pool.query<{ day: string; wei: string; tx: string }>(
      `SELECT day::text, amount_wei::text AS wei, tx_hash AS tx FROM holder_payments WHERE wallet = $1 AND ${PAID} ORDER BY day DESC LIMIT 30`,
      [wallet],
    );
    return {
      standing,
      held: BigInt(held!).toString(),
      staked: BigInt(staked!).toString(),
      percent: standing === "counts" && counted > 0n ? Math.min(100, Number((total * 1_000_000n) / counted) / 10_000) : null,
      wei: all.rows[0]!.wei,
      payments: payments.rows,
    };
  }
}
