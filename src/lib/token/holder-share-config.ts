/** The holder share's addresses and limits from brand.config.ts, for the daily run and for the site. */
import { brand } from "../../../brand.config.ts";
import type { ShareConfig } from "./holder-share.ts";

const t = brand.token;

export const shareConfig: ShareConfig & { factory: string; percent: number } = {
  token: t.contract,
  staking: t.stakeContract,
  share: t.shareContract,
  escrow: t.ponsEscrow,
  factory: t.ponsFactory,
  payer: t.sharePayer,
  launchBlock: t.launchBlock,
  min: BigInt(t.shareMinTokens) * 10n ** BigInt(t.decimals),
  percent: t.sharePercent,
  leftOut: new Set([t.payBurnAddress, t.payWallet, t.buybackWallet, t.sharePayer].map((a) => a.toLowerCase())),
};
