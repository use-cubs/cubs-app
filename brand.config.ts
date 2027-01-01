/**
 * Every brand, domain and pricing value lives here.
 *
 * Why one file: no component or page hard-codes the "Cubs" name, so renaming or
 * re-domaining the product is a change in one place. An empty value means it is
 * not set yet, and whatever reads it renders nothing rather than a guess.
 */
/**
 * Whether a visitor can actually use the product today.
 *
 * `false` until machines can be provisioned. It is a value here rather than a paragraph in a component so
 * that one flag drives every place the site has to admit it, and so a test can assert that the admission
 * exists instead of trusting that someone remembered.
 *
 * Flip it to `true` when a provider is connected and a real machine can be created end to end. The test
 * `scripts/test-claims.mjs` will then require the disclosure to be *gone*, because a live product that
 * still says "not live yet" is its own kind of lie.
 */
export const launch = {
  machinesAvailable: true,
  /** Internal launch flag; availability is intentionally not surfaced in the header. */
  notice: "",
} as const;

export const brand = {
  name: "Cubs",
  legalName: "Cubs", // set 6 Dec 2026
  address: "", // not set yet
  domains: {
    marketing: "usecubs.com", // set 6 Dec 2026; DNS must point at the server before this serves
    app: "", // not set yet
    docs: "", // not set yet
    ssh: "", // SSH hostname suffix, not set yet
  },
  contactEmail: "hi@usecubs.com", // set 6 Dec 2026
  social: {
    x: "use_cubs", // handle without "@", set 13 Dec 2026
    discord: "", // not set yet
    github: "https://github.com/use-cubs", // in the footer since 15 Dec 2026
    telegram: "https://t.me/cubsgroup", // community group, set 18 Dec 2026
  },
  /**
   * The $CUBS token. Everything about it on the site reads from here.
   *
   * While `contract` is empty the token does not exist on the site at all: no /token/ page is built and the
   * navbar and footer links do not render. Fill in the contract address and deploy, and all
   * three appear together. Never put a guessed or placeholder address here: people copy it to buy.
   */
  token: {
    symbol: "$CUBS",
    chain: "Robinhood Chain",
    launchpad: "Pons",
    supply: 1_000_000_000, // read from the contract (totalSupply / 10^decimals), 17 Dec 2026
    decimals: 18,
    contract: "0xf2883cc7f288d249eb8d707592bf262bc823b67c", // set at launch, 17 Dec 2026; checked on DexScreener
    /** Block explorer base; the token page links to `${explorer}/token/${contract}`. */
    explorer: "https://robinhoodchain.blockscout.com",
    /** Optional direct links, shown only when set. */
    tradeUrl: "https://ponsfamily.com/launchpad/0xf2883cc7f288d249eb8d707592bf262bc823b67c",
    chartUrl: "https://dexscreener.com/robinhood/0x5959f5265836bed3b3fb9105e785a00e8cf619e44f228e1f35392c149b3f13eb",
    /**
     * The pool the token page's own chart reads, on GeckoTerminal's API (src/lib/token/chart.ts). The same main
     * $CUBS/ETH Uniswap pool as chartUrl. `robinhood` is GeckoTerminal's id for Robinhood Chain. Empty hides the chart.
     */
    chartNetwork: "robinhood",
    chartPool: "0x5959f5265836bed3b3fb9105e785a00e8cf619e44f228e1f35392c149b3f13eb",
    /** Uniswap's swap page with $CUBS as the token to receive. `robinhood` is Uniswap's own slug for chain 4663. */
    buyUrl: "https://app.uniswap.org/swap?chain=robinhood&outputCurrency=0xf2883cc7f288d249eb8d707592bf262bc823b67c",
    /**
     * The Cubs payment contract (contracts/src/CubsPaymentSplitter.sol) customers send $CUBS to when they pay for credit.
     * Empty until it is deployed: paying with $CUBS stays off, and the token page shows no address, until then.
     */
    payContract: "0x699812Fb26607478B9c1Ee5A765499c44131ee8f",
    /** The two addresses fixed in that contract: 25% of each split goes to the first, 75% to the second. Read back from the chain, 18 Dec 2026. */
    payBurnAddress: "0x000000000000000000000000000000000000dEaD",
    payWallet: "0xF8Bcb13186e77d568eE94396767B460b5640e4fd",
    /** The block the payment contract was deployed in. The burn tracker counts from here. */
    payContractBlock: 141_084_302,
    /**
     * Turbo (src/lib/billing/turbo.ts): a computer made bigger for a few hours, paid only in $CUBS, sent to this contract
     * (contracts/src/CubsTurboSplitter.sol), which has no owner and splits whatever it holds 50% burned, 50% to payWallet.
     * Empty until deployed: Turbo is not offered until then.
     */
    turboContract: "0x2FaFE4C337894f9A4247C5702BE95C9c1F39650b",
    /** The block the Turbo contract was deployed in. Its transfers are read from here. */
    turboContractBlock: 143_512_392,
    /** The sizes a computer can be made for a while, in vCPUs. Only sizes bigger than the computer's own are offered. */
    turboSizes: [4, 8],
    /** How long a Turbo lasts, in hours. */
    turboHours: [1, 3, 6],
    /**
     * Turbo costs this many times the difference in hourly price between the two sizes. Half of the $CUBS is burned, so
     * the half that reaches the Cubs wallet pays the server for the bigger size.
     */
    turboPriceMultiplier: 2,
    /**
     * Bounties (contracts/src/CubsBounties.sol): tasks with a $CUBS reward locked in this contract, which has no owner.
     * The winner gets the reward minus 5%, half of that burned and half to payWallet. Shown at /bounties/.
     */
    bountiesContract: "0x8e066cA445BC4aa52AAD16031b4c530f8ED6E9eD",
    /** The block the bounties contract was deployed in. Its events are read from here. */
    bountiesContractBlock: 143_523_767,
    /**
     * Buyback: every week, this share of what customers paid for credit in other coins (not $CUBS, which is burned at
     * 25% already) buys $CUBS on the market, and all of it goes to the dead address. Set 18 Dec 2026,
     * and announced, so it is never lowered without saying so first.
     */
    buybackPercent: 10,
    /**
     * The public buyback wallet, made for this alone on 18 Dec 2026. It is funded with ETH each week;
     * that ETH is swapped for $CUBS and all of it is sent to the dead address.
     */
    buybackWallet: "0xf30c34A402b67df7F40cF18f9A4Db7005b526D88",
    /**
     * Staking (contracts/src/CubsStaking.sol, src/lib/token/staking.ts). The contract holds staked $CUBS and has no
     * owner; the billing ticker reads its events and, for each finished UTC day, pays every linked account a yearly
     * rate on the dollar value of the smallest stake it held that day. Empty until the contract is deployed: the page
     * and nav link stay hidden.
     */
    stakeContract: "0x3dd9A43a11f302AaaDc1b0E88bfEA82692d0db2d", // deployed 18 Dec 2026 18:20 UTC, verified on Sourcify
    /** The block the staking contract was deployed in; events are read from here. */
    stakeContractBlock: 141_327_124,
    /** The first UTC day paid, YYYY-MM-DD: the day after the contract was deployed. */
    stakeFirstDay: "2026-12-19",
    /**
     * The reward, since 19 Dec 2026 in place of a shared $5.00 daily pool: 15% a year of what an
     * account's stake is worth in dollars, paid daily as credit. Under 100,000 $CUBS earns nothing; above $10,000 of
     * value counts as $10,000. Both per account, over all its wallets. Lowering the rate is announced on News first.
     */
    stakeAprPercent: 15,
    stakeMinTokens: 100_000,
    stakeMaxUsd: 10_000,
    /**
     * Trading fees for holders (contracts/src/CubsHolderShare.sol, src/lib/token/holder-share.ts), decided 23 Dec 2026.
     * Pons pays the creator's part of every trading fee to this contract. It sends 75% on to payWallet in ETH and keeps
     * 25% for the people who hold $CUBS. Both parts are fixed in the contract. Empty until it is deployed.
     */
    shareContract: "0xCC2D799426eb6bC40B539F69Ea6C7c8e00C5481e",
    /**
     * The UTC day Pons started paying the fees to the contract, YYYY-MM-DD. Until it is set, only /holders/ itself knows
     * about the share: the menu, the $CUBS page, Stake, Stats and Security say nothing about it, because nothing is shared yet.
     */
    shareSince: "2026-12-23",
    sharePercent: 25,
    /**
     * How holders get it, since 2 Jan 2027: this contract (contracts/src/CubsHolderPayout.sol) buys $CUBS with the 25% in
     * the main pool and sends it to them. Nobody owns it. Until then they were sent ETH, once a day.
     */
    payoutContract: "0xaeF8d89126720F1AB6237ace664bFd63BeFAb931",
    /** The block it was deployed in. Its purchases are read from here, and the last payout in ETH was before it. */
    payoutContractBlock: 151_268_063,
    /** The first payout in $CUBS, and the hours from one payout to the next. All payout times are counted from the first. */
    payoutFrom: "2027-01-02T02:00:00Z",
    payoutHours: 10,
    /** A wallet has to have this much for all the hours since the last payout, wallet and stake added up. The same amount as for staking. */
    shareMinTokens: 100_000,
    /** The wallet that has the two contracts do their work. It can do nothing else with them. */
    sharePayer: "0x689D59A671A36542022293721A0b864608d0e993",
    /** Uniswap v4's pool manager on Robinhood Chain. The chartPool is in it, and its price is read from there. */
    poolManager: "0x8366a39CC670B4001A1121B8F6A443A643e40951",
    /** Pons' own contracts: the escrow keeps creator fees until they are claimed, the factory records who they go to. */
    ponsEscrow: "0xBb7CfC31ce0f041D8C63C6A21d8C1076e29EE95C",
    ponsFactory: "0x134216dE473810945cD63d6c874e7a5c42E64ced",
    /** What a $CUBS trade pays in fees, and the part of that which is the creator's, in percent of the trade. Set at launch and fixed. */
    tradeFeePercent: 3,
    creatorFeePercent: 2.7,
    /**
     * Holder status, set on 20 Dec 2026: the smallest amount an account had staked at any moment in the last
     * `holderDays` days, summed over its wallets, so staking for a minute before a reward earns nothing. Holders get more
     * schedules, more computers and a bigger Store author reward (src/lib/token/holder.ts). Together these are Cubs Pass.
     */
    holderTokens: 1_000_000,
    whaleTokens: 10_000_000,
    holderDays: 7,
    /** Schedules an account may have (src/lib/schedules/schedules.ts) and what a Store author earns per paying runner, in micro-USD. */
    holderSchedules: { none: 3, holder: 10, whale: 25 },
    /** Computers an account may hold at once (src/lib/billing/service.ts). Dropping a tier never deletes a computer: it only stops new ones. */
    holderComputers: { none: 4, holder: 6, whale: 10 },
    holderStoreRewardMicro: { none: 500_000, holder: 750_000, whale: 1_000_000 },
    /** Notes the burn tracker shows beside particular splits, by transaction hash in lower case. */
    paySplitNotes: {
      "0xc23a112bb9760c2400d5ceaa6e792495fd1f4b1090f8599dd909563e239579ed": "Launch test: 100 $CUBS sent by the team",
    } as Record<string, string>,
    /** The chain's own public RPC, which answers eth_getLogs over wide ranges; the holders list is counted from it. */
    rpc: "https://rpc.mainnet.chain.robinhood.com",
    /** The block of the first $CUBS transfer (the mint at launch). Holders are counted from here. */
    launchBlock: 140_417_501,
    /** Addresses the holders list names, lower case. Each was checked on-chain on 18 Dec 2026. */
    holderLabels: {
      "0x8366a39cc670b4001a1121b8f6a443a643e40951": "Uniswap v4 pool", // the v4 PoolManager on Robinhood Chain: holds the pool's liquidity
      "0x000000000000000000000000000000000000dead": "Burned",
      "0xf8bcb13186e77d568ee94396767b460b5640e4fd": "Cubs deployer",
    } as Record<string, string>,
  },
  /**
   * Raise a cub (/raise/): a cub lives on its owner's computer and makes one thing for every meal.
   *
   * A meal costs whoever gives it `mealTokens` $CUBS. Half is burned, and what the other half is worth becomes credit for the
   * account that raises the cub, because its computer does the work. It is born with `born` meals, finds `finds` a day by itself,
   * and holds at most `pantry`. An account raises at most `cubs`. Both of those grow with its stake.
   */
  raise: {
    mealTokens: 5_000, baskets: [1, 5, 20], born: 3, pantry: 60,
    finds: { none: 1, holder: 3, whale: 8 }, cubs: { none: 1, holder: 3, whale: 10 },
  },
  sshAliasPrefix: "cubs-",
  sshShortAlias: "cubs",
  /** The SSH gateway customers jump through to reach a computer (src/ssh-gate, systemd `cubs-ssh`). */
  sshGateway: {
    host: "ssh.usecubs.com",
    port: 2222,
    user: "cubs",
    /* The public half of the gateway's host key, which is never regenerated. The setup script pins it in
       known_hosts, so a customer's first connection does not have to trust whatever answers. */
    hostKey: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJLwChjm2qndbW/dQxl3qhZ7S2lUyLR26V/ZKAlSTJ+D",
  },
  /**
   * What a machine is called in examples, and the base for its SSH alias.
   *
   * Words, not a counter. `cubs-01` reads like an index in a table and, worse,
   * it appears in three places at once — the machine name, `ssh cubs-01`, and
   * `01.vm.<domain>` — so a reader sees an internal number three times in one
   * card. A name a person would say out loud (`cubs-quiet-harbor`) carries the
   * same information without looking like a serial.
   */
  exampleMachineName: "cubs-quiet-harbor",
  pricing: {
    /**
     * The sizes that can be bought. Each row says what one computer costs us per month while it runs (`costMonthUsd`)
     * and while it is paused (`pausedCostMonthUsd`), taken from the machine provider's published per-second rates on
     * `catalogAsOf`. The customer pays that plus `feeBufferPercent`, rounded up to a whole dollar, so nothing is earned
     * on a computer and none is lost on one.
     *
     * Every size has 2 GB of RAM and 20 GB of disk per vCPU, up to 8 vCPU. Outbound data is not in the price: a
     * terminal and git pushes are small.
     */
    catalogAsOf: "2026-12-13",
    catalog: [
      { vcpus: 1, ramGb: 2, ssdGb: 20, costMonthUsd: 15.88, pausedCostMonthUsd: 3.3 },
      { vcpus: 2, ramGb: 4, ssdGb: 40, costMonthUsd: 31.75, pausedCostMonthUsd: 6.3 },
      { vcpus: 4, ramGb: 8, ssdGb: 80, costMonthUsd: 63.5, pausedCostMonthUsd: 12.3 },
      { vcpus: 6, ramGb: 12, ssdGb: 120, costMonthUsd: 95.26, pausedCostMonthUsd: 18.3 },
      { vcpus: 8, ramGb: 16, ssdGb: 160, costMonthUsd: 127.01, pausedCostMonthUsd: 24.3 },
    ],
    /**
     * How long a computer is kept after its owner's credit has run out before it is deleted. The provider keeps billing
     * a server whose owner cannot pay, so the wait is money out of pocket: this is the most one unpaid computer costs us,
     * at its own rate, and the customer is told in every place that mentions running out of credit.
     */
    unpaidGraceHours: 72,
    /**
     * Credit a new computer must be backed by when it is created, in hours of running it. A server costs us money from the
     * moment it exists, so an account holding a few cents must not be able to order a large one. We use a day.
     */
    createMinHours: 24,
    /** 5% covers the payment processor's fee and the network fee of moving money to the provider. */
    feeBufferPercent: 5,
    vcpuMin: 1,
    vcpuMax: 8,
    hoursPerMonth: 730,
    /**
     * Free credit given to a new account. Zero, on purpose: a server costs us money from the moment it exists, so free
     * credit is our money and abuse of it (any number of accounts) has no ceiling. Raise it only with a plan for that.
     */
    startingCreditUsd: 0,
    /**
     * Referrals: the share of every paid top-up by a referred account that its referrer gets, as credit (never money
     * or tokens). 10%, since 18 Dec 2026. Credit costs us only the compute it buys.
     */
    referralSharePercent: 10,
    /**
     * The Free plan: one computer of `vcpus` for `hours` of running, once per person, for an account that never paid.
     * Held by email address and internet connection.
     */
    free: { name: "Free", vcpus: 1, hours: 24, accounts: 50, perDay: 25 },
    /**
     * The Christmas bonus: a top-up of at least `minUsd` brings `creditUsd` of extra credit, once
     * per account, for the first `accounts` accounts, when the payment is confirmed from `from` up to `until`. Not for
     * $CUBS payments, which are already 25% off. At most `creditUsd` times `accounts` is ever given.
     */
    bonus: {
      id: "christmas-2026",
      name: "Christmas bonus",
      minUsd: 20,
      creditUsd: 5,
      accounts: 20,
      from: "2026-12-24T17:00:00Z", // the first hour of 25 December in Jakarta, so it was on when it was announced
      until: "2027-01-01T00:00:00Z",
    },
    /**
     * Plans (src/lib/billing/plans.ts): a computer for a fixed price per 1, 3 or 6 months with Plus included, and Plus alone
     * for an account that pays by the second. All prices are USD per month.
     *
     * 10% of what customers pay in coins buys $CUBS, so what is left of a plan has to cover a month of the server running
     * nonstop: 90% of every price here is above `costMonthUsd` of its size.
     */
    plans: {
      months: [1, 3, 6],
      sizes: [
        { id: "pro", name: "Pro", vcpus: 2, monthUsd: { 1: 45, 3: 42, 6: 39 } },
        { id: "max", name: "Max", vcpus: 4, monthUsd: { 1: 80, 3: 77, 6: 74 } },
        { id: "ultra", name: "Ultra", vcpus: 8, monthUsd: { 1: 148, 3: 146, 6: 143 } },
      ],
      plus: { name: "Plus", monthUsd: 15, computers: 8, schedules: 15, sharedRaces: 50 },
      /** Shared race results an account without Plus can have online at once. */
      sharedRaces: 3,
      /** Days before a plan ends when its email goes out. */
      reminderDays: 3,
    },
    /** The range a single top-up may take. The payment route reads these, and so does every page that states them. */
    minTopupUsd: 5,
    maxTopupUsd: 1000,
    topupPresetsUsd: [20, 50, 100],
  },
  /**
   * x402: an agent, or a person with a wallet, pays for credit in USDC on Base with one signature (src/lib/billing/x402.ts).
   * `CUBS_X402=off` in the server's settings closes it.
   */
  x402: {
    network: "eip155:8453",
    chainId: 8453,
    /** Circle's own USDC on Base, and the name and version its signatures are made for. Read back from the chain, 26 Dec 2026. */
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    assetName: "USD Coin",
    assetVersion: "2",
    /** Where the USDC goes: the same wallet the payment contract pays (`token.payWallet`). */
    payTo: "0xF8Bcb13186e77d568eE94396767B460b5640e4fd",
    explorer: "https://basescan.org",
    /**
     * Public nodes, asked in this order. `CUBS_X402_RPC` replaces them. The second and the third answer a search over 3,000
     * blocks, which finishing a payment that was cut short needs (measured 26 Dec 2026). The others refuse one that wide.
     */
    rpcs: ["https://mainnet.base.org", "https://base-rpc.publicnode.com", "https://base.gateway.tenderly.co", "https://base.drpc.org"],
    /**
     * The services that send a signed payment to the chain and pay its gas, tried in this order. They cannot change the
     * amount or where it goes, and credit is given on what we read from the chain, not on what they say.
     * `CUBS_X402_FACILITATORS` replaces them.
     */
    facilitators: ["https://facilitator.payai.network", "https://facilitator.radiustech.xyz"],
    /** How long a client is told its signature may be good for. */
    maxTimeoutSeconds: 300,
  },
  minAge: 18,
  fonts: {
    /* PP Neue Montreal is commercial and must not be used unlicensed, so Cubs
       ships Geist + Geist Mono, both SIL OFL. */
    sans: "Geist",
    mono: "Geist Mono",
  },
} as const;

export type Brand = typeof brand;

export interface SizeRow {
  vcpus: number;
  ramGb: number;
  ssdGb: number;
  /** What the provider charges us per month for this plan. */
  costMonth: number;
  /** What the customer pays per month: cost plus the fee buffer, rounded up to a whole dollar. */
  runningMonth: number;
  runningHour: number;
  /**
   * What a paused computer costs per month: the cost of keeping its disk (the provider stops billing for the CPU and
   * RAM when a machine stops) plus the fee buffer, rounded up to a whole dollar.
   */
  pausedMonth: number;
  /** Second-level rate, for the metering copy. */
  runningSecond: number;
}

/** The customer's monthly price for a plan costing `costMonth`: cost plus the fee buffer, rounded up to a whole dollar. */
export function customerMonthly(costMonth: number, feeBufferPercent: number = brand.pricing.feeBufferPercent): number {
  /* Hundredths first, so 34 * 1.05 is 35.7 and not 35.700000000000003 climbing to 36 by luck. */
  return Math.ceil(Math.round(costMonth * (100 + feeBufferPercent)) / 100);
}

function rowOf(entry: (typeof brand.pricing.catalog)[number]): SizeRow {
  const runningMonth = customerMonthly(entry.costMonthUsd);
  const runningHour = runningMonth / brand.pricing.hoursPerMonth;
  return {
    vcpus: entry.vcpus,
    ramGb: entry.ramGb,
    ssdGb: entry.ssdGb,
    costMonth: entry.costMonthUsd,
    runningMonth,
    runningHour,
    pausedMonth: customerMonthly(entry.pausedCostMonthUsd),
    runningSecond: runningHour / 3600,
  };
}

/** True when `vcpus` is exactly a size that is sold. */
export function isSoldSize(vcpus: number): boolean {
  return brand.pricing.catalog.some((entry) => entry.vcpus === vcpus);
}

/** Every size that can be bought, smallest first. */
export function sizes(): SizeRow[] {
  return brand.pricing.catalog.map(rowOf);
}

/**
 * Price rows for one machine size. Pure function so the marketing calculator and the tests read the same numbers from
 * the same place. A count that is not a plan gets the next plan up, because that is the machine it would be given.
 */
export function priceFor(vcpus: number): SizeRow {
  const entry = brand.pricing.catalog.find((candidate) => candidate.vcpus >= vcpus) ?? brand.pricing.catalog[brand.pricing.catalog.length - 1];
  return rowOf(entry);
}

/** Fixed 4-decimal hourly formatting, matching the 8.1 fixture exactly. */
export function formatHourly(hour: number): string {
  return `$${hour.toFixed(4)}`;
}
