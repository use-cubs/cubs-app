/**
 * The Store: one-click setups that run on a customer's own Cubs computer.
 *
 * Two sources, one list. Setups made by Cubs are in the code (src/data/store.ts). Setups from the community are in
 * Postgres (db/024_store.sql) and nobody but their author sees one until the owner has read it and listed it. Editing a
 * listed setup sends it back to pending, so what people run is always what was read.
 *
 * How a setup runs: the app types one line into a terminal on the customer's computer. It downloads the script from
 * /store/<slug>.sh, checks it against the SHA-256 the page showed, and only then runs it with bash. If the script on the
 * server changed in between, the check fails and nothing runs.
 *
 * Rewards: the first time an account that has paid for credit runs a community setup, its author earns a fixed amount,
 * once per account per setup, never for running one's own, and up to a weekly cap per author. The owner pays what is
 * owed in $CUBS by hand and records the transaction; until then it shows as owed.
 */
import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { brand } from "../../../brand.config.ts";
import { OFFICIAL_SETUPS, type OfficialSetup } from "../../data/store.ts";
import { holderStatus, type HolderTier } from "../token/holder.ts";

export type StoreCategory = "trading" | "agents" | "tools";
export type SetupStatus = "pending" | "listed" | "rejected" | "removed";

export const CATEGORIES: { id: StoreCategory; label: string }[] = [
  { id: "trading", label: "Trading bots" },
  { id: "agents", label: "AI agents" },
  { id: "tools", label: "Tools" },
];

/** What an author earns, in dollars of $CUBS, when a paying account runs their setup for the first time. */
export const REWARD_MICRO = 500_000;
/** The same reward for authors who hold $CUBS (src/lib/token/holder.ts), by their status when the run happens. */
export const REWARD_MICRO_BY_TIER: Record<HolderTier, number> = brand.token.holderStoreRewardMicro;
/** The most one author can earn in seven days. */
export const WEEKLY_CAP_MICRO = 25_000_000;
export const MAX_SCRIPT_BYTES = 64 * 1024;
/** Setups one account may have waiting for review at once, and in all. */
export const MAX_PENDING = 3;
export const MAX_PER_AUTHOR = 20;

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const HANDLE = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;
/** The profile of the setups Cubs makes. Never given to an account. */
export const OFFICIAL_HANDLE = "cubs";
const WALLET = /^0x[0-9a-f]{40}$/;
const TX = /^0x[0-9a-f]{64}$/;
const AUTHOR = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,30}[\p{L}\p{N}]$/u;

export interface Setup {
  slug: string;
  name: string;
  summary: string;
  category: StoreCategory;
  official: boolean;
  authorName: string;
  /** The author's profile at /store/by/<handle>/: "cubs" for Cubs' own. Null only for an author made before profiles. */
  authorHandle: string | null;
  /** A file in public/store/, for setups made by Cubs. Community setups show their first letter. */
  logo: string | null;
  homepage: string | null;
  /** What the setup leaves running or how to use it, shown after it finishes. Cubs' own only. */
  after: string | null;
  script: string;
  sha256: string;
  runs: number;
  status: SetupStatus;
}

export const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

const fromOfficial = (setup: OfficialSetup, runs: number): Setup => ({
  slug: setup.slug,
  name: setup.name,
  summary: setup.summary,
  category: setup.category,
  official: true,
  authorName: "Cubs",
  authorHandle: OFFICIAL_HANDLE,
  logo: setup.logo,
  homepage: setup.homepage,
  after: setup.after,
  script: setup.script,
  sha256: sha256(setup.script),
  runs,
  status: "listed",
});

interface SetupRow {
  slug: string;
  author_id: string;
  author_name: string;
  name: string;
  summary: string;
  category: StoreCategory;
  script: string;
  script_sha256: string;
  payout_wallet: string | null;
  status: SetupStatus;
  review_note: string | null;
  created_at: Date;
  updated_at: Date;
  runs?: string | number | null;
  author_handle?: string | null;
}

const fromRow = (row: SetupRow): Setup => ({
  slug: row.slug,
  name: row.name,
  summary: row.summary,
  category: row.category,
  official: false,
  authorName: row.author_name,
  authorHandle: row.author_handle ?? null,
  logo: null,
  homepage: null,
  after: null,
  script: row.script,
  sha256: row.script_sha256,
  runs: Number(row.runs ?? 0),
  status: row.status,
});

const officialBySlug = (slug: string) => OFFICIAL_SETUPS.find((setup) => setup.slug === slug) ?? null;

async function runCounts(pool: Pool | null | undefined, slugs: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!pool || slugs.length === 0) return counts;
  const found = await pool.query<{ slug: string; n: string }>(`SELECT slug, count(*) AS n FROM store_runs WHERE slug = ANY($1::text[]) GROUP BY slug`, [slugs]);
  for (const row of found.rows) counts.set(row.slug, Number(row.n));
  return counts;
}

const SETUP_COLUMNS = `s.slug, s.author_id, s.author_name, s.name, s.summary, s.category, s.script, s.script_sha256, s.payout_wallet, s.status, s.review_note, s.created_at, s.updated_at,
  (SELECT a.handle FROM store_authors a WHERE a.user_id = s.author_id) AS author_handle`;

/** Everything anyone may run: Cubs' own first, then listed community setups, most run first. */
export async function listSetups(pool: Pool | null | undefined): Promise<Setup[]> {
  const counts = await runCounts(pool, OFFICIAL_SETUPS.map((setup) => setup.slug));
  const official = OFFICIAL_SETUPS.map((setup) => fromOfficial(setup, counts.get(setup.slug) ?? 0));
  if (!pool) return official;
  const community = await pool.query<SetupRow>(
    `SELECT ${SETUP_COLUMNS}, (SELECT count(*) FROM store_runs r WHERE r.slug = s.slug) AS runs
       FROM store_setups s WHERE s.status = 'listed'
      ORDER BY runs DESC, s.updated_at DESC LIMIT 500`,
  );
  return [...official, ...community.rows.map(fromRow)];
}

/** One setup anyone may run, or null. Pending, rejected and removed setups are not found here. */
export async function getListedSetup(pool: Pool | null | undefined, slug: string): Promise<Setup | null> {
  if (!SLUG.test(slug)) return null;
  const official = officialBySlug(slug);
  if (official) return fromOfficial(official, (await runCounts(pool, [slug])).get(slug) ?? 0);
  if (!pool) return null;
  const found = await pool.query<SetupRow>(
    `SELECT ${SETUP_COLUMNS}, (SELECT count(*) FROM store_runs r WHERE r.slug = s.slug) AS runs FROM store_setups s WHERE s.slug = $1 AND s.status = 'listed'`,
    [slug],
  );
  return found.rows[0] ? fromRow(found.rows[0]) : null;
}

/** The one line typed into a terminal to run a setup: download, check the hash, run. */
export function runLine(setup: Pick<Setup, "slug" | "sha256">, origin = `https://${brand.domains.marketing}`): string {
  if (!SLUG.test(setup.slug) || !/^[0-9a-f]{64}$/.test(setup.sha256)) throw new Error("not a setup");
  const file = `/tmp/cubs-${setup.slug}.sh`;
  return `curl -fsSL ${origin}/store/${setup.slug}.sh -o ${file} && echo '${setup.sha256}  ${file}' | sha256sum -c --quiet && bash ${file}`;
}

/* ── runs and rewards ────────────────────────────────────────────────────── */

export type RunResult = { ok: true; setup: Setup; line: string; firstRun: boolean; rewarded: boolean } | { ok: false; status: number; code: string; message: string };

/**
 * Record that an account is running a setup, and answer with the line to run. The first run by an account that has paid
 * for credit earns a community setup's author a reward, inside one transaction so two clicks at once cannot both earn it.
 */
export async function recordRun(pool: Pool | null | undefined, slug: string, userId: string, origin?: string): Promise<RunResult> {
  const setup = await getListedSetup(pool, slug);
  if (!setup) return { ok: false, status: 404, code: "not_found", message: "No setup with that name in the Store." };
  const line = runLine(setup, origin);
  if (!pool) return { ok: true, setup, line, firstRun: false, rewarded: false };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(`INSERT INTO store_runs (slug, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING slug`, [slug, userId]);
    const firstRun = (inserted.rowCount ?? 0) > 0;
    let rewarded = false;
    if (firstRun && !setup.official) {
      /* The author's row is locked first, so two runs of their setups at once are counted against the cap one after the other. */
      const author = await client.query<{ author_id: string }>(`SELECT author_id FROM store_setups WHERE slug = $1`, [slug]);
      const authorId = author.rows[0]?.author_id;
      await client.query(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [authorId]);
      const paying = await client.query(`SELECT 1 FROM ledger WHERE user_id = $1 AND kind = 'topup' LIMIT 1`, [userId]);
      const week = await client.query<{ micro: string | null }>(
        `SELECT COALESCE(sum(usd_micro), 0) AS micro FROM store_rewards WHERE author_id = $1 AND created_at > now() - interval '7 days'`,
        [authorId],
      );
      const reward = authorId ? REWARD_MICRO_BY_TIER[(await holderStatus(pool, authorId)).tier] : REWARD_MICRO;
      if (authorId && authorId !== userId && paying.rows.length > 0 && Number(week.rows[0]?.micro ?? 0) + reward <= WEEKLY_CAP_MICRO) {
        await client.query(`INSERT INTO store_rewards (slug, runner_id, author_id, usd_micro) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, [slug, userId, authorId, reward]);
        rewarded = true;
      }
    }
    await client.query("COMMIT");
    return { ok: true, setup: { ...setup, runs: setup.runs + (firstRun ? 1 : 0) }, line, firstRun, rewarded };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/* ── publishing ──────────────────────────────────────────────────────────── */

/** A request body as sent: every field is checked, so none is trusted to exist or to be a string. */
export type Submission = Partial<Record<"name" | "summary" | "category" | "authorName" | "script" | "payoutWallet", unknown>>;

export function slugFor(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

type Checked = { ok: true; value: { name: string; summary: string; category: StoreCategory; authorName: string; script: string; payoutWallet: string | null } } | { ok: false; message: string };

/** The submission's fields, trimmed and checked, or what is wrong with them. */
export function checkSubmission(input: Submission): Checked {
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const name = text(input.name);
  const summary = text(input.summary).replace(/\s+/g, " ");
  const authorName = text(input.authorName);
  const category = text(input.category);
  const wallet = text(input.payoutWallet).toLowerCase();
  const script = typeof input.script === "string" ? input.script.replace(/\r\n?/g, "\n") : "";
  if (name.length < 2 || name.length > 40 || slugFor(name).length < 2) return { ok: false, message: "Give it a name of 2 to 40 characters, with at least two letters or digits." };
  if (summary.length < 10 || summary.length > 160) return { ok: false, message: "Say what it does in 10 to 160 characters." };
  if (!CATEGORIES.some((entry) => entry.id === category)) return { ok: false, message: "Pick a category." };
  if (!AUTHOR.test(authorName)) return { ok: false, message: "The name shown as its author must be 2 to 32 letters, digits, spaces, dots, dashes or underscores." };
  if (script.trim() === "") return { ok: false, message: "Paste the script." };
  if (Buffer.byteLength(script, "utf8") > MAX_SCRIPT_BYTES) return { ok: false, message: "The script can be up to 64 KB." };
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(script)) return { ok: false, message: "The script has control characters in it. Paste it as plain text." };
  if (wallet !== "" && !WALLET.test(wallet)) return { ok: false, message: "The payout wallet must be a 0x address of 40 hex characters, or empty." };
  return { ok: true, value: { name, summary, category: category as StoreCategory, authorName, script, payoutWallet: wallet === "" ? null : wallet } };
}

export type SubmitResult = { ok: true; slug: string; status: SetupStatus } | { ok: false; status: number; code: string; message: string };

/**
 * A new setup, or a new version of one of the account's own (`editing` is its slug). Either way it waits for review.
 * The slug comes from the name and stays the same when a setup is edited.
 */
export async function submitSetup(pool: Pool, userId: string, input: Submission, editing?: string): Promise<SubmitResult> {
  const checked = checkSubmission(input);
  if (!checked.ok) return { ok: false, status: 400, code: "invalid", message: checked.message };
  const value = checked.value;
  const hash = sha256(value.script);
  if (editing !== undefined) {
    const updated = await pool.query(
      `UPDATE store_setups SET name = $3, summary = $4, category = $5, author_name = $6, script = $7, script_sha256 = $8, payout_wallet = $9,
              status = 'pending', review_note = NULL, reviewed_at = NULL, updated_at = now()
        WHERE slug = $1 AND author_id = $2 AND status <> 'removed'`,
      [editing, userId, value.name, value.summary, value.category, value.authorName, value.script, hash, value.payoutWallet],
    );
    if ((updated.rowCount ?? 0) === 0) return { ok: false, status: 404, code: "not_found", message: "No setup of yours with that name." };
    await ensureAuthorHandle(pool, userId, value.authorName);
    return { ok: true, slug: editing, status: "pending" };
  }
  const slug = slugFor(value.name);
  if (!SLUG.test(slug) || officialBySlug(slug)) return { ok: false, status: 409, code: "name_taken", message: "That name is taken. Pick another." };
  const mine = await pool.query<{ total: string; pending: string }>(
    `SELECT count(*) AS total, count(*) FILTER (WHERE status = 'pending') AS pending FROM store_setups WHERE author_id = $1 AND status <> 'removed'`,
    [userId],
  );
  if (Number(mine.rows[0]?.pending ?? 0) >= MAX_PENDING) return { ok: false, status: 429, code: "too_many_pending", message: `You have ${MAX_PENDING} setups waiting for review. Wait for one to be read first.` };
  if (Number(mine.rows[0]?.total ?? 0) >= MAX_PER_AUTHOR) return { ok: false, status: 429, code: "too_many", message: `An account can publish up to ${MAX_PER_AUTHOR} setups.` };
  const inserted = await pool.query(
    `INSERT INTO store_setups (slug, author_id, author_name, name, summary, category, script, script_sha256, payout_wallet)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (slug) DO NOTHING RETURNING slug`,
    [slug, userId, value.authorName, value.name, value.summary, value.category, value.script, hash, value.payoutWallet],
  );
  if ((inserted.rowCount ?? 0) === 0) return { ok: false, status: 409, code: "name_taken", message: "That name is taken. Pick another." };
  await ensureAuthorHandle(pool, userId, value.authorName);
  return { ok: true, slug, status: "pending" };
}

/* ── author profiles ─────────────────────────────────────────────────────── */

/**
 * The account's profile handle, made from the author name the first time it publishes and kept after that, so a link
 * to a profile never breaks. A taken handle gets four random characters on the end.
 */
export async function ensureAuthorHandle(pool: Pool, userId: string, authorName: string): Promise<string> {
  const existing = await pool.query<{ handle: string }>(`SELECT handle FROM store_authors WHERE user_id = $1`, [userId]);
  if (existing.rows[0]) return existing.rows[0].handle;
  let base = slugFor(authorName).slice(0, 24).replace(/-+$/g, "");
  if (base.length < 2 || base === OFFICIAL_HANDLE) base = base.length < 2 ? "author" : `${base}-author`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const handle = attempt === 0 ? base : `${base}-${randomBytes(2).toString("hex")}`;
    if (!HANDLE.test(handle)) continue;
    await pool.query(`INSERT INTO store_authors (user_id, handle) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [userId, handle]);
    const mine = await pool.query<{ handle: string }>(`SELECT handle FROM store_authors WHERE user_id = $1`, [userId]);
    if (mine.rows[0]) return mine.rows[0].handle;
  }
  throw new Error("could not make an author handle");
}

export interface AuthorProfile {
  handle: string;
  name: string;
  official: boolean;
  /** Only what anyone may run: listed setups. */
  setups: Setup[];
  runs: number;
  /** Rewards earned and paid out, in dollars of $CUBS. Zero for Cubs' own. */
  earnedMicro: number;
  paidMicro: number;
  payouts: number;
  tier: HolderTier;
  /** When the author first published, as YYYY-MM-DD; empty for Cubs. */
  since: string;
}

/** A public profile, or null when the handle is unknown or has nothing listed. */
export async function authorProfile(pool: Pool | null | undefined, handle: string): Promise<AuthorProfile | null> {
  if (!HANDLE.test(handle)) return null;
  if (handle === OFFICIAL_HANDLE) {
    const setups = (await listSetups(pool)).filter((setup) => setup.official);
    return { handle, name: brand.name, official: true, setups, runs: setups.reduce((sum, setup) => sum + setup.runs, 0), earnedMicro: 0, paidMicro: 0, payouts: 0, tier: "none", since: "" };
  }
  if (!pool) return null;
  const author = await pool.query<{ user_id: string; created_at: Date }>(
    `SELECT a.user_id, COALESCE((SELECT min(s.created_at) FROM store_setups s WHERE s.author_id = a.user_id), a.created_at) AS created_at
       FROM store_authors a WHERE a.handle = $1`,
    [handle],
  );
  const row = author.rows[0];
  if (!row) return null;
  const listed = await pool.query<SetupRow>(
    `SELECT ${SETUP_COLUMNS}, (SELECT count(*) FROM store_runs r WHERE r.slug = s.slug) AS runs
       FROM store_setups s WHERE s.author_id = $1 AND s.status = 'listed' ORDER BY runs DESC, s.updated_at DESC`,
    [row.user_id],
  );
  if (listed.rows.length === 0) return null;
  const setups = listed.rows.map(fromRow);
  const money = await pool.query<{ earned: string; paid: string; payouts: string }>(
    `SELECT COALESCE(sum(usd_micro), 0) AS earned, COALESCE(sum(usd_micro) FILTER (WHERE status = 'paid'), 0) AS paid,
            count(DISTINCT paid_tx) AS payouts
       FROM store_rewards WHERE author_id = $1`,
    [row.user_id],
  );
  return {
    handle,
    name: setups[0].authorName,
    official: false,
    setups,
    runs: setups.reduce((sum, setup) => sum + setup.runs, 0),
    earnedMicro: Number(money.rows[0]?.earned ?? 0),
    paidMicro: Number(money.rows[0]?.paid ?? 0),
    payouts: Number(money.rows[0]?.payouts ?? 0),
    tier: (await holderStatus(pool, row.user_id)).tier,
    since: new Date(row.created_at).toISOString().slice(0, 10),
  };
}

/** The author takes a setup down. It stops being listed and cannot be run; rewards already earned stay. */
export async function removeOwnSetup(pool: Pool, userId: string, slug: string): Promise<boolean> {
  const done = await pool.query(`UPDATE store_setups SET status = 'removed', updated_at = now() WHERE slug = $1 AND author_id = $2 AND status <> 'removed'`, [slug, userId]);
  return (done.rowCount ?? 0) > 0;
}

export interface MySetup extends Setup {
  reviewNote: string | null;
  payoutWallet: string | null;
  earnedMicro: number;
  paidMicro: number;
}

/** The account's own setups, any status but removed, with what each has earned. */
export async function mySetups(pool: Pool, userId: string): Promise<MySetup[]> {
  const found = await pool.query<SetupRow & { earned: string; paid: string }>(
    `SELECT ${SETUP_COLUMNS},
            (SELECT count(*) FROM store_runs r WHERE r.slug = s.slug) AS runs,
            (SELECT COALESCE(sum(usd_micro), 0) FROM store_rewards w WHERE w.slug = s.slug) AS earned,
            (SELECT COALESCE(sum(usd_micro), 0) FROM store_rewards w WHERE w.slug = s.slug AND w.status = 'paid') AS paid
       FROM store_setups s WHERE s.author_id = $1 AND s.status <> 'removed' ORDER BY s.created_at DESC`,
    [userId],
  );
  return found.rows.map((row) => ({ ...fromRow(row), reviewNote: row.review_note, payoutWallet: row.payout_wallet, earnedMicro: Number(row.earned), paidMicro: Number(row.paid) }));
}

/** Rewards paid to this author, newest first, with the transaction for each payout. */
export async function myPayouts(pool: Pool, userId: string): Promise<{ tx: string; usdMicro: number; paidAt: string }[]> {
  const found = await pool.query<{ paid_tx: string; micro: string; at: Date }>(
    `SELECT paid_tx, sum(usd_micro) AS micro, max(paid_at) AS at FROM store_rewards WHERE author_id = $1 AND status = 'paid' GROUP BY paid_tx ORDER BY at DESC LIMIT 50`,
    [userId],
  );
  return found.rows.map((row) => ({ tx: row.paid_tx, usdMicro: Number(row.micro), paidAt: new Date(row.at).toISOString() }));
}

/* ── review (owner) ──────────────────────────────────────────────────────── */

export interface Warning {
  label: string;
  line: number;
  text: string;
}

const CHECKS: { label: string; pattern: RegExp }[] = [
  { label: "Reads keys, sign-ins or wallet secrets", pattern: /\.cubs\/env|\.ssh\/|id_(rsa|ed25519|ecdsa)|\.claude\/\.credentials|\.codex\/auth|\.config\/gh|\.aws\/|keystore|mnemonic|seed ?phrase|private[_ -]?key/i },
  { label: "Sends data to another server", pattern: /\b(curl|wget)\b[^\n]*(\s-d\b|\s--data|\s-F\b|--form|--upload-file|\s-T\b|--post-(data|file))|\/dev\/(tcp|udp)\/|\bnc\s+-|\bncat\b|\bsocat\b/i },
  { label: "Hides what it runs", pattern: /base64\s+(-d|--decode)|\beval\b|\bxxd\s+-r|openssl\s+enc|\\x[0-9a-f]{2}[^\n]*\\x[0-9a-f]{2}|python[0-9.]*\s+-c\s+["'][^\n]*exec\(/i },
  { label: "Runs a script downloaded from the internet", pattern: /\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(ba|z|da)?sh\b/i },
  { label: "Uses sudo", pattern: /\bsudo\b/ },
  { label: "Starts itself again later", pattern: /\bcrontab\b|systemctl\s+(enable|--user)|\.bashrc|\.profile|\/etc\/cron|@reboot/i },
  { label: "Deletes widely", pattern: /\brm\s+-[a-z]*r[a-z]*f?[a-z]*\s+(~|\$HOME|\/)(\s|\/?\*|$)/i },
  { label: "Looks like a crypto miner", pattern: /xmrig|minerd|stratum\+tcp|cryptonight|nicehash/i },
];

/**
 * Lines a reviewer must read closely. A flag is not a verdict: Freqtrade's own setup pipes an installer into sh. It is
 * where to look, and the owner page puts these above the script.
 */
export function scanScript(script: string): Warning[] {
  const warnings: Warning[] = [];
  script.split("\n").forEach((text, index) => {
    for (const check of CHECKS) if (check.pattern.test(text)) warnings.push({ label: check.label, line: index + 1, text: text.trim().slice(0, 200) });
  });
  return warnings;
}

export interface ReviewItem extends Setup {
  authorEmail: string | null;
  payoutWallet: string | null;
  submittedAt: string;
  warnings: Warning[];
}

export async function reviewQueue(pool: Pool): Promise<ReviewItem[]> {
  const found = await pool.query<SetupRow & { email: string | null }>(
    `SELECT ${SETUP_COLUMNS}, u.email FROM store_setups s JOIN users u ON u.id = s.author_id WHERE s.status = 'pending' ORDER BY s.updated_at LIMIT 100`,
  );
  return found.rows.map((row) => ({ ...fromRow(row), authorEmail: row.email, payoutWallet: row.payout_wallet, submittedAt: new Date(row.updated_at).toISOString(), warnings: scanScript(row.script) }));
}

/**
 * List or reject a pending setup. `sha` must be the hash of the version the owner read: if the author changed the script
 * after the page was loaded, nothing happens and the owner reads it again.
 */
export async function reviewSetup(pool: Pool, slug: string, sha: string, decision: "list" | "reject", note: string): Promise<boolean> {
  const done = await pool.query(
    `UPDATE store_setups SET status = $3, review_note = NULLIF($4, ''), reviewed_at = now(), updated_at = now()
      WHERE slug = $1 AND script_sha256 = $2 AND status = 'pending'`,
    [slug, sha, decision === "list" ? "listed" : "rejected", note.trim().slice(0, 400)],
  );
  return (done.rowCount ?? 0) > 0;
}

/** Take a listed setup out of the Store (a problem found after listing). */
export async function unlistSetup(pool: Pool, slug: string, note: string): Promise<boolean> {
  const done = await pool.query(`UPDATE store_setups SET status = 'rejected', review_note = NULLIF($2, ''), updated_at = now() WHERE slug = $1 AND status = 'listed'`, [slug, note.trim().slice(0, 400)]);
  return (done.rowCount ?? 0) > 0;
}

export interface Owed {
  authorId: string;
  authorName: string;
  email: string | null;
  wallet: string | null;
  usdMicro: number;
  rewards: number;
}

/** What each author is owed, largest first. The wallet is the one on their most recently edited setup that has one. */
export async function owedRewards(pool: Pool): Promise<Owed[]> {
  const found = await pool.query<{ author_id: string; micro: string; n: string; email: string | null; name: string | null; wallet: string | null }>(
    `SELECT w.author_id, sum(w.usd_micro) AS micro, count(*) AS n, u.email,
            (SELECT author_name FROM store_setups s WHERE s.author_id = w.author_id ORDER BY updated_at DESC LIMIT 1) AS name,
            (SELECT payout_wallet FROM store_setups s WHERE s.author_id = w.author_id AND payout_wallet IS NOT NULL ORDER BY updated_at DESC LIMIT 1) AS wallet
       FROM store_rewards w JOIN users u ON u.id = w.author_id
      WHERE w.status = 'owed' GROUP BY w.author_id, u.email ORDER BY micro DESC`,
  );
  return found.rows.map((row) => ({ authorId: row.author_id, authorName: row.name ?? "", email: row.email, wallet: row.wallet, usdMicro: Number(row.micro), rewards: Number(row.n) }));
}

/** Everything owed to one author is marked paid by one $CUBS transaction. Answers what was marked. */
export async function markPaid(pool: Pool, authorId: string, tx: string): Promise<{ rewards: number; usdMicro: number }> {
  const hash = tx.trim().toLowerCase();
  if (!TX.test(hash)) throw new Error("not a transaction hash");
  const done = await pool.query<{ usd_micro: string }>(
    `UPDATE store_rewards SET status = 'paid', paid_tx = $2, paid_at = now() WHERE author_id = $1 AND status = 'owed' RETURNING usd_micro`,
    [authorId, hash],
  );
  return { rewards: done.rowCount ?? 0, usdMicro: done.rows.reduce((sum, row) => sum + Number(row.usd_micro), 0) };
}
