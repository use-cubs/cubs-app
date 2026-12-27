/**
 * The workspace view model: what the page needs, built from the real backend.
 *
 * The page used to import `mock.ts` directly, which meant a signed-in person saw a machine called
 * `cubs-01`, a $44.55 balance and two repositories that belonged to nobody. Everything was correct
 * as a layout and wrong as a product.
 *
 * This module is the seam: it asks the runtime for the caller's own machines and balance, and
 * returns one object the template can render. The page then knows nothing about where the data
 * came from, and a mocked workspace cannot be shipped by accident — there is no mock import left
 * to keep.
 *
 * What is deliberately still illustrative: the terminals, files and previews inside the workspace.
 * There is no agent process, no file transfer and no port forwarding until a provider exists,
 * so those panes are marked as a preview in the template rather than filled with
 * invented sessions. Showing fake terminal output would be worse than showing none.
 */
import { priceFor, formatHourly } from "../../brand.config.ts";
import { formatMicro, formatSpend } from "../lib/billing/ledger.ts";
import { burnMicroPerHour } from "../lib/billing/meter.ts";
import type { MachineRecord } from "../lib/billing/service.ts";
import type { LedgerPort, StorePort } from "../lib/billing/ports.ts";

export type WorkspaceStatus = "running" | "paused" | "setting-up" | "needs-attention" | "empty";

export interface WorkspaceMachine {
  id: string;
  name: string;
  vcpus: number;
  status: WorkspaceStatus;
  /** Why it last stopped, when the backend knows. */
  lastStopReason: string | null;
  /** True when a real machine stands behind this row, so a terminal can be opened on it. */
  provisioned: boolean;
  /** Human uptime line, or null when there is nothing to measure. */
  uptimeLabel: string | null;
  /** Rate in the four-decimal hourly form the pricing page uses. */
  hourlyLabel: string;
}

export interface WorkspaceFact {
  label: string;
  value: string;
  note?: string;
}

export interface WorkspaceBalance {
  label: string;
  micro: number;
  exhausted: boolean;
  hourlyLabel: string;
  pausedMonthlyLabel: string;
  runningMonthlyLabel: string;
  /** Recent ledger entries, newest first, already formatted. */
  recent: { date: string; event: string; amount: string }[];
  /** Usage grouped per day, so a per-second charge reads as a daily figure. */
  usageDays: { date: string; amount: string; micro: number; rows: number }[];
  /** What has been spent in total on usage, from the ledger. */
  spentMicro: number;
  spentLabel: string;
  /** The largest single day's spend, for scaling a bar. */
  peakDayMicro: number;
  /** Days of running left at the current rate, or null when there is no meaningful figure. */
  runwayLabel: string | null;
  /** A sentence saying when the credit runs out at the current rate, or null when nothing is spending it. */
  runsOutLabel: string | null;
  /** Hours the balance lasts at the current rate, for the bar under the balance; null when nothing is spending it. */
  runwayHours: number | null;
}

/** One SSH key, as the settings page shows it. No key material: a list needs to be recognisable. */
export interface WorkspaceKey {
  id: number;
  algorithm: string;
  label: string;
  fingerprint: string;
  /** `SHA256:abc…xyz`, for a table that cannot hold the full 43 characters. */
  short: string;
  added: string;
  hardwareBacked: boolean;
  /** Added by the one-command PC setup: its label is the PC's name. */
  fromSetup: boolean;
}

export interface WorkspaceView {
  signedIn: boolean;
  machine: WorkspaceMachine | null;
  machines: WorkspaceMachine[];
  facts: WorkspaceFact[];
  balance: WorkspaceBalance;
  /** True when the workspace panes are a preview rather than a live machine. */
  previewOnly: boolean;
  /**
   * Keys on the primary machine.
   *
   * Empty rather than absent when there is no database: the page says keys need one, and an absent array
   * would make the template guard a shape instead of a sentence.
   */
  keys: WorkspaceKey[];
  /** Why the key list is unavailable, or null when it is available. */
  keysUnavailable: string | null;
}

/** Map a backend record onto the shape the template renders. */
function toWorkspaceMachine(machine: MachineRecord): WorkspaceMachine {
  const card = priceFor(machine.vcpus);
  const status: WorkspaceStatus =
    machine.status === "running"
      ? "running"
      : machine.status === "paused"
        ? "paused"
        : machine.status === "setting_up"
          ? "setting-up"
          : machine.status === "needs_attention"
            ? "needs-attention"
            : "empty";

  return {
    id: machine.id,
    name: machine.name,
    vcpus: machine.vcpus,
    status,
    lastStopReason: machine.lastStopReason ?? null,
    provisioned: Boolean(machine.providerMachineId),
    /* Uptime needs a start time, which the schema records on the machine only as created_at. Until
       a provider exists there is no boot time to measure, so the line says "since creation" rather
       than inventing days and hours. */
    uptimeLabel: null,
    hourlyLabel: formatHourly(
      (machine.rateRunningMicroMonth ?? Math.round(card.runningMonth * 1_000_000)) / 730 / 3_600_000 * 1_000_000,
    ),
  };
}

/** The fact rows, for the machine that exists. */
function factsFor(machine: WorkspaceMachine): WorkspaceFact[] {
  const card = priceFor(machine.vcpus);
  return [
    { label: "CPU", value: `${card.vcpus} vCPU` },
    { label: "Memory", value: `${card.ramGb} GB` },
    { label: "Storage", value: `${card.ssdGb} GB SSD` },
    { label: "Running", value: `$${card.runningMonth} / month`, note: `${formatHourly(card.runningHour)} / hour` },
    { label: "Paused", value: `$${card.pausedMonth} / month`, note: "disk only, files kept" },
  ];
}

/** An empty account still needs the rate card, so the page can say what a machine would cost. */
function factsForEmpty(): WorkspaceFact[] {
  const card = priceFor(4);
  return [
    { label: "CPU", value: `${card.vcpus} vCPU` },
    { label: "Memory", value: `${card.ramGb} GB` },
    { label: "Storage", value: `${card.ssdGb} GB SSD` },
    { label: "Running", value: `$${card.runningMonth} / month`, note: `${formatHourly(card.runningHour)} / hour` },
    { label: "Paused", value: `$${card.pausedMonth} / month`, note: "disk only, files kept" },
  ];
}

function describeEntry(kind: string, note: string | null | undefined): string {
  switch (kind) {
    case "grant":
      return note ?? "Credit added";
    case "topup":
      return note ?? "Top-up";
    case "usage":
      return note ?? "Machine running";
    case "plan":
      return note ?? "Plan";
    case "refund":
      return note ?? "Refund";
    case "adjust":
      return note ?? "Adjustment";
    default:
      return kind;
  }
}

/**
 * How long a balance lasts at a burn rate, as the two phrases the page uses. The date is in UTC and said as "around",
 * because the page does not know the reader's time zone and the rate changes the moment a computer is paused or started.
 * For reference, $25 at 4 vCPU running ($0.0918 an hour) is 272 hours, which is 11 days.
 */
export function runway(balanceMicro: number, microPerHour: number, now: Date): { runwayLabel: string | null; runsOutLabel: string | null; runwayHours: number | null } {
  if (!(balanceMicro > 0) || !(microPerHour > 0)) return { runwayLabel: null, runsOutLabel: null, runwayHours: null };
  const hoursLeft = balanceMicro / microPerHour;
  if (hoursLeft < 48) {
    const hours = Math.max(1, Math.floor(hoursLeft));
    const phrase = `${hours} hour${hours === 1 ? "" : "s"}`;
    return { runwayLabel: `${phrase} at this rate`, runsOutLabel: `At this rate it runs out in about ${phrase}.`, runwayHours: hoursLeft };
  }
  const when = new Date(now.getTime() + hoursLeft * 3_600_000);
  const date = when.toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: when.getUTCFullYear() === now.getUTCFullYear() ? undefined : "numeric",
    timeZone: "UTC",
  });
  return { runwayLabel: `${Math.floor(hoursLeft / 24)} days at this rate`, runsOutLabel: `At this rate it runs out around ${date}.`, runwayHours: hoursLeft };
}

/**
 * Build the view.
 *
 * Accepts a null user so the page can render a signed-out state instead of redirecting in a place
 * that would also catch a crawler: the route decides, this function only describes.
 */
export async function buildWorkspaceView(
  ledger: LedgerPort,
  store: StorePort,
  userId: string | null,
  /**
   * Keys for the primary machine, loaded by the caller.
   *
   * Passed in rather than fetched here because the store that owns keys needs a Postgres pool, and this
   * function is deliberately independent of which backend is running — that is what lets the same view
   * render against memory in a test.
   */
  keyLoader?: (computerId: string) => Promise<{ ok: true; keys: WorkspaceKey[] } | { ok: false; reason: string }>,
  /**
   * The computer the person has open. It becomes `machine`, and its keys are the ones loaded. An id that is not one of
   * the account's own computers is ignored, so it can never select someone else's.
   */
  preferredId?: string | null,
  /** Computers a plan pays for. They use no credit, so they do not shorten how long it lasts. */
  covered: ReadonlySet<string> = new Set(),
): Promise<WorkspaceView> {
  if (!userId) {
    const card = priceFor(4);
    return {
      signedIn: false,
      machine: null,
      machines: [],
      facts: factsForEmpty(),
      balance: {
        label: "$0.00",
        micro: 0,
        exhausted: true,
        hourlyLabel: formatHourly(card.runningHour),
        pausedMonthlyLabel: `$${card.pausedMonth}`,
        runningMonthlyLabel: `$${card.runningMonth}`,
        recent: [],
        usageDays: [],
        spentMicro: 0,
        spentLabel: "$0.00",
        peakDayMicro: 0,
        runwayLabel: null,
        runsOutLabel: null,
        runwayHours: null,
      },
      previewOnly: true,
      keys: [],
      keysUnavailable: null,
    };
  }

  const [machines, balanceMicro, rawMicro, entries] = await Promise.all([
    store.listMachines(userId),
    ledger.balance(userId),
    ledger.rawBalance(userId),
    ledger.entriesFor(userId),
  ]);

  /* A computer is open only when the address names one of the account's own. With none named, nothing is open: the page
     shows the list of computers, not an arbitrary first one. */
  const chosen = preferredId ? machines.find((candidate) => candidate.id === preferredId) : undefined;
  const primary = chosen ? toWorkspaceMachine(chosen) : null;

  /* Keys belong to a machine, so there is nothing to load without one. */
  let keys: WorkspaceKey[] = [];
  let keysUnavailable: string | null = null;
  if (chosen && keyLoader) {
    const loaded = await keyLoader(chosen.id);
    if (loaded.ok) keys = loaded.keys;
    else keysUnavailable = loaded.reason;
  } else if (chosen && !keyLoader) {
    keysUnavailable = "Keys need a database. This deployment is running in memory.";
  }
  const vcpus = chosen?.vcpus ?? 4;
  const card = priceFor(vcpus);

  /* Runway: how long the balance lasts at what every computer on the account costs right now. It used to take the
     running rate of the computer on screen (4 vCPU when none was open), so a paused computer, a second computer or the
     computer list all showed a figure the meter would not keep to. */
  const { runwayLabel, runsOutLabel, runwayHours } = runway(balanceMicro, burnMicroPerHour(machines.map((item) => ({ ...item, covered: covered.has(item.id) }))), new Date());

  return {
    signedIn: true,
    machine: primary,
    machines: machines.map(toWorkspaceMachine),
    facts: primary ? factsFor(primary) : factsForEmpty(),
    balance: {
      label: formatMicro(balanceMicro),
      micro: balanceMicro,
      exhausted: rawMicro <= 0,
      hourlyLabel: formatHourly(card.runningHour),
      pausedMonthlyLabel: `$${card.pausedMonth}`,
      runningMonthlyLabel: `$${card.runningMonth}`,
      recent: entries
        .slice(-6)
        .reverse()
        .map((entry) => ({
          date: entry.createdAt.slice(0, 10),
          event: describeEntry(entry.kind, entry.note),
          /* The sign goes before the qualifier, so a sub-hundredth charge reads "−<$0.0001" rather than
         "−under $0.0001", which is a sentence where a number should be. */
      amount: `${entry.amountMicro < 0 ? "−" : "+"}${formatSpend(Math.abs(entry.amountMicro))}`,
        })),
      /* Usage grouped by day.
       *
       * A per-second meter writes rows of a fraction of a cent — an hour at 4 vCPU is $0.0329 — and a
       * list of those is unreadable: the customer sees "$0.01, $0.01, $0.01" and learns nothing. Summed
       * per day, the same data answers the question they actually have: what did this cost me today.
       *
       * The sum comes from the ledger rows, not from a running counter, so it cannot drift from the
       * entries it claims to summarise. */
      usageDays: groupUsageByDay(entries),
      spentMicro: -entries.filter((entry) => entry.kind === "usage").reduce((sum, entry) => sum + entry.amountMicro, 0),
      spentLabel: formatSpend(-entries.filter((entry) => entry.kind === "usage").reduce((sum, entry) => sum + entry.amountMicro, 0)),
      peakDayMicro: Math.max(0, ...groupUsageByDay(entries).map((day) => day.micro)),
      runwayLabel,
      runsOutLabel,
      runwayHours,
    },
    /* The panes are a preview until a provider exists. Saying so in the view, rather than in a
       comment someone might delete, is what keeps the page honest. */
    previewOnly: true,
    keys,
    keysUnavailable,
  };
}


/**
 * Map a stored key onto the shape the settings page renders.
 *
 * The short fingerprint is computed here rather than in the template so the truncation rule has one home;
 * the full value is kept because that is the string a person compares with `ssh-keygen -lf` on their own
 * machine.
 */
export function toWorkspaceKey(key: {
  id: number;
  algorithm: string;
  deviceLabel: string;
  fingerprint: string;
  createdAt: string;
  comment?: string;
}): WorkspaceKey {
  const body = key.fingerprint.startsWith("SHA256:") ? key.fingerprint.slice(7) : key.fingerprint;
  return {
    id: key.id,
    algorithm: key.algorithm,
    label: key.deviceLabel,
    fingerprint: key.fingerprint,
    short: body.length > 16 ? `SHA256:${body.slice(0, 8)}…${body.slice(-8)}` : key.fingerprint,
    added: key.createdAt.slice(0, 10),
    hardwareBacked: key.algorithm.endsWith("-sk"),
    /* The prefix of SETUP_COMMENT in src/lib/billing/ssh-setup.ts, written out: this file is also bundled for the browser. */
    fromSetup: (key.comment ?? "").startsWith("cubs-setup:"),
  };
}

/** Sum usage entries per calendar day, newest first. */
function groupUsageByDay(entries: readonly { kind: string; amountMicro: number; createdAt: string }[]) {
  const byDay = new Map<string, { micro: number; rows: number }>();

  for (const entry of entries) {
    if (entry.kind !== "usage") continue;
    const day = entry.createdAt.slice(0, 10);
    const current = byDay.get(day) ?? { micro: 0, rows: 0 };
    /* Usage amounts are negative, so the sum is negated to get a positive spend. */
    current.micro += -entry.amountMicro;
    current.rows += 1;
    byDay.set(day, current);
  }

  return [...byDay.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, 7)
    .map(([date, value]) => ({
      date,
      amount: formatSpend(value.micro),
      micro: value.micro,
      rows: value.rows,
    }));
}
