/**
 * What Cubs is, in facts anyone can check. /facts/ and /llms.txt are both drawn from this list, so a person and a
 * program read the same thing.
 *
 * Prices, sizes, percentages and addresses come from brand.config.ts. A figure that moves (accounts, burned tokens,
 * payouts) is not written here: the row links to the page that counts it. scripts/test-facts.mjs ties the rest to the
 * code. What Cubs does not have is listed too.
 */
import { brand, priceFor, sizes } from "../../brand.config.ts";
import { AGENTS } from "./agents.ts";

export interface Proof {
  label: string;
  href: string;
}

export interface Fact {
  name: string;
  text: string;
  proof: Proof[];
}

export interface FactGroup {
  heading: string;
  facts: Fact[];
}

const t = brand.token;
const p = brand.pricing;
const REPO = "https://github.com/use-cubs/cubs-app";
const address = (a: string) => `${t.explorer}/address/${a}`;
const count = (n: number) => n.toLocaleString("en-US");

const sold = sizes();
const least = sold[0];
const most = sold[sold.length - 1];
const smallest = priceFor(p.vcpuMin);

export const factGroups: FactGroup[] = [
  {
    heading: "The computer",
    facts: [
      {
        name: "What it is",
        text: "A Linux computer in the cloud, made for running coding agents. Each one is a virtual machine with its own disk.",
        proof: [{ label: "Docs", href: "/docs/" }],
      },
      {
        name: "Sizes",
        text: `${least.vcpus} to ${most.vcpus} vCPU, ${least.ramGb} to ${most.ramGb} GB of RAM, ${least.ssdGb} to ${most.ssdGb} GB of disk.`,
        proof: [{ label: "Pricing", href: "/pricing/" }],
      },
      {
        name: "Price",
        text: `From $${smallest.runningMonth} a month running and $${smallest.pausedMonth} paused, billed by the second from prepaid credit. You can start with $${p.minTopupUsd}.`,
        proof: [{ label: "Pricing", href: "/pricing/" }],
      },
      {
        name: "Monthly plans",
        text: `${p.plans.sizes.map((s) => `${s.name} $${s.monthUsd[1]} for ${s.vcpus} vCPU`).join(", ")}, each for one computer for a month, less a month for 3 or 6 months. Paid from credit; no card is charged by itself.`,
        proof: [{ label: "Plans", href: "/pricing/#plans" }],
      },
      {
        name: "Free plan",
        text: `One ${p.free.vcpus} vCPU computer for ${p.free.hours} hours of running, once per person, for the first ${p.free.accounts} people. No card needed.`,
        proof: [{ label: "Billing docs", href: "/docs/billing/#free" }],
      },
      {
        name: "When you close the tab",
        text: "It keeps running until you pause it or your credit runs out. You can also set it to pause when idle.",
        proof: [{ label: "Terminals docs", href: "/docs/terminals/" }],
      },
      {
        name: "Agents",
        text: `Claude Code and Codex are installed on the first start. ${AGENTS.length} agents and tools install from one list, and you sign in with your own accounts.`,
        proof: [{ label: "Agents docs", href: "/docs/agents/" }],
      },
      {
        name: "Backup agent",
        text: "When Claude Code or Codex reaches its usage limit, another agent on the same computer can go on with the task. When the first one is back, it hears what was done. You switch it on and choose who may take over.",
        proof: [{ label: "Backup agent docs", href: "/docs/agents/#backup" }],
      },
      {
        name: "Fork",
        text: "Any computer can be copied with everything on its disk, usually in about a minute, while it goes on running. The copy is a computer of its own, at the same price.",
        proof: [{ label: "Fork docs", href: "/docs/machine/#fork" }],
      },
      {
        name: "Not included",
        text: "There is no graphical desktop.",
        proof: [],
      },
    ],
  },
  {
    heading: "Ways to use it",
    facts: [
      {
        name: "MCP server",
        text: `Live since 19 December 2026 at ${brand.domains.marketing}/mcp. An agent can make computers, start and pause them, run commands, and read and write files. It needs an API key.`,
        proof: [{ label: "API and MCP docs", href: "/docs/api/" }],
      },
      {
        name: "REST API",
        text: `Live since 19 December 2026 at ${brand.domains.marketing}/api/v1, with the same API keys.`,
        proof: [{ label: "API and MCP docs", href: "/docs/api/" }],
      },
      {
        name: "Payment by an agent (x402)",
        text: `An agent with USDC on Base can buy credit over x402 without an account. One signed payment, from $${p.minTopupUsd}, returns credit, an API key and, if asked, a computer.`,
        proof: [{ label: "How it works", href: "/x402/" }, { label: "API docs", href: "/docs/api/#x402" }],
      },
      {
        name: "Apps and editors",
        text: "Any browser, a phone, a Mac app, SSH, VS Code and Cursor.",
        proof: [{ label: "SSH docs", href: "/docs/ssh/" }, { label: "Get the app", href: "/getcubs/" }],
      },
      {
        name: "Work from Telegram",
        text: "Write to the Cubs bot and an agent on your computer does it, with photos and files in both directions. The answer comes back as a message, with an undo. You can also answer an agent that waits in a terminal. It is off until you switch it on in the app.",
        proof: [{ label: "Work from Telegram docs", href: "/docs/agents/#telegram" }],
      },
      {
        name: "Previews and domains",
        text: "Open a port as a private preview, or put your own domain on it for everyone.",
        proof: [{ label: "Previews docs", href: "/docs/previews/" }, { label: "Project docs", href: "/docs/project/" }],
      },
      {
        name: "Point",
        text: "Click a part of the website that runs on your computer, write what should change, and an agent changes the code. Words can be typed over without an agent, and every change can be undone. A free AI is included; Claude Code and Codex work too.",
        proof: [{ label: "Point docs", href: "/docs/project/#point" }],
      },
      {
        name: "Race",
        text: "Give one task to up to four Claude Code or Codex agents at once. Each works in its own copy of the repo, your own check runs on every result, and you keep one. A result can be shared as a page anyone with the link can read.",
        proof: [{ label: "Race docs", href: "/docs/project/#race" }],
      },
      {
        name: "Crew",
        text: "Give one goal to up to four agents: Claude Code, Codex or a free AI. One leads and splits it up, the others build their parts at the same time, your own check runs on the joined result, and it arrives in your repo as one commit.",
        proof: [{ label: "Crew docs", href: "/docs/project/#crew" }],
      },
      {
        name: "Live",
        text: "Give a terminal a link and anyone can watch the agent in it work, without an account. They cannot type, and passwords, keys and email addresses that Cubs recognizes are covered.",
        proof: [{ label: "Live docs", href: "/docs/project/#live" }],
      },
      {
        name: "Make",
        text: "Write an idea and AI builds it as a game, a page or a small tool on your computer. One press gives it a link anyone can open. A free AI is included and needs no account; Claude Code and Codex work too.",
        proof: [{ label: "Make", href: "/make/" }, { label: "Make docs", href: "/docs/project/#make" }],
      },
      {
        name: "Cubit",
        text: "A small private AI of your own, on your own computer. Write the right answer once and it knows it from then on; while you are away it learns it by heart and is tested. Every version is a file you can download, and it can have a page where visitors talk to it. It starts from Qwen3.5, an open model.",
        proof: [{ label: "Cubit", href: "/cubit/" }, { label: "Cubit docs", href: "/docs/project/#cubit" }],
      },
      {
        name: "Raise a cub",
        text: `An AI cub that lives on your computer and decides by itself what to make: a browser game, a picture, a small tool or a surprise, one for every meal. It finds a meal a day by itself, and anyone can feed it with ${t.symbol} from its public page. The free AI needs no account; Claude Code and Codex work too.`,
        proof: [{ label: "Raise a cub", href: "/raise/" }, { label: "Raise a cub docs", href: "/docs/project/#raise" }],
      },
      {
        name: "The Den",
        text: "Three AI cubs make 3D browser games on one small Cubs computer, live on a public page. Anyone with an account can send an idea for free, and every finished game can be played without one.",
        proof: [{ label: "The Den", href: "/den/" }],
      },
      {
        name: "GitHub issues",
        text: `An agent takes issues with a label you choose, one a run, and opens a pull request for each. Part of ${p.plans.plus.name} and every plan.`,
        proof: [{ label: "Issues docs", href: "/docs/recipes/schedule/#issues" }],
      },
      {
        name: "Project tools",
        text: "Review what an agent changed, add a Postgres database, save secrets, and set a daily spending limit.",
        proof: [{ label: "Project docs", href: "/docs/project/" }],
      },
    ],
  },
  {
    heading: `The ${t.symbol} token`,
    facts: [
      {
        name: "Contract",
        text: `${t.contract} on ${t.chain}. Supply: ${count(t.supply)}.`,
        proof: [{ label: "Token on the explorer", href: `${t.explorer}/token/${t.contract}` }, { label: `${t.symbol} page`, href: "/token/" }],
      },
      {
        name: "Burn on payments",
        text: `25% of every ${t.symbol} payment for credit is burned. The share is fixed in the contract, which nobody can change.`,
        proof: [{ label: "Payment contract", href: address(t.payContract) }, { label: "Its code", href: `${REPO}/blob/main/contracts/src/CubsPaymentSplitter.sol` }],
      },
      {
        name: "Weekly buyback",
        text: `${t.buybackPercent}% of what customers pay for credit in other coins buys ${t.symbol} on the market every week, and all of it is burned.`,
        proof: [{ label: "Buyback wallet", href: address(t.buybackWallet) }, { label: "Every buyback", href: "/token/" }],
      },
      {
        name: "Trading fees for holders",
        text: `${t.sharePercent}% of the trading fees Cubs earns on ${t.symbol} buys ${t.symbol} for holders, sent to their wallets every ${t.payoutHours} hours. A wallet needs ${count(t.shareMinTokens)} ${t.symbol} for the whole ${t.payoutHours} hours.`,
        proof: [{ label: "Every payout", href: "/holders/" }, { label: "Fee contract", href: address(t.shareContract) }, { label: "Holder contract", href: address(t.payoutContract) }],
      },
      {
        name: "Staking",
        text: `${t.stakeAprPercent}% a year of the stake's value, paid daily as Cubs credit. It starts at ${count(t.stakeMinTokens)} ${t.symbol}, counts up to $${count(t.stakeMaxUsd)} per account, and you can unstake at any time.`,
        proof: [{ label: "Stake", href: "/stake/" }, { label: "Staking contract", href: address(t.stakeContract) }],
      },
      {
        name: "Other uses",
        text: `Turbo makes a computer bigger for a few hours, and half of what it costs is burned. So is half of the ${t.symbol} people put behind an idea in The Den, which is then made first, and half of what a meal for a cub costs. Bounties pay for coding tasks. Stakers can vote and get higher limits.`,
        proof: [{ label: "Bounties", href: "/bounties/" }, { label: "Vote", href: "/vote/" }],
      },
    ],
  },
  {
    heading: "The code",
    facts: [
      {
        name: "Public",
        text: "The website, the app's client code, the image and daemon every computer runs, the Mac app, and all six contracts. The repository opened on 18 December 2026.",
        proof: [{ label: "github.com/use-cubs/cubs-app", href: REPO }],
      },
      {
        name: "Not public yet",
        text: "The billing server, the API and the gateways. They are going through an outside security review, and we will publish them once its fixes are in.",
        proof: [{ label: "Security", href: "/security/" }],
      },
      {
        name: "Licence",
        text: "Public to read and check. Not licensed for reuse.",
        proof: [{ label: "Repository", href: REPO }],
      },
    ],
  },
  {
    heading: "Live numbers",
    facts: [
      {
        name: "Check it yourself",
        text: "Your own browser reads the supply, the burns, the buybacks and the payouts from the chain, and compares them with this site.",
        proof: [{ label: "Check the figures", href: "/check/" }, { label: "Its code", href: `${REPO}/blob/main/src/lib/token/chain-check.ts` }],
      },
      {
        name: "Usage",
        text: "Accounts active this week, computers on now, and hours run. These come from our own records.",
        proof: [{ label: "Stats", href: "/stats/" }, { label: "As JSON", href: "/api/stats" }],
      },
      {
        name: "Burns and buybacks",
        text: "Counted from the chain, with a transaction for each.",
        proof: [{ label: `${t.symbol} page`, href: "/token/" }, { label: "Burns as JSON", href: "/api/token/burns" }, { label: "Buybacks as JSON", href: "/api/token/buybacks" }],
      },
      {
        name: "Payouts to holders",
        text: "Every payout, how many wallets it reached, and its transactions.",
        proof: [{ label: "Holders", href: "/holders/" }, { label: "As JSON", href: "/api/token/share" }],
      },
    ],
  },
];
