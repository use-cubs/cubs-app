/**
 * The public figures on /stats/: what the product has done, read from the database as it is.
 *
 * Hours are worked out from machine_events, because that is where every start, resume and pause is recorded: each
 * `started` or `resumed` runs until the computer's next event, and the last one runs until now only if the computer is
 * running now. Nothing is estimated or rounded up; a figure the database cannot give is left out, not guessed.
 *
 * The totals count our own account too, and the page says so. The two figures about use now leave it out, because they
 * answer "is anyone using it?".
 */
import type { Pool } from "pg";
import { ownerEmails } from "./billing/owner.ts";

export type ProductStats = {
  /** Accounts with a computer that ran at any time in the last seven days. Ours are not counted. */
  activeAccounts: number;
  /** Computers running when the figures were read. Ours are not counted. */
  computersOn: number;
  /** Accounts that exist now (deleted accounts are not counted). */
  accounts: number;
  /** Every computer ever created, deleted ones included. */
  computersMade: number;
  /** Whole hours computers have spent running, all of them together. */
  computerHours: number;
  /** Top-ups that were paid (any coin, $CUBS included). */
  paidTopups: number;
  /** When the figures were read, ISO 8601. */
  at: string;
};

/** $1: the addresses of our own accounts, lower case (`CUBS_OWNER_EMAILS`). */
export const STATS_SQL = `
WITH ev AS (
  SELECT m.kind, m.at, c.status, c.user_id,
         lead(m.at) OVER (PARTITION BY m.computer_id ORDER BY m.at, m.id) AS next_at
  FROM machine_events m
  JOIN computers c ON c.id = m.computer_id
),
runs AS (
  SELECT user_id, at, coalesce(next_at, CASE WHEN status = 'running' THEN now() END) AS ended_at
  FROM ev WHERE kind IN ('started', 'resumed')
),
customers AS (
  SELECT id FROM users WHERE deleted_at IS NULL AND lower(email) <> ALL ($1::text[])
)
SELECT
  (SELECT count(DISTINCT r.user_id) FROM runs r JOIN customers u ON u.id = r.user_id
    WHERE r.ended_at > now() - interval '7 days') AS active_accounts,
  (SELECT count(*) FROM computers c JOIN customers u ON u.id = c.user_id WHERE c.status = 'running') AS computers_on,
  (SELECT count(*) FROM users WHERE deleted_at IS NULL) AS accounts,
  (SELECT count(*) FROM computers) AS computers_made,
  (SELECT coalesce(sum(extract(epoch FROM ended_at - at)), 0) FROM runs) AS running_seconds,
  (SELECT count(*) FROM payments WHERE status = 'paid') AS paid_topups,
  now() AS read_at`;

type Row = { active_accounts: unknown; computers_on: unknown; accounts: unknown; computers_made: unknown; running_seconds: unknown; paid_topups: unknown; read_at: unknown };

const count = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

export function rowToStats(row: Row): ProductStats {
  const at = row.read_at instanceof Date ? row.read_at : new Date(String(row.read_at));
  return {
    activeAccounts: count(row.active_accounts),
    computersOn: count(row.computers_on),
    accounts: count(row.accounts),
    computersMade: count(row.computers_made),
    computerHours: Math.floor(count(row.running_seconds) / 3600),
    paidTopups: count(row.paid_topups),
    at: Number.isNaN(at.getTime()) ? new Date(0).toISOString() : at.toISOString(),
  };
}

export async function readProductStats(pool: Pool): Promise<ProductStats> {
  const { rows } = await pool.query<Row>(STATS_SQL, [[...ownerEmails()]]);
  return rowToStats(rows[0]);
}

/**
 * One read per `ttlMs` however many visitors there are; callers waiting on the same read share it. A failed read keeps
 * serving the last good figures (marked stale by the caller) rather than nothing.
 */
export class StatsCache {
  private value: ProductStats | null = null;
  private readAt = 0;
  private inflight: Promise<ProductStats> | null = null;

  private readonly load: () => Promise<ProductStats>;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(load: () => Promise<ProductStats>, ttlMs = 5 * 60_000, now: () => number = Date.now) {
    this.load = load;
    this.ttlMs = ttlMs;
    this.now = now;
  }

  async get(): Promise<ProductStats> {
    if (this.value && this.now() - this.readAt < this.ttlMs) return this.value;
    this.inflight ??= this.load()
      .then((v) => {
        this.value = v;
        this.readAt = this.now();
        return v;
      })
      .finally(() => {
        this.inflight = null;
      });
    return this.inflight;
  }

  latest(): ProductStats | null {
    return this.value;
  }
}

let shared: StatsCache | null = null;

/** The figures the page and /api/stats both show: one cache for the process, so the two never disagree. */
export function siteStats(pool: Pool): StatsCache {
  shared ??= new StatsCache(() => readProductStats(pool));
  return shared;
}
