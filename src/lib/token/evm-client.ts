/**
 * Browser-side helpers for talking to a wallet the page injects (EIP-1193) on Robinhood Chain, with no library: calls
 * are encoded by hand, and every amount is a BigInt in the token's smallest unit. Used by /bounties/ and
 * /owner/bounties/; /stake/ keeps its own copy of the same few lines.
 */

export type Provider = { request(args: { method: string; params?: unknown[] }): Promise<unknown> };

export const CHAIN_ID = "0x1237"; // 4663, Robinhood Chain

export const word = (n: bigint) => n.toString(16).padStart(64, "0");
export const addr = (a: string) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0");

/** The ABI encoding of a string's length and padded UTF-8 bytes. */
export function encodeString(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let hex = "";
  for (const b of bytes) hex += b.toString(16).padStart(2, "0");
  const padded = hex.padEnd(Math.ceil(hex.length / 64) * 64, "0");
  return word(BigInt(bytes.length)) + padded;
}

/**
 * Calldata for a function whose arguments are uint256/address words followed by strings. `words` are the static head
 * words in order; `strings` go to the tail, each with an offset word placed after the static words.
 */
export function encodeCall(selector: string, words: string[], strings: string[] = []): string {
  const headWords = words.length + strings.length;
  let offset = headWords * 32;
  const offsets: string[] = [];
  const tails: string[] = [];
  for (const s of strings) {
    const enc = encodeString(s);
    offsets.push(word(BigInt(offset)));
    tails.push(enc);
    offset += enc.length / 2;
  }
  return `0x${selector}${words.join("")}${offsets.join("")}${tails.join("")}`;
}

export const byteLength = (text: string) => new TextEncoder().encode(text).length;

export function fmtTokens(amount: bigint, decimals: number): string {
  const unit = 10n ** BigInt(decimals);
  const whole = amount / unit;
  const cents = ((amount % unit) * 100n) / unit;
  return `${whole.toLocaleString("en-US")}${cents > 0n ? `.${cents.toString().padStart(2, "0")}` : ""}`;
}

/**
 * "12.5" to 12500000000000000000n. Digits and one dot only: a comma is refused rather than guessed, because "0,5" means
 * half a token in many countries and 5 tokens in others. Returns null for anything else, zero included.
 */
export function parseAmount(text: string, decimals: number): bigint | null {
  const v = text.trim().replace(/\s+/g, "");
  if (!/^(\d+\.?\d*|\.\d+)$/.test(v)) return null;
  const [whole = "", frac = ""] = v.split(".");
  if (frac.length > decimals) return null;
  const amount = BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
  return amount > 0n ? amount : null;
}

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** A wallet connection with the few things the pages need. Throws Error with a message a person can read. */
export class Wallet {
  account = "";
  private readonly eth: Provider;
  private readonly rpc: string;
  private readonly explorer: string;

  constructor(eth: Provider, rpc: string, explorer: string) {
    this.eth = eth;
    this.rpc = rpc;
    this.explorer = explorer;
  }

  async connect(): Promise<string> {
    const accounts = (await this.eth.request({ method: "eth_requestAccounts" })) as string[];
    this.account = (accounts[0] ?? "").toLowerCase();
    if (!this.account) throw new Error("The wallet did not share an address.");
    await this.ensureChain();
    return this.account;
  }

  async ensureChain(): Promise<void> {
    const current = (await this.eth.request({ method: "eth_chainId" })) as string;
    if (current.toLowerCase() === CHAIN_ID) return;
    try {
      await this.eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN_ID }] });
    } catch (error) {
      if ((error as { code?: number }).code !== 4902) throw error;
      await this.eth.request({
        method: "wallet_addEthereumChain",
        params: [{ chainId: CHAIN_ID, chainName: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: [this.rpc], blockExplorerUrls: [this.explorer] }],
      });
    }
  }

  /** "0x" back means the contract is not on the wallet's current network. */
  async call(to: string, data: string): Promise<bigint> {
    const result = (await this.eth.request({ method: "eth_call", params: [{ to, data }, "latest"] })) as string;
    if (!/^0x[0-9a-f]+$/i.test(result ?? "")) throw new Error("Switch your wallet to Robinhood Chain, then try again.");
    return BigInt(result);
  }

  /** Sends a transaction and waits until it is in a block; throws if it reverted. `say` reports each step. */
  async send(to: string, data: string, label: string, say: (text: string) => void): Promise<string> {
    await this.ensureChain();
    say(`${label}: confirm in your wallet…`);
    const hash = (await this.eth.request({ method: "eth_sendTransaction", params: [{ from: this.account, to, data }] })) as string;
    say(`${label}: waiting for the network…`);
    for (let i = 0; i < 180; i++) {
      const receipt = (await this.eth.request({ method: "eth_getTransactionReceipt", params: [hash] })) as { status?: string } | null;
      if (receipt) {
        if (receipt.status !== "0x1") throw new Error(`${label} failed on the chain.`);
        return hash;
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    throw new Error(`${label} is still pending. Check your wallet, then reload this page.`);
  }
}

/** A wallet error as one line for a person: a cancel says so, anything else its message. */
export function walletError(error: unknown, fallback = "Something went wrong."): string {
  const e = error as { code?: number; message?: string; shortMessage?: string };
  if (e?.code === 4001) return "Cancelled in the wallet.";
  return e?.shortMessage || e?.message || fallback;
}
