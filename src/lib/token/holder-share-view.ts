/**
 * What /holders/ shows: the pot and who receives the fees, read from the chain, and every payout so far, read from the
 * database, where holder-share.ts writes it from what the contracts did. Payouts went out in ETH once a day before they
 * went out in $CUBS, and both are listed.
 */
import type { Pool } from "pg";
import { addr } from "./evm-client.ts";
import { atPoolPrice, nextCutoff, parsePool, poolCalls, type ChainNode, type ShareConfig } from "./holder-share.ts";
import { isContractCode } from "./holders.ts";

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
  /** The ETH holders have waiting: the pot, and their part of fees the contract has not split yet. */
  potWei: string;
  /** About how much $CUBS that buys at the price now, with the trading fee taken off. */
  potCubs: string;
  /** The next payout time, and the hours between two. */
  nextAt: string;
  everyHours: number;
}

const call = (to: string, data: string): [string, unknown[]] => ["eth_call", [{ to, data }, "latest"]];

export async function readLive(node: ChainNode, config: ShareConfig & { factory: string; percent: number; feePercent: number }, now = Date.now()): Promise<LiveShare> {
  const { share, payout, escrow, factory, token } = config;
  const answers = await node.askAll<string>([
    call(share, POT),
    ["eth_getBalance", [share, "latest"]],
    call(escrow, BALANCE_OF + addr(share)),
    ["eth_getBalance", [payout, "latest"]],
    call(token, BALANCE_OF + addr(payout)),
    call(factory, GET_LAUNCHED_TOKEN + addr(token)),
    ...poolCalls(config),
  ]);
  const [pot, balance, waiting, moved, bought] = answers.slice(0, 5).map(BigInt) as [bigint, bigint, bigint, bigint, bigint];
  const recipient = answers[5]!.slice(2 + RECIPIENT_WORD * 64 + 24, 2 + (RECIPIENT_WORD + 1) * 64);
  const potWei = pot + ((balance - pot + waiting) * BigInt(config.percent)) / 100n + moved;
  return {
    on: `0x${recipient}`.toLowerCase() === share.toLowerCase(),
    potWei: potWei.toString(),
    potCubs: (bought + (atPoolPrice(potWei, parsePool(answers[6]!, answers[7]!)) * BigInt(100 - config.feePercent)) / 100n).toString(),
    nextAt: new Date(nextCutoff(now, config)).toISOString(),
    everyHours: config.everyMs / 3_600_000,
  };
}

export type Coin = "CUBS" | "ETH";

export interface PaidRound {
  /** When the hours it looked at ended. */
  at: string;
  /** What was sent, and how much of it in its smallest unit. */
  coin: Coin;
  amount: string;
  /** The ETH it came from: what bought the $CUBS, or the ETH that was sent. */
  wei: string;
  wallets: number;
  /** The transactions that bought the $CUBS, and those that sent it. */
  buys: string[];
  txs: string[];
}

export interface ShareHistory {
  /** All the $CUBS holders have been sent, the ETH that bought it, and the ETH they were sent before that. */
  cubs: string;
  cubsWei: string;
  wei: string;
  /** How many different wallets got some. */
  wallets: number;
  rounds: PaidRound[];
  /** Whether there are older payouts than the ones in `rounds`. */
  more: boolean;
}

const PAID_ETH = `tx_hash IS NOT NULL AND NOT refused`;
/** The payouts in ETH looked at the 24 hours before noon. */
const ETH_AT = `((day + TIME '12:00') AT TIME ZONE 'UTC')`;

/** The latest payouts, newest first, or the latest before a moment. */
export async function shareHistory(pool: Pool, { before = null, limit = 30 }: { before?: Date | null; limit?: number } = {}): Promise<ShareHistory> {
  const all = await pool.query<{ cubs: string; cubsWei: string; wei: string; wallets: number }>(
    `SELECT (SELECT COALESCE(SUM(amount), 0) FROM holder_payout_wallets WHERE tx_hash IS NOT NULL)::text AS cubs,
            (SELECT COALESCE(SUM(spent_wei), 0) FROM holder_payouts p WHERE EXISTS (SELECT 1 FROM holder_payout_wallets w WHERE w.ends_at = p.ends_at AND w.tx_hash IS NOT NULL))::text AS "cubsWei",
            (SELECT COALESCE(SUM(amount_wei), 0) FROM holder_payments WHERE ${PAID_ETH})::text AS wei,
            (SELECT COUNT(*) FROM (SELECT wallet FROM holder_payout_wallets WHERE tx_hash IS NOT NULL UNION SELECT wallet FROM holder_payments WHERE ${PAID_ETH}) AS paid)::int AS wallets`,
  );
  const rounds = await pool.query<Omit<PaidRound, "at"> & { at: Date }>(
    `SELECT * FROM (
       SELECT p.ends_at AS at, 'CUBS' AS coin, SUM(w.amount)::text AS amount, p.spent_wei::text AS wei, COUNT(*)::int AS wallets, p.buy_txs AS buys, array_agg(DISTINCT w.tx_hash) AS txs
       FROM holder_payouts p JOIN holder_payout_wallets w USING (ends_at) WHERE w.tx_hash IS NOT NULL GROUP BY p.ends_at
       UNION ALL
       SELECT ${ETH_AT}, 'ETH', SUM(amount_wei)::text, SUM(amount_wei)::text, COUNT(*)::int, '{}'::text[], array_agg(DISTINCT tx_hash)
       FROM holder_payments WHERE ${PAID_ETH} GROUP BY day
     ) AS payouts WHERE $1::timestamptz IS NULL OR at < $1 ORDER BY at DESC LIMIT $2`,
    [before, limit + 1],
  );
  return { ...all.rows[0]!, rounds: rounds.rows.slice(0, limit).map((round) => ({ ...round, at: round.at.toISOString() })), more: rounds.rows.length > limit };
}

export interface WalletShare {
  /** Why it counts or not: "few" holds too little, "contract" has code, "left_out" is on the list of wallets that never count. */
  standing: "counts" | "few" | "contract" | "left_out";
  /** In the token's smallest unit. */
  held: string;
  staked: string;
  /** Its part of all the $CUBS that counted in the last payout, 0..100; null before the first payout. */
  percent: number | null;
  /** All it has been sent, in $CUBS and in ETH. */
  cubs: string;
  wei: string;
  payments: Array<{ at: string; coin: Coin; amount: string; tx: string }>;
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

    const last = await this.pool.query<{ counted: string }>(
      `SELECT counted::text FROM (
         SELECT ends_at AS at, counted FROM holder_payouts WHERE paid_at IS NOT NULL UNION ALL SELECT ${ETH_AT}, counted FROM holder_rounds WHERE paid_at IS NOT NULL
       ) AS payouts ORDER BY at DESC LIMIT 1`,
    );
    const counted = last.rows[0] ? BigInt(last.rows[0].counted) : 0n;
    const all = await this.pool.query<{ cubs: string; wei: string }>(
      `SELECT (SELECT COALESCE(SUM(amount), 0) FROM holder_payout_wallets WHERE wallet = $1 AND tx_hash IS NOT NULL)::text AS cubs,
              (SELECT COALESCE(SUM(amount_wei), 0) FROM holder_payments WHERE wallet = $1 AND ${PAID_ETH})::text AS wei`,
      [wallet],
    );
    const payments = await this.pool.query<{ at: Date; coin: Coin; amount: string; tx: string }>(
      `SELECT * FROM (
         SELECT ends_at AS at, 'CUBS' AS coin, amount::text, tx_hash AS tx FROM holder_payout_wallets WHERE wallet = $1 AND tx_hash IS NOT NULL
         UNION ALL
         SELECT ${ETH_AT}, 'ETH', amount_wei::text, tx_hash FROM holder_payments WHERE wallet = $1 AND ${PAID_ETH}
       ) AS mine ORDER BY at DESC LIMIT 30`,
      [wallet],
    );
    return {
      standing,
      held: BigInt(held!).toString(),
      staked: BigInt(staked!).toString(),
      percent: standing === "counts" && counted > 0n ? Math.min(100, Number((total * 1_000_000n) / counted) / 10_000) : null,
      ...all.rows[0]!,
      payments: payments.rows.map((payment) => ({ ...payment, at: payment.at.toISOString() })),
    };
  }
}
