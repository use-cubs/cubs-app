/**
 * Reading event logs from the chain in block ranges, shared by the indexes (holders, burns, bounties, leaderboard).
 *
 * A node can fail in two ways that need opposite answers. When it says the range is too wide, the range is halved and
 * stays that size. When it is busy or unreachable, the same range is asked again after a pause: halving
 * there would turn one slow minute into thousands of tiny requests.
 */

/** The next block an index has to read, and how many it asks for at once. */
export interface Cursor {
  next: number;
  chunk: number;
}

export const cursorFrom = (block: number, chunk: number): Cursor => ({ next: block, chunk });

const MIN_CHUNK = 50;
const MAX_NARROWINGS = 12;
const PAUSES_MS = [250, 500, 1_000, 2_000];

const BUSY = /rate|too many requests|capacity|busy|overload|timeout|timed out|not found|cannot be found|unknown block/i;
const WIDE = /\b(blocks?|range|spans?|results|response size|logs)\b|too (large|wide|big)|answered 413/i;

/** Whether the node refused the range itself, rather than being busy. */
export function isTooWide(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return !BUSY.test(message) && WIDE.test(message);
}

/**
 * Read every block from the cursor to `head`, once and in order. `ask` fetches one range and `take` applies it; the
 * cursor moves only after `take`, so a scan that throws continues where it stopped the next time.
 */
export async function scanBlocks<T>(
  cursor: Cursor,
  head: number,
  ask: (from: number, to: number) => Promise<T>,
  take: (found: T) => void,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<void> {
  let narrowings = 0;
  let failures = 0;
  while (cursor.next <= head) {
    const to = Math.min(cursor.next + cursor.chunk - 1, head);
    let found: T;
    try {
      found = await ask(cursor.next, to);
    } catch (error) {
      if (isTooWide(error)) {
        if (++narrowings > MAX_NARROWINGS || cursor.chunk <= MIN_CHUNK) throw error;
        cursor.chunk = Math.floor(cursor.chunk / 2);
      } else {
        const pause = PAUSES_MS[failures++];
        if (pause === undefined) throw error;
        await sleep(pause);
      }
      continue;
    }
    failures = 0;
    take(found);
    cursor.next = to + 1;
  }
}
