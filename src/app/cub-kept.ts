/** A cub chosen on /raise/ before signing in, kept in this browser until the person is in front of a computer (wb-raise.ts). */
import { MAX_SEED } from "./cub-figure.ts";
import { isNature, type Nature } from "./cub-words.ts";

export interface Kept { seed: number; name: string; nature: Nature }
const KEY = "cubs.raise", DAY = 86_400_000;

export const keepCub = (cub: Kept): void => { try { localStorage.setItem(KEY, JSON.stringify({ ...cub, at: Date.now() })); } catch { /* they choose again in the app */ } };
export function keptCub(): Kept | null {
  try {
    const { seed, name, nature, at } = JSON.parse(localStorage.getItem(KEY) ?? "null") as Kept & { at: number };
    return Number.isInteger(seed) && seed >= 0 && seed < MAX_SEED && typeof name === "string" && isNature(nature) && Date.now() - at < DAY ? { seed, name: name.slice(0, 20), nature } : null;
  } catch {
    return null;
  }
}
export const dropCub = (): void => { try { localStorage.removeItem(KEY); } catch { /* nothing was kept */ } };
export const anySeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]! % MAX_SEED;
