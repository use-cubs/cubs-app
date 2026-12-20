/**
 * Staking $CUBS for Cubs credit (db/021_staking.sql, contracts/src/CubsStaking.sol).
 *
 * The contract holds the tokens and has no owner. This module copies its events into the database and, once a UTC day
 * is over and the chain has been read past its end, pays each linked account its reward for that day.
 *
 * What a wallet earns for a day is decided by the smallest stake it held at any moment of that day, starting from what
 * it held at 00:00 UTC. Tokens staked during the day count from the next day, and tokens taken out during the day
 * lose that day. So staking for an hour, or borrowing tokens to stake for a block, earns nothing, while unstaking
 * stays instant.
 *
 * The reward is a yearly rate on what an account's stake is worth in US dollars, paid as credit each day, with no
 * shared pool: one staker's reward does not shrink when others stake. Each day has one price: the median of the
 * samples (`recordStakePrice`, every five minutes) inside that day's snapshot hour, which is set on the server and not
 * published, so nobody knows which hour to push. An account holding fewer than `minTokens` earns nothing; above
 * `maxUsd` of value it counts as `maxUsd`. Both limits apply per account, summed over all its wallets, so splitting a
 * stake across wallets earns nothing extra.
 */
import { randomBytes } from "node:crypto";
import type { Pool } from "pg";

export const STAKED_TOPIC = "0xa98fe7d2204baa1060672de0612aecc1197e5cd1fc4bb5e6f5f4b8c357052e8e";
export const UNSTAKED_TOPIC = "0x7fc4727e062e336010f2c282598ef5f14facb3de68cf8195c2f23e1454b2b74e";
export const LINKED_TOPIC = "0xad56c1ece71d893f57a45769165b66191473a3d4c972659f43e9a34a2c80eb17";
export const DAY_MS = 86_400_000;
const ZERO32 = `0x${"0".repeat(64)}`;
const HEX32 = /^0x[0-9a-f]{64}$/;

export type StakeKind = "stake" | "unstake" | "link";

export interface StakeEvent {
  wallet: string;
  kind: StakeKind;
  /** The account code, or null for an unstake and for a stake that keeps the current link. */
  account: string | null;
  amount: bigint;
  /** The wallet's stake after the event; null for a link. */
  balance: bigint | null;
  /** Milliseconds since the epoch. */
  time: number;
  block: number;
  logIndex: number;
}

export interface DayShare {
  eligible: bigint;
  account: string | null;
}

/** The account a stake or link event sets: a stake with a zero code keeps the old link, a zero link removes it. */
function linkAfter(event: StakeEvent, current: string | null): string | null {
  if (event.kind === "unstake") return current;
  if (event.kind === "stake") return event.account && event.account !== ZERO32 ? event.account : current;
  return event.account && event.account !== ZERO32 ? event.account : null;
}

/**
 * Each wallet's eligible stake for the day [start, end): its stake at `start`, lowered to the smallest balance it had
 * at any event inside the day. `events` must be in chain order. Only wallets with something eligible are returned,
 * each with the account it is linked to at the end of the day.
 */
export function eligibleForDay(events: StakeEvent[], start: number, end: number): Map<string, DayShare> {
  const balance = new Map<string, bigint>();
  const link = new Map<string, string | null>();
  let lowest: Map<string, bigint> | null = null;
  for (const event of events) {
    if (event.time >= end) break;
    if (event.time >= start && lowest === null) lowest = new Map(balance);
    link.set(event.wallet, linkAfter(event, link.get(event.wallet) ?? null));
    if (event.balance === null) continue;
    balance.set(event.wallet, event.balance);
    if (lowest) {
      const floor = lowest.get(event.wallet) ?? 0n;
      if (event.balance < floor) lowest.set(event.wallet, event.balance);
    }
  }
  lowest ??= new Map(balance);
  const out = new Map<string, DayShare>();
  for (const [wallet, amount] of lowest) {
    if (amount > 0n) out.set(wallet, { eligible: amount, account: link.get(wallet) ?? null });
  }
  return out;
}

export interface RewardRule {
  /** Yearly rate on the stake's dollar value, a whole number of percent. */
  aprPercent: number;
  /** An account holding fewer tokens than this, in whole tokens, earns nothing. */
  minTokens: number;
  /** An account's stake counts as at most this much. */
  maxUsd: number;
}

/** What `amount` tokens (18 decimals) are worth in micro-dollars at `usd18` dollars per token times 1e18. */
export function valueMicro(amount: bigint, usd18: bigint): bigint {
  return (amount * usd18) / 10n ** 30n;
}

/** One day's reward, in micro-dollars, for `held` tokens (18 decimals) at the day's price `usd18`. Rounded down. */
export function dailyRewardMicro(held: bigint, usd18: bigint, rule: RewardRule): bigint {
  if (held <= 0n || held < BigInt(rule.minTokens) * 10n ** 18n) return 0n;
  const value = valueMicro(held, usd18);
  const max = BigInt(rule.maxUsd) * 1_000_000n;
  const counted = value > max ? max : value;
  return (counted * BigInt(rule.aprPercent)) / 36_500n;
}

/** Splits `amount` by weight, rounding each share down so the sum never exceeds it. */
export function splitByWeight<K>(amount: bigint, weights: Map<K, bigint>): Map<K, bigint> {
  let total = 0n;
  for (const w of weights.values()) total += w;
  const out = new Map<K, bigint>();
  if (total === 0n || amount <= 0n) return out;
  for (const [key, w] of weights) out.set(key, (amount * w) / total);
  return out;
}

export function dayStart(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

export function dayOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/* ── the account code ─────────────────────────────────────────────────────────── */

export function isStakeCode(value: unknown): value is string {
  return typeof value === "string" && HEX32.test(value) && value !== ZERO32;
}

/** The account's code, made on first ask. */
export async function ensureStakeCode(pool: Pool, userId: string): Promise<string> {
  await pool.query(`INSERT INTO stake_accounts (user_id, code) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING`, [userId, `0x${randomBytes(32).toString("hex")}`]);
  const row = await pool.query<{ code: string }>(`SELECT code FROM stake_accounts WHERE user_id = $1`, [userId]);
  return row.rows[0]!.code;
}

/* ── reading the chain ─────────────────────────────────────────────────────────── */

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export interface ChainLog {
  address: string;
  topics: string[];
  data: string;
  blockNumber: string;
  logIndex: string;
  transactionHash: string;
  removed?: boolean;
}

async function rpc<T>(fetchImpl: FetchLike, url: string, method: string, params: unknown[]): Promise<T> {
  const res = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`${method}: http`);
  const body = (await res.json()) as { result?: T; error?: { message?: string } };
  if (body.error || body.result === undefined) throw new Error(`${method}: ${body.error?.message ?? "no result"}`);
  return body.result;
}

const word = (data: string, i: number) => BigInt(`0x${data.slice(2 + i * 64, 2 + (i + 1) * 64) || "0"}`);
const addressOf = (topic: string) => `0x${topic.slice(-40)}`.toLowerCase();

/** One contract log as an event, or null for anything this contract would not emit. Time is filled in by the caller. */
export function parseStakeLog(log: ChainLog, contract: string): Omit<StakeEvent, "time"> | null {
  if (log.removed || log.address.toLowerCase() !== contract.toLowerCase()) return null;
  const topic = (log.topics[0] ?? "").toLowerCase();
  const wallet = log.topics[1] ? addressOf(log.topics[1]) : null;
  if (!wallet) return null;
  const base = { wallet, block: Number(BigInt(log.blockNumber)), logIndex: Number(BigInt(log.logIndex)) };
  if (topic === STAKED_TOPIC && log.topics[2] && log.data.length >= 130) {
    const account = log.topics[2].toLowerCase();
    return { ...base, kind: "stake", account: account === ZERO32 ? null : account, amount: word(log.data, 0), balance: word(log.data, 1) };
  }
  if (topic === UNSTAKED_TOPIC && log.data.length >= 130) {
    return { ...base, kind: "unstake", account: null, amount: word(log.data, 0), balance: word(log.data, 1) };
  }
  if (topic === LINKED_TOPIC && log.topics[2]) {
    const account = log.topics[2].toLowerCase();
    return { ...base, kind: "link", account: account === ZERO32 ? ZERO32 : account, amount: 0n, balance: null };
  }
  return null;
}

export interface SyncOptions {
  rpc: string;
  contract: string;
  fromBlock: number;
  /** Blocks left unread at the tip (default 20, about 2 seconds on Robinhood Chain), so a reorganised block is never stored. */
  confirmations?: number;
  maxRange?: number;
  /** How many ranges one call reads at most, so a long catch-up is spread over several passes. */
  maxRanges?: number;
  fetchImpl?: FetchLike;
}

/** Reads the contract's new events into stake_events and moves the cursor. Returns how many were stored. */
export async function syncStakeEvents(pool: Pool, opts: SyncOptions): Promise<number> {
  const fetchImpl = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const contract = opts.contract.toLowerCase();
  const cursor = await pool.query<{ next_block: string }>(`SELECT next_block FROM stake_cursor WHERE id = 1`);
  let next = cursor.rows[0] ? Number(cursor.rows[0].next_block) : opts.fromBlock;
  const head = Number(BigInt(await rpc<string>(fetchImpl, opts.rpc, "eth_blockNumber", []))) - (opts.confirmations ?? 20);
  if (head < next) return 0;
  const times = new Map<number, number>();
  const timeOf = async (block: number) => {
    let t = times.get(block);
    if (t === undefined) {
      const b = await rpc<{ timestamp: string }>(fetchImpl, opts.rpc, "eth_getBlockByNumber", [`0x${block.toString(16)}`, false]);
      t = Number(BigInt(b.timestamp)) * 1000;
      times.set(block, t);
    }
    return t;
  };
  let stored = 0;
  let range = opts.maxRange ?? 5000;
  for (let i = 0; i < (opts.maxRanges ?? 20) && next <= head; i++) {
    const to = Math.min(head, next + range - 1);
    let logs: ChainLog[];
    try {
      logs = await rpc<ChainLog[]>(fetchImpl, opts.rpc, "eth_getLogs", [{ address: contract, topics: [[STAKED_TOPIC, UNSTAKED_TOPIC, LINKED_TOPIC]], fromBlock: `0x${next.toString(16)}`, toBlock: `0x${to.toString(16)}` }]);
    } catch (error) {
      if (range > 100) {
        range = Math.floor(range / 2);
        i--;
        continue;
      }
      throw error;
    }
    const rows: Array<StakeEvent & { txHash: string }> = [];
    for (const log of logs) {
      const parsed = parseStakeLog(log, contract);
      if (!parsed) continue;
      rows.push({ ...parsed, time: await timeOf(parsed.block), txHash: log.transactionHash.toLowerCase() });
    }
    const toTime = await timeOf(to);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const e of rows) {
        const r = await client.query(
          `INSERT INTO stake_events (tx_hash, log_index, block_number, block_time, wallet, kind, account, amount, balance)
           VALUES ($1, $2, $3, to_timestamp($4::double precision / 1000), $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING`,
          [e.txHash, e.logIndex, e.block, e.time, e.wallet, e.kind, e.account, e.amount.toString(), e.balance === null ? null : e.balance.toString()],
        );
        stored += r.rowCount ?? 0;
      }
      await client.query(
        `INSERT INTO stake_cursor (id, next_block, synced_time) VALUES (1, $1, to_timestamp($2::double precision / 1000))
         ON CONFLICT (id) DO UPDATE SET next_block = EXCLUDED.next_block, synced_time = EXCLUDED.synced_time`,
        [to + 1, toTime],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    next = to + 1;
  }
  return stored;
}

/* ── the price ─────────────────────────────────────────────────────────── */

/** One price sample at most this often. */
const SAMPLE_MS = 5 * 60_000;
/** Fewest samples a snapshot hour is priced from: half of the twelve it should hold. */
const MIN_SNAPSHOT_SAMPLES = 6;
/** Fewest samples a whole day, or three days, is priced from when the snapshot hour is too thin: an hour's worth. */
const MIN_SAMPLES = 12;
const HOUR_MS = 3600_000;

/** Stores a price sample unless one was stored in the last five minutes. Returns whether it stored one. */
export async function recordStakePrice(pool: Pool, usd18: bigint, now = Date.now()): Promise<boolean> {
  if (usd18 <= 0n) return false;
  const res = await pool.query(
    `INSERT INTO stake_prices (at, usd18)
     SELECT to_timestamp($1::double precision / 1000), $2
      WHERE NOT EXISTS (SELECT 1 FROM stake_prices WHERE at > to_timestamp($1::double precision / 1000) - ($3::double precision / 1000) * interval '1 second')
     ON CONFLICT (at) DO NOTHING`,
    [now, usd18.toString(), SAMPLE_MS],
  );
  return Boolean(res.rowCount);
}

/** The median sample in [from, to), the lower of the middle two for an even count; null with fewer than `least`. */
async function medianPrice(pool: Pool, from: number, to: number, least: number): Promise<bigint | null> {
  const rows = await pool.query<{ u: string }>(
    `SELECT usd18::text AS u FROM stake_prices
      WHERE at >= to_timestamp($1::double precision / 1000) AND at < to_timestamp($2::double precision / 1000) ORDER BY usd18`,
    [from, to],
  );
  if (rows.rows.length < least || rows.rows.length === 0) return null;
  return BigInt(rows.rows[Math.floor((rows.rows.length - 1) / 2)]!.u);
}

/**
 * The price a day is paid at: the median of the samples in its snapshot hour (`snapshotHour`, UTC). If the price
 * source was down then, the median of the whole day, then of the three days up to its end. Null when even that is too
 * thin; the day then waits rather than being paid at a guess.
 */
export async function dayPrice(pool: Pool, start: number, end: number, snapshotHour: number): Promise<bigint | null> {
  const from = start + snapshotHour * HOUR_MS;
  return (
    (await medianPrice(pool, from, from + HOUR_MS, MIN_SNAPSHOT_SAMPLES)) ??
    (await medianPrice(pool, start, end, MIN_SAMPLES)) ??
    (await medianPrice(pool, end - 3 * DAY_MS, end, MIN_SAMPLES))
  );
}

/** The median of the last day's samples, for the page's estimate. */
export async function recentPrice(pool: Pool, now = Date.now()): Promise<bigint | null> {
  return medianPrice(pool, now - DAY_MS, now + 1, 1);
}

/* ── paying a day ─────────────────────────────────────────────────────────── */

interface EventRow {
  wallet: string;
  kind: StakeKind;
  account: string | null;
  amount: string;
  balance: string | null;
  ms: string;
  block_number: string;
  log_index: number;
}

/** Every stored event in chain order, or only those before `endMs`. */
export async function readEvents(pool: Pool, endMs: number | null): Promise<StakeEvent[]> {
  const rows = await pool.query<EventRow>(
    `SELECT wallet, kind, account, amount::text, balance::text, (extract(epoch FROM block_time) * 1000)::bigint::text AS ms, block_number::text, log_index
       FROM stake_events WHERE $1::double precision IS NULL OR block_time < to_timestamp($1::double precision / 1000)
      ORDER BY block_number, log_index`,
    [endMs],
  );
  return rows.rows.map((r) => ({
    wallet: r.wallet,
    kind: r.kind,
    account: r.account,
    amount: BigInt(r.amount),
    balance: r.balance === null ? null : BigInt(r.balance),
    time: Number(r.ms),
    block: Number(r.block_number),
    logIndex: r.log_index,
  }));
}

export interface PayOptions {
  rule: RewardRule;
  /** The UTC hour, 0 to 23, whose samples price each day. */
  snapshotHour: number;
  /** The first UTC day that can be paid, YYYY-MM-DD: the day the contract was deployed. */
  firstDay: string;
  /** Most days paid in one call. */
  maxDays?: number;
}

/** Pays every finished day the chain has been read past. Returns the days paid. */
export async function payStakeDays(pool: Pool, opts: PayOptions): Promise<string[]> {
  const cursor = await pool.query<{ ms: string | null }>(`SELECT (extract(epoch FROM synced_time) * 1000)::bigint::text AS ms FROM stake_cursor WHERE id = 1`);
  const synced = cursor.rows[0]?.ms ? Number(cursor.rows[0].ms) : null;
  if (synced === null) return [];
  const last = await pool.query<{ day: string | null }>(`SELECT max(day)::text AS day FROM stake_days`);
  let day = last.rows[0]?.day ? dayOf(dayStart(last.rows[0].day) + DAY_MS) : opts.firstDay;
  const paid: string[] = [];
  for (let i = 0; i < (opts.maxDays ?? 30); i++) {
    const start = dayStart(day);
    const end = start + DAY_MS;
    if (end > synced) break;
    const price = await dayPrice(pool, start, end, opts.snapshotHour);
    if (price === null) break;
    if (await payDay(pool, day, start, end, opts.rule, price)) paid.push(day);
    day = dayOf(end);
  }
  return paid;
}

async function payDay(pool: Pool, day: string, start: number, end: number, rule: RewardRule, price: bigint): Promise<boolean> {
  const shares = eligibleForDay(await readEvents(pool, end), start, end);
  const codes = [...new Set([...shares.values()].map((s) => s.account).filter((a): a is string => Boolean(a)))];
  const owners = new Map<string, string>();
  if (codes.length) {
    const rows = await pool.query<{ code: string; user_id: string }>(
      `SELECT s.code, s.user_id FROM stake_accounts s JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL WHERE s.code = ANY($1::text[])`,
      [codes],
    );
    for (const r of rows.rows) owners.set(r.code, r.user_id);
  }
  /* Only wallets linked to a live account earn. The limits apply to each account's wallets together, and its reward
     is then split back over those wallets by stake for the record. */
  const weights = new Map<string, bigint>();
  const byUser = new Map<string, Map<string, bigint>>();
  for (const [wallet, s] of shares) {
    const userId = s.account ? owners.get(s.account) : undefined;
    if (!userId) continue;
    weights.set(wallet, s.eligible);
    if (!byUser.has(userId)) byUser.set(userId, new Map());
    byUser.get(userId)!.set(wallet, s.eligible);
  }
  const amounts = new Map<string, bigint>();
  for (const wallets of byUser.values()) {
    let held = 0n;
    for (const w of wallets.values()) held += w;
    for (const [wallet, amount] of splitByWeight(dailyRewardMicro(held, price, rule), wallets)) amounts.set(wallet, amount);
  }
  let total = 0n;
  for (const w of weights.values()) total += w;
  let paidMicro = 0n;
  for (const a of amounts.values()) paidMicro += a;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('cubs-stake-days'))");
    const day0 = await client.query(
      `INSERT INTO stake_days (day, pool_micro, total_eligible, paid_micro, price_usd18) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (day) DO NOTHING`,
      [day, paidMicro.toString(), total.toString(), paidMicro.toString(), price.toString()],
    );
    if (!day0.rowCount) {
      await client.query("ROLLBACK");
      return false;
    }
    const perUser = new Map<string, bigint>();
    for (const [wallet, amount] of amounts) {
      const userId = owners.get(shares.get(wallet)!.account!)!;
      await client.query(`INSERT INTO stake_rewards (day, wallet, user_id, eligible, amount_micro) VALUES ($1, $2, $3, $4, $5)`, [day, wallet, userId, weights.get(wallet)!.toString(), amount.toString()]);
      perUser.set(userId, (perUser.get(userId) ?? 0n) + amount);
    }
    for (const [userId, amount] of perUser) {
      if (amount <= 0n) continue;
      await client.query(
        `INSERT INTO ledger (user_id, kind, amount_micro, external_ref, note) VALUES ($1, 'grant', $2, $3, $4)
         ON CONFLICT (user_id, kind, external_ref) DO NOTHING`,
        [userId, amount.toString(), `stake:${day}`, `Staking reward for ${day}`],
      );
    }
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/* ── what the pages show ─────────────────────────────────────────────────────────── */

export interface StakingSummary {
  totalStaked: string;
  stakers: number;
  syncedAt: string | null;
  lastDay: { day: string; paidMicro: number; wallets: number } | null;
  paidMicroAllTime: number;
  /** Median price over the last day, dollars per token times 1e18, as text; null before the first sample. */
  priceUsd18: string | null;
}

export async function stakingSummary(pool: Pool): Promise<StakingSummary> {
  const [now, cursor, last, all] = await Promise.all([
    pool.query<{ total: string | null; stakers: string }>(
      `SELECT sum(balance)::text AS total, count(*) FILTER (WHERE balance > 0)::text AS stakers FROM (
         SELECT DISTINCT ON (wallet) wallet, balance FROM stake_events WHERE balance IS NOT NULL ORDER BY wallet, block_number DESC, log_index DESC) s`,
    ),
    pool.query<{ t: string | null }>(`SELECT synced_time::text AS t FROM stake_cursor WHERE id = 1`),
    pool.query<{ day: string; paid: string; wallets: string }>(
      `SELECT d.day::text AS day, d.paid_micro::text AS paid, (SELECT count(*) FROM stake_rewards r WHERE r.day = d.day)::text AS wallets FROM stake_days d ORDER BY d.day DESC LIMIT 1`,
    ),
    pool.query<{ paid: string | null }>(`SELECT sum(paid_micro)::text AS paid FROM stake_days`),
  ]);
  const price = await recentPrice(pool);
  const l = last.rows[0];
  return {
    totalStaked: now.rows[0]?.total ?? "0",
    stakers: Number(now.rows[0]?.stakers ?? 0),
    syncedAt: cursor.rows[0]?.t ?? null,
    lastDay: l ? { day: l.day, paidMicro: Number(l.paid), wallets: Number(l.wallets) } : null,
    paidMicroAllTime: Number(all.rows[0]?.paid ?? 0),
    priceUsd18: price === null ? null : price.toString(),
  };
}

export interface MyStaking {
  code: string;
  wallets: Array<{ wallet: string; staked: string }>;
  earnedMicro: number;
  lastRewardMicro: number;
}

/** The account's code, the wallets linked to it now and their stake, and the credit it has earned. */
export async function myStaking(pool: Pool, userId: string): Promise<MyStaking> {
  const code = await ensureStakeCode(pool, userId);
  const events = await readEvents(pool, null);
  const link = new Map<string, string | null>();
  const balance = new Map<string, bigint>();
  for (const e of events) {
    link.set(e.wallet, linkAfter(e, link.get(e.wallet) ?? null));
    if (e.balance !== null) balance.set(e.wallet, e.balance);
  }
  const wallets = [...link].filter(([, a]) => a === code).map(([wallet]) => ({ wallet, staked: (balance.get(wallet) ?? 0n).toString() }));
  const earned = await pool.query<{ total: string | null; last: string | null }>(
    `SELECT sum(amount_micro)::text AS total, (SELECT amount_micro FROM ledger WHERE user_id = $1 AND kind = 'grant' AND external_ref LIKE 'stake:%' ORDER BY created_at DESC LIMIT 1)::text AS last
       FROM ledger WHERE user_id = $1 AND kind = 'grant' AND external_ref LIKE 'stake:%'`,
    [userId],
  );
  return { code, wallets, earnedMicro: Number(earned.rows[0]?.total ?? 0), lastRewardMicro: Number(earned.rows[0]?.last ?? 0) };
}
