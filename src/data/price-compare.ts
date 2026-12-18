/**
 * Price comparison data — the homepage and the pricing page share it.
 *
 * What a comparable machine costs per month at a handful of real providers, so a
 * reader can place our price without taking our word for it. Rules that keep it
 * honest:
 *
 *  - Our own row is NOT typed here. It is read from `priceFor()`, the one place a
 *    Cubs price is allowed to come from (rule #5), so this table can never claim a
 *    price the pricing test does not also prove.
 *  - Every competitor number is an external fact with a `source` URL and one
 *    `checkedOn` date for the whole table. These change often; the caption says so
 *    and the date is shown. Not invented (rule #2) — read from each provider's own
 *    price list, or an aggregator that cites it, on the date below.
 *  - All rows are one size — 4 vCPU and 8 GB RAM — because that is the only size
 *    every provider here publishes a directly comparable figure for. The heading
 *    states the size; the slider on the page sizes OUR machine, not this table.
 *  - The product this site is a clone of is deliberately absent: naming it would
 *    ship its identity (rule #1).
 */
import { priceFor } from "../../brand.config";

export interface CompareRow {
  /** Provider name, as the provider writes it. */
  name: string;
  /** The exact plan or instance compared, so the number is checkable. */
  note: string;
  /** US dollars per month, on-demand, over hoursPerMonth hours; in euros when `currency` says so. */
  perMonthUsd: number;
  /** Set when the provider publishes the price only in euros. No exchange rate is applied: a guessed rate would be an
      invented number, so the row shows the provider's own figure and sorts after the dollar rows. */
  currency?: "EUR";
  /** Where the figure was read. Omitted for our own row. */
  source?: string;
  /** True for the Cubs row, which the table highlights. */
  us?: boolean;
}

/** The single size the whole table compares. */
export const compareVcpu = 4;

/** When every competitor figure below was last read. */
export const compareCheckedOn = "December 2026";

const ours = priceFor(compareVcpu);

/**
 * Sorted lowest first, wherever our own row falls: the table is there so a reader can place our price, not to
 * flatter it. Competitor figures are on-demand monthly list prices for a machine of about 4 vCPU and 8 GB RAM, read on `compareCheckedOn`;
 * storage, bandwidth, IP and billing model differ per provider and the notes say
 * how.
 */
const unsortedRows: CompareRow[] = [
  {
    name: "Cubs",
    note: `${compareVcpu} vCPU · ${ours.ramGb} GB RAM · ${ours.ssdGb} GB SSD`,
    perMonthUsd: ours.runningMonth,
    us: true,
  },
  {
    name: "Vultr",
    note: "Regular Performance · 4 vCPU · 8 GB · 160 GB NVMe",
    perMonthUsd: 40.0,
    source: "https://www.vultr.com/pricing/",
  },
  {
    name: "DigitalOcean",
    note: "Basic Droplet · 4 vCPU · 8 GB · 160 GB SSD",
    perMonthUsd: 48.0,
    source: "https://www.digitalocean.com/pricing/droplets",
  },
  {
    name: "Hetzner",
    note: "CPX31 · 4 vCPU · 8 GB · 160 GB · US location · euros, excl. VAT",
    perMonthUsd: 62.99,
    currency: "EUR",
    source: "https://www.hetzner.com/cloud/regular-performance/",
  },
  {
    name: "Akamai (Linode)",
    note: "G6 Dedicated 8 GB · 4 CPU · 160 GB SSD",
    perMonthUsd: 72.0,
    source: "https://www.akamai.com/cloud/pricing/cpu",
  },
  {
    name: "AWS EC2",
    note: "c6a.xlarge · 4 vCPU · 8 GB · disk/IP extra",
    perMonthUsd: 111.69,
    source: "https://instances.vantage.sh/aws/ec2/c6a.xlarge",
  },
];

export const compareRows: CompareRow[] = [...unsortedRows].sort(
  (a, b) => Number(Boolean(a.currency)) - Number(Boolean(b.currency)) || a.perMonthUsd - b.perMonthUsd,
);

/** "$24.00" — two decimals, so $24 and $111.69 line up in the column. */
export function formatMonthly(amount: number, currency?: "EUR"): string {
  return `${currency === "EUR" ? "€" : "$"}${amount.toFixed(2)}`;
}
