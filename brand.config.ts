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
  legalName: "Cubs", // supplied by the owner, 6 Dec 2026
  address: "", // not set yet
  domains: {
    marketing: "usecubs.com", // supplied by the owner, 6 Dec 2026; DNS must point at the server before this serves
    app: "", // not set yet
    docs: "", // not set yet
    ssh: "", // SSH hostname suffix, not set yet
  },
  contactEmail: "hi@usecubs.com", // supplied by the owner, 6 Dec 2026
  social: {
    x: "use_cubs", // handle without "@", supplied by the owner, 13 Dec 2026
    discord: "", // not set yet
    github: "https://github.com/use-cubs", // the owner's account, asked for in the footer 15 Dec 2026
    telegram: "https://t.me/cubsgroup", // community group, supplied by the owner, 18 Dec 2026
  },
  /**
   * The $CUBS token. Everything about it on the site reads from here.
   *
   * While `contract` is empty the token does not exist on the site at all: no /token/ page is built and the
   * navbar and footer links do not render. Fill in the contract address from the owner and deploy, and all
   * three appear together. Never put a guessed or placeholder address here: people copy it to buy.
   */
  token: {
    symbol: "$CUBS",
    chain: "Robinhood Chain",
    launchpad: "Pons",
    supply: 1_000_000_000, // read from the contract (totalSupply / 10^decimals), 17 Dec 2026
    decimals: 18,
    contract: "0xf2883cc7f288d249eb8d707592bf262bc823b67c", // supplied by the owner at launch, 17 Dec 2026; checked on DexScreener
    /** Block explorer base; the token page links to `${explorer}/token/${contract}`. */
    explorer: "https://robinhoodchain.blockscout.com",
    /** Optional direct links, shown only when set. */
    tradeUrl: "https://ponsfamily.com/launchpad/0xf2883cc7f288d249eb8d707592bf262bc823b67c",
    chartUrl: "https://dexscreener.com/robinhood/0x5959f5265836bed3b3fb9105e785a00e8cf619e44f228e1f35392c149b3f13eb",
    /** Uniswap's swap page with $CUBS as the token to receive. `robinhood` is Uniswap's own slug for chain 4663. */
    buyUrl: "https://app.uniswap.org/swap?chain=robinhood&outputCurrency=0xf2883cc7f288d249eb8d707592bf262bc823b67c",
    /**
     * The Cubs payment contract (contracts/src/CubsPaymentSplitter.sol) customers send $CUBS to when they pay for credit.
     * Empty until the owner deploys it: paying with $CUBS stays off, and the token page shows no address, until then.
     */
    payContract: "",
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
    /** The range a single top-up may take. The payment route reads these, and so does every page that states them. */
    minTopupUsd: 5,
    maxTopupUsd: 1000,
    topupPresetsUsd: [20, 50, 100],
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
