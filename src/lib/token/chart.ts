/**
 * Price history for the $CUBS chart on the token page, in US dollars.
 *
 * The candles come from GeckoTerminal's free OHLCV API for the main $CUBS pool, the same pool DexScreener shows. The
 * page draws them itself, so the chart looks like the rest of Cubs. The server asks GeckoTerminal at most once a
 * minute per timeframe (its free limit is about 30 calls a minute) and every visitor gets that copy.
 *
 * GeckoTerminal only returns a candle for a period with a trade in it. A chart with holes in its time axis reads
 * wrong, so an empty period is filled with a flat candle at the last close and no volume, which is what every
 * exchange chart does.
 */

export type Timeframe = "15m" | "1h" | "4h" | "1d";

interface TimeframeSpec {
  /** Path and query after `/ohlcv/` in GeckoTerminal's API. */
  query: string;
  /** Length of one candle, in seconds. */
  step: number;
  /** Candles to show. */
  count: number;
}

export const TIMEFRAMES: Record<Timeframe, TimeframeSpec> = {
  "15m": { query: "minute?aggregate=15", step: 900, count: 192 },
  "1h": { query: "hour?aggregate=1", step: 3_600, count: 168 },
  "4h": { query: "hour?aggregate=4", step: 14_400, count: 180 },
  "1d": { query: "day?aggregate=1", step: 86_400, count: 180 },
};

export const isTimeframe = (value: string | null): value is Timeframe => value !== null && Object.hasOwn(TIMEFRAMES, value);

/** One candle: start time in Unix seconds, then open, high, low and close in USD, and volume in USD. */
export interface Candle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface ChartSnapshot {
  timeframe: Timeframe;
  candles: Candle[];
  updatedAt: string;
}

const positive = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** Reads GeckoTerminal's response into candles, oldest first. Rows that are not a sane candle are dropped. */
export function parseOhlcv(body: unknown): Candle[] {
  const list = (body as { data?: { attributes?: { ohlcv_list?: unknown } } } | null)?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) throw new Error("GeckoTerminal sent no ohlcv_list");
  const byTime = new Map<number, Candle>();
  for (const row of list) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const [t, o, h, l, c, v] = row;
    if (!Number.isSafeInteger(t) || t <= 0) continue;
    if (![o, h, l, c].every(positive)) continue;
    if (h < Math.max(o, c, l) || l > Math.min(o, c)) continue;
    const volume = typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0;
    byTime.set(t, { t, o, h, l, c, v: volume });
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}

/**
 * Fills every empty period between the first candle and the period holding `now` with a flat candle at the last
 * close, then keeps the newest `count`. Candles are expected oldest first and on the timeframe's grid.
 */
export function fillGaps(candles: Candle[], step: number, now: number, count: number): Candle[] {
  if (candles.length === 0) return [];
  const last = Math.floor(now / step) * step;
  const start = Math.max(candles[0].t, last - (count - 1) * step);
  const byTime = new Map(candles.map((candle) => [candle.t, candle]));
  /* The close carried into the window comes from the newest candle before it. */
  let close = candles[0].c;
  for (const candle of candles) {
    if (candle.t >= start) break;
    close = candle.c;
  }
  const out: Candle[] = [];
  for (let t = start; t <= Math.max(last, start); t += step) {
    const candle = byTime.get(t);
    if (candle) {
      out.push(candle);
      close = candle.c;
    } else {
      out.push({ t, o: close, h: close, l: close, c: close, v: 0 });
    }
  }
  return out;
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface ChartFeedOptions {
  /** GeckoTerminal's network id, `robinhood` for Robinhood Chain. */
  network: string;
  pool: string;
  /** How long one answer is reused, in milliseconds. */
  ttlMs?: number;
  fetch?: Fetch;
  now?: () => number;
}

interface Entry {
  at: number;
  snapshot: ChartSnapshot;
}

export class ChartFeed {
  private readonly cache = new Map<Timeframe, Entry>();
  private readonly pending = new Map<Timeframe, Promise<ChartSnapshot>>();
  private readonly ttlMs: number;
  private readonly fetch: Fetch;
  private readonly now: () => number;
  private readonly options: ChartFeedOptions;

  constructor(options: ChartFeedOptions) {
    if (!/^[a-z0-9_-]+$/.test(options.network)) throw new Error("bad network id");
    if (!/^0x[0-9a-fA-F]{40}([0-9a-fA-F]{24})?$/.test(options.pool)) throw new Error("bad pool address");
    this.options = options;
    this.ttlMs = options.ttlMs ?? 60_000;
    this.fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.now = options.now ?? Date.now;
  }

  /** The newest candles for a timeframe, from the cache when it is fresh. */
  async get(timeframe: Timeframe): Promise<ChartSnapshot> {
    const hit = this.cache.get(timeframe);
    if (hit && this.now() - hit.at < this.ttlMs) return hit.snapshot;
    let request = this.pending.get(timeframe);
    if (!request) {
      request = this.load(timeframe).finally(() => this.pending.delete(timeframe));
      this.pending.set(timeframe, request);
    }
    return request;
  }

  /** The last good answer for a timeframe, however old, for when GeckoTerminal does not answer. */
  latest(timeframe: Timeframe): ChartSnapshot | null {
    return this.cache.get(timeframe)?.snapshot ?? null;
  }

  private async load(timeframe: Timeframe): Promise<ChartSnapshot> {
    const spec = TIMEFRAMES[timeframe];
    const { network, pool } = this.options;
    const url = `https://api.geckoterminal.com/api/v2/networks/${network}/pools/${pool}/ohlcv/${spec.query}&limit=1000&currency=usd`;
    const response = await this.fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`GeckoTerminal answered ${response.status}`);
    const now = this.now();
    const candles = fillGaps(parseOhlcv(await response.json()), spec.step, Math.floor(now / 1000), spec.count);
    if (candles.length === 0) throw new Error("GeckoTerminal sent no candles");
    const snapshot: ChartSnapshot = { timeframe, candles, updatedAt: new Date(now).toISOString() };
    this.cache.set(timeframe, { at: now, snapshot });
    return snapshot;
  }
}
