/** The holder share's addresses, times and limits from brand.config.ts, for the run that pays and for the site. */
import { keccak_256 } from "@noble/hashes/sha3.js";
import { brand } from "../../../brand.config.ts";
import { word } from "./evm-client.ts";
import type { ShareConfig } from "./holder-share.ts";

const t = brand.token;
/** Uniswap v4 stores a pool where the hash of its id and the number 6, 32 bytes each, points to. */
const poolSlot = `0x${Buffer.from(keccak_256(Buffer.from(t.chartPool.slice(2) + word(6n), "hex"))).toString("hex")}`;

export const shareConfig: ShareConfig & { factory: string; percent: number; feePercent: number } = {
  token: t.contract,
  staking: t.stakeContract,
  share: t.shareContract,
  payout: t.payoutContract,
  payoutBlock: t.payoutContractBlock,
  escrow: t.ponsEscrow,
  factory: t.ponsFactory,
  payer: t.sharePayer,
  poolManager: t.poolManager,
  poolSlot,
  from: Date.parse(t.payoutFrom),
  everyMs: t.payoutHours * 3_600_000,
  launchBlock: t.launchBlock,
  min: BigInt(t.shareMinTokens) * 10n ** BigInt(t.decimals),
  percent: t.sharePercent,
  feePercent: t.tradeFeePercent,
  leftOut: new Set([t.payBurnAddress, t.payWallet, t.buybackWallet, t.sharePayer].map((a) => a.toLowerCase())),
};
