/**
 * Holder status: what an account has staked in the CubsStaking contract, counted the way rewards are, so it cannot be
 * borrowed for a moment.
 *
 * An account's held amount is, for each wallet linked to it, the smallest stake that wallet had at any moment in the
 * last `holderDays` days (the same rule a staking day uses, over a longer window), summed. A wallet that staked three
 * days ago counts as zero until the window has passed over its whole stake. Only staked tokens count: a wallet's plain
 * balance cannot be tied to an account without a signature, and staking already proves which account a wallet is for.
 */
import type { Pool } from "pg";
import { brand } from "../../../brand.config.ts";
import { DAY_MS, eligibleForDay, readEvents } from "./staking.ts";

export type HolderTier = "none" | "holder" | "whale";

export interface HolderStatus {
  tier: HolderTier;
  /** Whole tokens counted, rounded down. */
  heldTokens: number;
}

const UNIT = 10n ** BigInt(brand.token.decimals);

export const HOLDER_LABEL: Record<HolderTier, string> = { none: "", holder: "Holder", whale: "Whale" };

export function tierFor(heldWei: bigint): HolderTier {
  if (heldWei >= BigInt(brand.token.whaleTokens) * UNIT) return "whale";
  if (heldWei >= BigInt(brand.token.holderTokens) * UNIT) return "holder";
  return "none";
}

/** Every account with something counted, by user id, in token base units. */
export async function heldByAccount(pool: Pool, now = Date.now()): Promise<Map<string, bigint>> {
  const events = await readEvents(pool, now);
  const shares = eligibleForDay(events, now - brand.token.holderDays * DAY_MS, now);
  if (shares.size === 0) return new Map();
  const codes = await pool.query<{ user_id: string; code: string }>(`SELECT user_id, code FROM stake_accounts`);
  const userByCode = new Map(codes.rows.map((r) => [r.code, r.user_id]));
  const out = new Map<string, bigint>();
  for (const share of shares.values()) {
    const user = share.account ? userByCode.get(share.account) : undefined;
    if (user) out.set(user, (out.get(user) ?? 0n) + share.eligible);
  }
  return out;
}

/* Read at most once a minute per process: the answer changes only when the chain is read, and that is once a minute. */
let cache: { at: number; pool: Pool; held: Map<string, bigint> } | null = null;
const CACHE_MS = 60_000;

/** Forget the cached reading. Tests use it after writing stake events. */
export function clearHolderCache(): void {
  cache = null;
}

/** How many computers an account at this tier may hold at once. */
export function computerLimit(tier: HolderTier): number {
  return brand.token.holderComputers[tier];
}

/** The computer limit for one account, from its holder status. */
export async function computerLimitFor(pool: Pool | null | undefined, userId: string): Promise<number> {
  return computerLimit((await holderStatus(pool, userId)).tier);
}

/** Every account's counted stake now, read at most once a minute. */
export async function heldNow(pool: Pool, now = Date.now()): Promise<Map<string, bigint>> {
  if (!cache || cache.pool !== pool || now - cache.at > CACHE_MS || now < cache.at) {
    cache = { at: now, pool, held: await heldByAccount(pool, now) };
  }
  return cache.held;
}

export async function holderStatus(pool: Pool | null | undefined, userId: string, now = Date.now()): Promise<HolderStatus> {
  if (!pool) return { tier: "none", heldTokens: 0 };
  const held = (await heldNow(pool, now)).get(userId) ?? 0n;
  return { tier: tierFor(held), heldTokens: Number(held / UNIT) };
}
