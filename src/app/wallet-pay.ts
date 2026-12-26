/**
 * Paying for credit, and signing in, with the wallet in this browser. The wallet only ever signs: it sends no transaction, so
 * the payer needs USDC on Base and no ETH. The server half is src/lib/billing/x402.ts and src/lib/billing/wallet-account.ts.
 */
type Wallet = { request(args: { method: string; params?: unknown[] }): Promise<unknown> };

const BASE = {
  chainId: "0x2105",
  chainName: "Base",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: ["https://mainnet.base.org"],
  blockExplorerUrls: ["https://basescan.org"],
};
const NETWORK = "eip155:8453";

export const browserWallet = (): Wallet | null => (window as unknown as { ethereum?: Wallet }).ethereum ?? null;

/** What to say when a wallet call fails. 4001 is the person pressing Cancel, which is not an error to explain. */
export function walletError(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: number; message?: string };
  if (code === 4001) return "You closed the wallet without signing. Nothing was charged.";
  if (code === -32002) return "Your wallet already has a request open. Open the wallet and answer it.";
  return message && message.length < 160 ? message : "The wallet did not answer. Try again.";
}

async function connect(wallet: Wallet): Promise<string> {
  const [account] = (await wallet.request({ method: "eth_requestAccounts" })) as string[];
  if (!account || !/^0x[0-9a-fA-F]{40}$/.test(account)) throw new Error("The wallet did not share an address.");
  return account;
}

/** Wallets refuse to sign for a network they are not on. */
async function onBase(wallet: Wallet): Promise<void> {
  if (((await wallet.request({ method: "eth_chainId" })) as string).toLowerCase() === BASE.chainId) return;
  try {
    await wallet.request({ method: "wallet_switchEthereumChain", params: [{ chainId: BASE.chainId }] });
  } catch (error) {
    if ((error as { code?: number }).code !== 4902) throw error;
    await wallet.request({ method: "wallet_addEthereumChain", params: [BASE] });
  }
}

interface Price {
  scheme: string;
  network: string;
  amount: string;
  asset: string;
  payTo: string;
  maxTimeoutSeconds: number;
  extra: { name: string; version: string };
}

interface Tag {
  resource: unknown;
  accepts: Price[];
}

const decode = (header: string | null): unknown => (header ? JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(header), (c) => c.charCodeAt(0)))) : null);

/** What the wallet shows and signs: this much USDC, to this address, once, for the next few minutes (EIP-3009). */
function authorization(price: Price, from: string, now = Date.now()) {
  const seconds = Math.floor(now / 1000);
  const nonce = `0x${[...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  /* Ten minutes back, so a clock that runs a little fast does not make a payment that is "not valid yet". */
  const message = { from, to: price.payTo, value: price.amount, validAfter: String(seconds - 600), validBefore: String(seconds + price.maxTimeoutSeconds), nonce };
  const typed = {
    domain: { name: price.extra.name, version: price.extra.version, chainId: Number(price.network.split(":")[1]), verifyingContract: price.asset },
    primaryType: "TransferWithAuthorization",
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "verifyingContract", type: "address" },
      ],
      TransferWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    message,
  };
  return { message, typed };
}

/** Some hardware wallets end a signature in 0 or 1, and USDC takes only 27 or 28. */
const withV = (signature: string): string => {
  const v = Number.parseInt(signature.slice(-2), 16);
  return signature.length === 132 && v < 2 ? signature.slice(0, -2) + (v + 27).toString(16) : signature;
};

export interface Paid {
  tx: string | null;
  txUrl: string | null;
}

/** For when the signature was sent and no clear answer came back: the payment may have gone through all the same. */
const UNSURE = "We did not get an answer. If the USDC left your wallet, the credit is added by itself within a few minutes. Look at your credit before you pay again.";

/** Buys `usd` of credit for the account that is signed in. `say` gets each step. Throws an Error a person can read. */
export async function payWithWallet(usd: number, say: (text: string) => void): Promise<Paid> {
  const wallet = browserWallet();
  if (!wallet) throw new Error("There is no wallet in this browser. Pick another way to pay.");
  const ask = (headers: Record<string, string> = {}) =>
    fetch("/api/billing/x402", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ amountUsd: usd }) });
  const reason = async (response: Response, unclear = "That did not work. Try again.") =>
    ((await response.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? unclear;

  say("Connect your wallet.");
  const quote = await ask();
  if (quote.status !== 402) throw new Error(await reason(quote));
  const tag = decode(quote.headers.get("payment-required")) as Tag | null;
  const price = tag?.accepts.find((offer) => offer.scheme === "exact" && offer.network === NETWORK);
  if (!tag || !price || price.amount !== String(Math.round(usd * 1_000_000))) throw new Error("The price could not be read. Try again.");

  let from: string;
  let signature: string;
  const signing = { message: {} as ReturnType<typeof authorization>["message"] };
  try {
    from = await connect(wallet);
    await onBase(wallet);
    say(`Sign for ${usd} USDC in your wallet.`);
    const { message, typed } = authorization(price, from);
    signing.message = message;
    signature = withV((await wallet.request({ method: "eth_signTypedData_v4", params: [from, JSON.stringify(typed)] })) as string);
  } catch (error) {
    throw new Error(walletError(error));
  }

  say("Paying. This takes a few seconds.");
  const payment = { x402Version: 2, resource: tag.resource, accepted: price, payload: { signature, authorization: signing.message } };
  const answer = await ask({ "PAYMENT-SIGNATURE": btoa(JSON.stringify(payment)) }).catch(() => {
    throw new Error(UNSURE);
  });
  if (!answer.ok) throw new Error(await reason(answer, UNSURE));
  let paid = ((await answer.json()) as { data: { payment: Paid & { id: string; state: string } } }).data.payment;
  for (let i = 0; paid.state === "settling" && i < 40; i += 1) {
    say("Sent. Waiting for Base to confirm it.");
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const look = await fetch(`/api/v1/x402/payments/${paid.id}`).catch(() => null);
    if (look?.ok) paid = ((await look.json()) as { data: { payment: typeof paid } }).data.payment;
  }
  if (paid.state === "failed") throw new Error("The payment did not go through and no USDC moved. Try again.");
  if (paid.state !== "paid") throw new Error("Base is slow right now. The credit is added by itself once the payment is confirmed. Do not pay again.");
  return { tx: paid.tx, txUrl: paid.txUrl };
}

/** Signs in to the account this wallet's own payment made. Throws an Error a person can read. */
export async function signInWithWallet(say: (text: string) => void): Promise<void> {
  const wallet = browserWallet();
  if (!wallet) throw new Error("There is no wallet in this browser. Open this page in the browser that has the wallet.");
  type Asked = { ok: boolean; data?: { wallet: string; issuedAt: string; nonce: string; message: string }; error?: { message: string } };
  say("Connect your wallet.");
  let body: Record<string, string>;
  try {
    const account = await connect(wallet);
    const asked = (await (await fetch(`/api/auth/wallet?wallet=${account}`)).json()) as Asked;
    if (!asked.ok || !asked.data) throw new Error(asked.error?.message);
    const { message, ...rest } = asked.data;
    say("Sign the message in your wallet. It costs nothing.");
    const hex = `0x${[...new TextEncoder().encode(message)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
    body = { ...rest, signature: (await wallet.request({ method: "personal_sign", params: [hex, account] })) as string };
  } catch (error) {
    throw new Error(walletError(error).replace(" Nothing was charged.", ""));
  }
  const answer = await fetch("/api/auth/wallet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = (await answer.json().catch(() => null)) as Asked | null;
  if (!answer.ok) throw new Error(result?.error?.message ?? "That did not work. Try again.");
}
