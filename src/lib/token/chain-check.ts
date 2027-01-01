/**
 * The check on /check/: the figures this site shows for $CUBS, beside the same figures read from the chain by the
 * visitor's own browser.
 *
 * Nothing here goes through our server except the site's side of each row, which is what is being checked. The chain's
 * side is asked of Robinhood Chain's public node with a few plain reads, so anyone can repeat one by hand. The
 * burns page and the holders list are counted by burns.ts and holders.ts on the server; this file does not use their
 * counting, so a mistake there shows up as a difference here.
 *
 * It runs in the browser and in Node (scripts/test-chain-check.mjs), and has no dependency.
 */
export const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
/** BatchPaid(uint256 indexed batch, uint256 paid, uint256 networkFee), from contracts/src/CubsHolderShare.sol, in ETH. */
export const BATCH_PAID = "0x8e2558716a4569cb0d0f5d5be2ee1f8433ae71cd290a38e799c4898eb5f344cd";
/** The first four bytes of each function's Keccak-256 hash, as the contracts expect them. */
export const CALLS = { balanceOf: "0x70a08231", totalSupply: "0x18160ddd", BURN_BPS: "0xa37a9fc0", HOLDER_BPS: "0x918570c8", totalPaid: "0xe7b0f666" } as const;

export interface CheckConfig {
  rpc: string;
  token: string;
  dead: string;
  payContract: string;
  buybackWallet: string;
  shareContract: string;
  /** The contract that sends holders $CUBS, and the block it was deployed in: every payout before it was in ETH. */
  payoutContract: string;
  payoutBlock: number;
  /** The block of the token's first transfer: nothing before it can count. */
  fromBlock: number;
  decimals: number;
  supply: number;
  burnPercent: number;
  sharePercent: number;
}

export type RowId = "supply" | "burned" | "payments" | "buyback" | "payBps" | "holders" | "holdersEth" | "shareBps";
export type State = "match" | "differs" | "unread";

export interface RowResult {
  id: RowId;
  /** What this site says, or null when the site did not answer. */
  site: string | null;
  /** What the chain says, or null when the node did not answer. */
  chain: string | null;
  state: State;
}

export const ROW_IDS: readonly RowId[] = ["supply", "burned", "payments", "buyback", "payBps", "holders", "holdersEth", "shareBps"];

const word = (address: string) => address.slice(2).toLowerCase().padStart(64, "0");
const hex = (block: number) => `0x${block.toString(16)}`;
const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** A raw amount as text, cut (not rounded) to `places`, without trailing zeros: 164135486… with 2 places is 164,135.48. */
export function amountText(raw: bigint, decimals: number, places: number): string {
  const unit = 10n ** BigInt(decimals);
  const part = (raw % unit).toString().padStart(decimals, "0").slice(0, places).replace(/0+$/, "");
  return group((raw / unit).toString()) + (part ? `.${part}` : "");
}

/** The site's figures are plain numbers with at most two decimals. */
const numberText = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const percentText = (bps: bigint) => `${amountText(bps, 2, 2)}%`;

/** Both sides are compared as the text that is shown, so a row can never say "match" beside two different figures. */
export function compare(id: RowId, site: string | null, chain: string | null): RowResult {
  return { id, site, chain, state: site === null || chain === null ? "unread" : site === chain ? "match" : "differs" };
}

type Fetch = typeof fetch;
type Sleep = (ms: number) => Promise<void>;

/** The public node refuses a burst of questions, so they go one at a time, and a refused one is asked again after a pause. */
const PAUSES_MS = [600, 1_500, 3_000];

interface Node {
  ask<T>(method: string, params: unknown[]): Promise<T>;
}

function nodeAt(rpc: string, fetchImpl: Fetch, sleep: Sleep): Node {
  let last: Promise<unknown> = Promise.resolve();
  const patient = async <T>(method: string, params: unknown[]): Promise<T> => {
    for (let tried = 0; ; tried += 1) {
      try {
        return await askOnce<T>(rpc, fetchImpl, method, params);
      } catch (error) {
        const pause = PAUSES_MS[tried];
        if (pause === undefined) throw error;
        await sleep(pause);
      }
    }
  };
  return {
    ask<T>(method: string, params: unknown[]) {
      const mine = last.then(() => patient<T>(method, params));
      last = mine.catch(() => undefined);
      return mine;
    },
  };
}

async function askOnce<T>(rpc: string, fetchImpl: Fetch, method: string, params: unknown[]): Promise<T> {
  const response = await fetchImpl(rpc, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(20_000),
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw new Error(`the node answered ${response.status}`);
  const body = (await response.json()) as { result?: T; error?: { message?: string } };
  if (body.error || body.result === undefined || body.result === null) throw new Error(body.error?.message ?? "the node gave no result");
  return body.result;
}

async function call(node: Node, to: string, data: string, block: string): Promise<bigint> {
  const result = await node.ask<string>("eth_call", [{ to, data }, block]);
  /* An address with no code answers "0x", which is no answer and not zero. */
  if (!/^0x[0-9a-f]{64}$/i.test(result)) throw new Error("the contract gave no number");
  return BigInt(result);
}

interface Log {
  data: string;
}

/** Every matching log from the token's first block to `block`, added up. `data` starts with the amount in both events read here. */
async function sumLogs(node: Node, fromBlock: number, address: string, topics: string[], block: string): Promise<bigint> {
  const logs = await node.ask<Log[]>("eth_getLogs", [{ address, topics, fromBlock: hex(fromBlock), toBlock: block }]);
  return logs.reduce((sum, log) => sum + BigInt(log.data.slice(0, 66)), 0n);
}

/** One of this site's own public answers. Not from the browser's cache, so an old copy is not what gets checked. */
async function siteSays(fetchImpl: Fetch, path: string): Promise<Record<string, any> | null> {
  try {
    const body = await (await fetchImpl(path, { cache: "no-store", signal: AbortSignal.timeout(20_000) })).json();
    return body?.ok ? body : null;
  } catch {
    return null;
  }
}

const orNull = <T>(work: Promise<T>): Promise<T | null> => work.catch(() => null);

/**
 * Check every row, reporting each as it is known. The site names the block it counted up to, and the chain is read up
 * to that same block, so a burn that lands in between is not taken for a mistake.
 */
export async function runCheck(config: CheckConfig, onRow: (row: RowResult) => void, fetchImpl: Fetch = (input, init) => fetch(input, init), sleep: Sleep = (ms) => new Promise((done) => setTimeout(done, ms))): Promise<RowResult[]> {
  const node = nodeAt(config.rpc, fetchImpl, sleep);
  const at = (body: Record<string, any> | null) => (Number.isSafeInteger(body?.block) ? hex(body!.block) : "latest");
  const tokens = (raw: bigint | null, places: number) => (raw === null ? null : amountText(raw, config.decimals, places));
  const eth = (raw: bigint | null) => (raw === null ? null : `${amountText(raw, 18, 6)} ETH`);
  const whole = (said: unknown) => (typeof said === "string" && /^\d+$/.test(said) ? BigInt(said) : null);
  const transfersToDead = (from: string, block: string) => orNull(sumLogs(node, config.fromBlock, config.token, [TRANSFER, `0x${word(from)}`, `0x${word(config.dead)}`], block));

  const rows: Record<RowId, () => Promise<[string | null, string | null]>> = {
    supply: async () => [numberText(config.supply), tokens(await orNull(call(node, config.token, CALLS.totalSupply, "latest")), 2)],
    burned: async () => {
      const site = await siteSays(fetchImpl, "/api/token/holders");
      const raw = await orNull(call(node, config.token, CALLS.balanceOf + word(config.dead), at(site)));
      return [typeof site?.burned?.amount === "number" ? numberText(site.burned.amount) : null, tokens(raw, 0)];
    },
    payments: async () => {
      const site = await siteSays(fetchImpl, "/api/token/burns");
      return [typeof site?.burned === "number" ? numberText(site.burned) : null, tokens(await transfersToDead(config.payContract, at(site)), 2)];
    },
    buyback: async () => {
      const site = await siteSays(fetchImpl, "/api/token/buybacks");
      return [typeof site?.burned === "number" ? numberText(site.burned) : null, tokens(await transfersToDead(config.buybackWallet, at(site)), 2)];
    },
    payBps: async () => {
      const bps = await orNull(call(node, config.payContract, CALLS.BURN_BPS, "latest"));
      return [`${config.burnPercent}%`, bps === null ? null : percentText(bps)];
    },
    holders: async () => {
      const site = await siteSays(fetchImpl, "/api/token/share");
      return [tokens(whole(site?.cubs), 2), tokens(await orNull(call(node, config.payoutContract, CALLS.totalPaid, "latest")), 2)];
    },
    holdersEth: async () => {
      const site = await siteSays(fetchImpl, "/api/token/share");
      return [eth(whole(site?.wei)), eth(await orNull(sumLogs(node, config.fromBlock, config.shareContract, [BATCH_PAID], hex(config.payoutBlock))))];
    },
    shareBps: async () => {
      const bps = await orNull(call(node, config.shareContract, CALLS.HOLDER_BPS, "latest"));
      return [`${config.sharePercent}%`, bps === null ? null : percentText(bps)];
    },
  };

  return Promise.all(
    ROW_IDS.map(async (id) => {
      const [site, chain] = await rows[id]();
      const row = compare(id, site, chain);
      onRow(row);
      return row;
    }),
  );
}

/** The one line above the rows. */
export function summary(rows: readonly RowResult[]): { state: State; text: string } {
  const matched = rows.filter((row) => row.state === "match").length;
  const differs = rows.filter((row) => row.state === "differs").length;
  const unread = rows.length - matched - differs;
  if (differs > 0) return { state: "differs", text: `${differs} of ${rows.length} differ` };
  if (unread > 0) return { state: "unread", text: `${matched} of ${rows.length} match, ${unread} not read` };
  return { state: "match", text: `${matched} of ${rows.length} match` };
}
