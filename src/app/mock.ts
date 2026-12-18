/**
 * Mock state for the app shell.
 *
 * The UI was built first against a mocked backend: the point was to get the
 * information architecture, the pane mechanics and the keyboard model right before
 * any of it is wired to a real control plane. Keeping the fixture in one module
 * means every screen reads the same computer, not a copy that drifts.
 *
 * The 4 vCPU row is the pricing fixture ($24/mo, $0.0329/hr, $8 paused).
 */
import { priceFor, formatHourly } from "../../brand.config";

export type MachineStatus = "running" | "paused" | "setting-up" | "needs-attention";
export type AgentState = "working" | "waiting" | "finished";

export interface Terminal {
  id: string;
  title: string;
  /** Shown as a branch label when the terminal lives in a worktree. */
  worktree?: string;
  agent?: string;
  state?: AgentState;
  /** Path for terminals outside any repo. */
  path?: string;
}

export interface WebPage {
  id: string;
  title: string;
  url: string;
  kind: "html" | "dev";
}

export interface Repo {
  id: string;
  name: string;
  branch: string;
  terminals: Terminal[];
  pages: WebPage[];
  worktrees: { id: string; name: string; branch: string }[];
}

export interface Machine {
  id: string;
  name: string;
  vcpus: number;
  status: MachineStatus;
  repos: Repo[];
  /** Minutes since last boot; drives the uptime line. */
  uptimeMinutes: number;
}

const price = priceFor(4);

/** The default machine. */
export const machine: Machine = {
  id: "cubs-quiet-harbor",
  name: "cubs-quiet-harbor",
  vcpus: 4,
  status: "running",
  uptimeMinutes: 3 * 24 * 60 + 7 * 60 + 12,
  repos: [
    {
      id: "atlas",
      name: "atlas",
      branch: "main",
      worktrees: [{ id: "wt-auth", name: "task/auth", branch: "feat/auth" }],
      terminals: [
        { id: "t1", title: "claude", agent: "Claude Code", state: "working", worktree: "task/auth" },
        { id: "t2", title: "codex", agent: "Codex", state: "waiting" },
        { id: "t3", title: "shell", path: "/workspace/home" },
      ],
      pages: [
        { id: "p1", title: "index.html", url: "http://localhost:4321", kind: "html" },
        { id: "p2", title: "atlas.local", url: "http://localhost:3000", kind: "dev" },
      ],
    },
    {
      id: "ledger",
      name: "ledger",
      branch: "main",
      worktrees: [],
      terminals: [{ id: "t4", title: "gemini", agent: "Gemini CLI", state: "finished" }],
      pages: [],
    },
  ],
};

export const priceRow = price;
export const pausedHourly = formatHourly(price.pausedMonth / 730);

/** The numbers the Machine page shows. */
export const machineFacts = [
  { label: "CPU", value: `${price.vcpus} vCPU` },
  { label: "Memory", value: `${price.ramGb} GB` },
  { label: "Storage", value: `${price.ssdGb} GB SSD` },
  { label: "Running", value: `$${price.runningMonth} / month`, note: `${formatHourly(price.runningHour)} / hour` },
  { label: "Paused", value: `$${price.pausedMonth} / month`, note: "disk only, files kept" },
];

export const agents = [
  { name: "Claude Code", signedIn: true },
  { name: "Codex", signedIn: true },
  { name: "Gemini CLI", signedIn: false },
  { name: "Copilot CLI", signedIn: false },
  { name: "Cursor CLI", signedIn: false },
  { name: "OpenCode", signedIn: true },
  { name: "goose", signedIn: false },
  { name: "Kimi Code CLI", signedIn: false },
];

/** Panes are columns of stacked panels. */
export type PaneKind = "terminal" | "files" | "preview" | "empty";

export interface Pane {
  id: string;
  kind: PaneKind;
  title: string;
  terminalId?: string;
  /** Which agent's transcript to show. Panes differ, not just their headers. */
  agent?: string;
  /** Folder a shell pane starts in, shown in the pane header. */
  path?: string;
  worktree?: string;
  url?: string;
  /** Height share within its column, 1-10. */
  weight: number;
}

export interface Screen {
  id: string;
  name?: string;
  columns: Pane[][];
  /** A dot on the tab means something needs attention. */
  attention?: boolean;
}

/**
 * Usage rows for the billing view, computed from priceFor rather than typed in.
 *
 * The first version had a paused row of -$0.06 for 22h 40m, which does not follow from
 * any rate on the page: paused is $2/vCPU/month, so 22.67 hours at 4 vCPU is about
 * $0.25. A reader who multiplies catches it immediately, and a mock that gets its own
 * arithmetic wrong undermines the real numbers next to it. Deriving the figures from
 * the same function the pricing pages use means the table cannot disagree with the
 * rate card.
 */
export interface UsageRow {
  date: string;
  event: string;
  amount: string;
}

function money(value: number): string {
  return `$${value.toFixed(2)}`;
}

export function usageRows(): UsageRow[] {
  const live = priceFor(4);
  const pausedHourly = live.pausedMonth / 730;

  return [
    { date: "Dec 2", event: "Running, 6h 12m", amount: `−${money(6.2 * live.runningHour)}` },
    { date: "Dec 1", event: "Paused, 22h 40m", amount: `−${money(22.667 * pausedHourly)}` },
    { date: "Nov 30", event: "Top-up", amount: "+$20.00" },
    { date: "Nov 28", event: "Top-up", amount: "+$25.00" },
  ];
}

/**
 * Balance after the rows above.
 *
 * Starts at zero, not at the starting credit: the starter credit is already a row in
 * the list, so seeding the balance with 25 as well counted it twice and produced
 * $69.55 where the arithmetic is $44.55. That is the second arithmetic bug in this
 * view, both times in code that only existed to display a number.
 */
export function balanceAfter(): string {
  let balance = 0;
  for (const row of usageRows()) {
    const value = Number(row.amount.replace("−", "-").replace("+", "").replace("$", ""));
    balance += value;
  }
  return money(balance);
}
