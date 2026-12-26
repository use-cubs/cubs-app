/** The x402 code shown on /x402/ and in the docs. It is run as printed against a copy of Base before a release, so keep both pages on it. */
import { brand } from "../../brand.config.ts";

export const X402_CREDIT_URL = `https://${brand.domains.marketing}/api/v1/x402/credit`;

export const x402Install = "npm install @x402/fetch @x402/evm viem";

export const x402Pay = `import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";

const wallet = privateKeyToAccount(process.env.WALLET_KEY);
const pay = wrapFetchWithPayment(fetch, x402Client.fromConfig({
  schemes: [{ network: "${brand.x402.network}", client: new ExactEvmScheme(wallet) }],
  // The client refuses anything over $1 unless you raise its limit.
  spendControls: { maxAmountPerPayment: "$25" },
}));

const response = await pay("${X402_CREDIT_URL}", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ creditUsd: 20, computer: { name: "agent-box", vcpus: 2 } }),
});
const { data } = await response.json();
console.log(data.apiKey, data.computer.id);`;
