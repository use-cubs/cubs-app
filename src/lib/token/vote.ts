/**
 * Holder Vote: $CUBS stakers choose what Cubs builds next. Polls are opened by the owner (/owner/vote/), voted on at
 * /vote/, and stored in db/028_polls.sql.
 *
 * The rules, and why:
 *
 *   - **A vote weighs the voter's counted stake**, the same amount Cubs Pass uses: the smallest stake the account held
 *     at any moment in the last 7 days. Buying, staking and voting in one afternoon adds nothing, so a poll cannot be
 *     bought on its last day.
 *   - **While a poll is open the weight is read live**, so unstaking lowers a vote at once and the bars move.
 *   - **The final count is taken at the close time and written once.** It waits until the stake events have been read
 *     past the close, then counts every vote with the stake as it stood at that moment. Nothing changes it after, and
 *     because it comes only from chain events and the stored votes, anyone can recompute it.
 *   - **One vote per account per poll**, and it can be changed while the poll is open. Only an account with a counted
 *     stake can vote; a vote whose weight falls to zero by the close counts for nothing.
 *   - **A poll with votes cannot be deleted**, only ended early. Results stay public.
 */
import type { Pool } from "pg";
import { brand } from "../../../brand.config.ts";
import { heldByAccount, heldNow } from "./holder.ts";

const UNIT = 10n ** BigInt(brand.token.decimals);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;
export const MIN_DAYS = 1;
export const MAX_DAYS = 30;
/** How many polls the page shows, newest close first. */
const SHOWN = 20;

export type Result<T> = { ok: true; value: T } | { ok: false; status: number; code: string; message: string };
const refuse = (status: number, code: string, message: string): Result<never> => ({ ok: false, status, code, message });

/** open: votes are taken. counting: closed, final count not written yet. closed: final. */
export type PollState = "open" | "counting" | "closed";

export interface PollOption {
  position: number;
  label: string;
  /** Whole $CUBS behind this option: live while open or counting, final once closed. */
  tokens: number;
  voters: number;
  /** Share of all counted weight, 0 to 1. */
  share: number;
}

export interface Poll {
  id: string;
  question: string;
  detail: string;
  opensAt: string;
  closesAt: string;
  state: PollState;
  options: PollOption[];
  totalTokens: number;
  totalVoters: number;
  /** The option the caller voted for, or null. */
  myChoice: number | null;
  /** Position of the option with the most weight once closed; null if open, tied or empty. */
  winner: number | null;
}

interface PollRow {
  id: string;
  question: string;
  detail: string;
  opens_at: Date;
  closes_at: Date;
  counted_at: Date | null;
}

const tokens = (wei: bigint) => Number(wei / UNIT);

/** The time the stake events have been read up to, or null if staking has never synced. */
async function syncedUntil(pool: Pool): Promise<number | null> {
  const r = await pool.query<{ synced_time: Date | null }>(`SELECT synced_time FROM stake_cursor WHERE id = 1`);
  return r.rows[0]?.synced_time ? r.rows[0].synced_time.getTime() : null;
}

/** Write the final count of every poll that has closed and whose close the stake events have been read past. */
export async function countClosed(pool: Pool, now = Date.now()): Promise<number> {
  const due = await pool.query<{ id: string; closes_at: Date }>(
    `SELECT id, closes_at FROM polls WHERE counted_at IS NULL AND closes_at <= $1 ORDER BY closes_at`,
    [new Date(now)],
  );
  if (due.rows.length === 0) return 0;
  const synced = await syncedUntil(pool);
  let counted = 0;
  for (const poll of due.rows) {
    if (synced === null || synced < poll.closes_at.getTime()) continue;
    const held = await heldByAccount(pool, poll.closes_at.getTime());
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const locked = await client.query<{ counted_at: Date | null }>(`SELECT counted_at FROM polls WHERE id = $1 FOR UPDATE`, [poll.id]);
      if (locked.rows[0]?.counted_at !== null) {
        await client.query("ROLLBACK");
        continue;
      }
      const votes = await client.query<{ user_id: string; position: number }>(`SELECT user_id, position FROM poll_votes WHERE poll_id = $1`, [poll.id]);
      const weight = new Map<number, bigint>();
      const voters = new Map<number, number>();
      for (const vote of votes.rows) {
        const w = held.get(vote.user_id) ?? 0n;
        if (w === 0n) continue;
        weight.set(vote.position, (weight.get(vote.position) ?? 0n) + w);
        voters.set(vote.position, (voters.get(vote.position) ?? 0) + 1);
      }
      const options = await client.query<{ position: number }>(`SELECT position FROM poll_options WHERE poll_id = $1`, [poll.id]);
      for (const option of options.rows) {
        await client.query(`UPDATE poll_options SET final_weight = $3, final_voters = $4 WHERE poll_id = $1 AND position = $2`, [
          poll.id,
          option.position,
          (weight.get(option.position) ?? 0n).toString(),
          voters.get(option.position) ?? 0,
        ]);
      }
      await client.query(`UPDATE polls SET counted_at = now() WHERE id = $1`, [poll.id]);
      await client.query("COMMIT");
      counted += 1;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
  return counted;
}

function shape(row: PollRow, options: { position: number; label: string; weight: bigint; voters: number }[], myChoice: number | null, now: number): Poll {
  const state: PollState = row.counted_at ? "closed" : row.closes_at.getTime() <= now ? "counting" : "open";
  const total = options.reduce((sum, o) => sum + o.weight, 0n);
  let winner: number | null = null;
  if (state === "closed" && total > 0n) {
    const top = options.reduce((best, o) => (o.weight > best ? o.weight : best), 0n);
    const leaders = options.filter((o) => o.weight === top);
    winner = leaders.length === 1 ? leaders[0].position : null;
  }
  return {
    id: row.id,
    question: row.question,
    detail: row.detail,
    opensAt: row.opens_at.toISOString(),
    closesAt: row.closes_at.toISOString(),
    state,
    options: options.map((o) => ({
      position: o.position,
      label: o.label,
      tokens: tokens(o.weight),
      voters: o.voters,
      share: total > 0n ? Number((o.weight * 10_000n) / total) / 10_000 : 0,
    })),
    totalTokens: tokens(total),
    totalVoters: options.reduce((sum, o) => sum + o.voters, 0),
    myChoice,
    winner,
  };
}

/** The newest polls with their tally, and the caller's vote on each. `userId` may be null for a signed-out visitor. */
export async function listPolls(pool: Pool, userId: string | null, now = Date.now()): Promise<Poll[]> {
  await countClosed(pool, now);
  const polls = await pool.query<PollRow>(
    `SELECT id, question, detail, opens_at, closes_at, counted_at FROM polls WHERE opens_at <= $1 ORDER BY (counted_at IS NULL) DESC, closes_at DESC LIMIT ${SHOWN}`,
    [new Date(now)],
  );
  if (polls.rows.length === 0) return [];
  const ids = polls.rows.map((p) => p.id);
  const [options, votes] = await Promise.all([
    pool.query<{ poll_id: string; position: number; label: string; final_weight: string | null; final_voters: number | null }>(
      `SELECT poll_id, position, label, final_weight, final_voters FROM poll_options WHERE poll_id = ANY($1::uuid[]) ORDER BY poll_id, position`,
      [ids],
    ),
    pool.query<{ poll_id: string; user_id: string; position: number }>(`SELECT poll_id, user_id, position FROM poll_votes WHERE poll_id = ANY($1::uuid[])`, [ids]),
  ]);
  const anyLive = polls.rows.some((p) => !p.counted_at);
  const held = anyLive ? await heldNow(pool, now) : new Map<string, bigint>();
  return polls.rows.map((row) => {
    const live = new Map<number, { weight: bigint; voters: number }>();
    let mine: number | null = null;
    for (const vote of votes.rows) {
      if (vote.poll_id !== row.id) continue;
      if (vote.user_id === userId) mine = vote.position;
      if (row.counted_at) continue;
      const w = held.get(vote.user_id) ?? 0n;
      if (w === 0n) continue;
      const entry = live.get(vote.position) ?? { weight: 0n, voters: 0 };
      live.set(vote.position, { weight: entry.weight + w, voters: entry.voters + 1 });
    }
    const opts = options.rows
      .filter((o) => o.poll_id === row.id)
      .map((o) =>
        row.counted_at
          ? { position: o.position, label: o.label, weight: BigInt(o.final_weight ?? "0"), voters: o.final_voters ?? 0 }
          : { position: o.position, label: o.label, ...(live.get(o.position) ?? { weight: 0n, voters: 0 }) },
      );
    return shape(row, opts, mine, now);
  });
}

/** One poll, as `listPolls` shows it. */
export async function getPoll(pool: Pool, userId: string | null, pollId: string, now = Date.now()): Promise<Poll | null> {
  return (await listPolls(pool, userId, now)).find((p) => p.id === pollId) ?? null;
}

/** The caller's vote weight now, in whole $CUBS. */
export async function myWeight(pool: Pool, userId: string, now = Date.now()): Promise<number> {
  return tokens((await heldNow(pool, now)).get(userId) ?? 0n);
}

/** Cast or change a vote. The poll must be open and the account must have a counted stake. */
export async function castVote(pool: Pool, userId: string, pollId: unknown, position: unknown, now = Date.now()): Promise<Result<Poll>> {
  if (typeof pollId !== "string" || !UUID.test(pollId)) return refuse(404, "not_found", "That vote doesn't exist.");
  if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position >= MAX_OPTIONS) {
    return refuse(400, "invalid_option", "Pick one of the options.");
  }
  if ((await myWeight(pool, userId, now)) <= 0) {
    return refuse(
      403,
      "no_stake",
      `Only ${brand.token.symbol} stakers can vote. A stake counts once it has stayed for ${brand.token.holderDays} days.`,
    );
  }
  const saved = await pool.query(
    `INSERT INTO poll_votes (poll_id, user_id, position, voted_at)
     SELECT p.id, $2, o.position, now()
       FROM polls p JOIN poll_options o ON o.poll_id = p.id AND o.position = $3
      WHERE p.id = $1 AND p.opens_at <= now() AND p.closes_at > now()
     ON CONFLICT (poll_id, user_id) DO UPDATE SET position = EXCLUDED.position, voted_at = EXCLUDED.voted_at`,
    [pollId, userId, position],
  );
  if (saved.rowCount === 0) {
    const poll = await pool.query<{ open: boolean; has_option: boolean }>(
      `SELECT (opens_at <= now() AND closes_at > now()) AS open,
              EXISTS (SELECT 1 FROM poll_options WHERE poll_id = $1 AND position = $2) AS has_option
         FROM polls WHERE id = $1`,
      [pollId, position],
    );
    if (poll.rows.length === 0) return refuse(404, "not_found", "That vote doesn't exist.");
    if (!poll.rows[0].open) return refuse(409, "closed", "This vote has closed.");
    return refuse(400, "invalid_option", "Pick one of the options.");
  }
  const poll = await getPoll(pool, userId, pollId, now);
  return poll ? { ok: true, value: poll } : refuse(404, "not_found", "That vote doesn't exist.");
}

export interface NewPoll {
  question: string;
  detail: string;
  options: string[];
  days: number;
}

const clean = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

/** Check what the owner typed. Options arrive as an array or as one per line. */
export function checkPoll(input: Record<string, unknown>): Result<NewPoll> {
  const question = clean(input.question);
  if (question.length < 5 || question.length > 160) return refuse(400, "invalid_question", "Write a question of 5 to 160 characters.");
  const detail = typeof input.detail === "string" ? input.detail.trim() : "";
  if (detail.length > 800) return refuse(400, "invalid_detail", "Keep the detail under 800 characters.");
  const raw = Array.isArray(input.options) ? input.options : typeof input.options === "string" ? input.options.split("\n") : [];
  const options = raw.map(clean).filter((o) => o.length > 0);
  if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS) return refuse(400, "invalid_options", `Give ${MIN_OPTIONS} to ${MAX_OPTIONS} options.`);
  if (options.some((o) => o.length > 80)) return refuse(400, "invalid_options", "Keep each option under 80 characters.");
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return refuse(400, "invalid_options", "Two options are the same.");
  const days = Number(input.days);
  if (!Number.isInteger(days) || days < MIN_DAYS || days > MAX_DAYS) return refuse(400, "invalid_days", `Run it for ${MIN_DAYS} to ${MAX_DAYS} days.`);
  return { ok: true, value: { question, detail, options, days } };
}

/** Open a poll now, closing `days` from now. */
export async function createPoll(pool: Pool, input: Record<string, unknown>): Promise<Result<{ id: string }>> {
  const checked = checkPoll(input);
  if (!checked.ok) return checked;
  const { question, detail, options, days } = checked.value;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const poll = await client.query<{ id: string }>(
      `INSERT INTO polls (question, detail, closes_at) VALUES ($1, $2, now() + make_interval(days => $3)) RETURNING id`,
      [question, detail, days],
    );
    const id = poll.rows[0].id;
    for (const [position, label] of options.entries()) {
      await client.query(`INSERT INTO poll_options (poll_id, position, label) VALUES ($1, $2, $3)`, [id, position, label]);
    }
    await client.query("COMMIT");
    return { ok: true, value: { id } };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Close an open poll now. Its final count is written once the stake events are read past this moment. */
export async function endPoll(pool: Pool, pollId: unknown): Promise<boolean> {
  if (typeof pollId !== "string" || !UUID.test(pollId)) return false;
  const r = await pool.query(`UPDATE polls SET closes_at = now() WHERE id = $1 AND closes_at > now() AND opens_at < now()`, [pollId]);
  return r.rowCount === 1;
}

/** Delete a poll nobody has voted on, for a mistake caught early. A poll with votes can only be ended. */
export async function deletePoll(pool: Pool, pollId: unknown): Promise<boolean> {
  if (typeof pollId !== "string" || !UUID.test(pollId)) return false;
  const r = await pool.query(`DELETE FROM polls WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM poll_votes WHERE poll_id = $1)`, [pollId]);
  return r.rowCount === 1;
}
