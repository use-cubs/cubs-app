/** The words and numbers on the Race page. Plain functions, so a test can run them. */
export type LaneStatus = "working" | "waiting" | "checking" | "done" | "failed" | "stopped" | "lost";

export interface Lane {
  n: number;
  agent: "claude" | "codex";
  label: string;
  model: string;
  folder: string | null;
  status: LaneStatus;
  startedAt: number | null;
  endedAt: number | null;
  agentMs: number | null;
  feed: { kind: string; text: string; at: number }[];
  /** How long the agent had worked when the computer was asked, by the computer's own clock. */
  workedMs: number;
  summary?: string;
  costUsd?: number | null;
  tokens?: number | null;
  note?: string;
  check?: { ok: boolean; code: number; late: boolean; ms: number; tail: string; old?: boolean } | null;
  commit?: string | null;
  files?: number;
  added?: number;
  removed?: number;
}

export interface Race {
  id: string;
  repo: string;
  branch: string;
  base: string;
  task: string;
  title: string;
  check: string;
  createdAt: number;
  picked: number | null;
  pickedAs: string | null;
  going: boolean;
  lanes: Lane[];
}

const GOING: ReadonlySet<LaneStatus> = new Set(["working", "waiting", "checking"]);
export const isGoing = (lane: Pick<Lane, "status">): boolean => GOING.has(lane.status);

/** `0:07`, `12:40`, `1:03:09`. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/** What an agent is doing, for the line under its name: the kind of step, then what it was about. */
export const STEP: Readonly<Record<string, string>> = { say: "", run: "Running", edit: "Editing", read: "Reading", look: "Looking for", use: "Using" };

/** The state of a lane in one or two words, with how good or bad it is. A check run before a later change no longer counts. */
export function verdict(lane: Lane): { text: string; tone: "" | "good" | "bad" | "live" } {
  switch (lane.status) {
    case "working": return { text: "Working", tone: "live" };
    case "waiting": return { text: "Waiting to be checked", tone: "live" };
    case "checking": return { text: "Being checked", tone: "live" };
    case "failed": return { text: "Did not finish", tone: "bad" };
    case "stopped": return { text: "Stopped", tone: "" };
    case "lost": return { text: "Cut off", tone: "bad" };
    case "done":
      if (!lane.commit) return { text: "No changes", tone: "" };
      if (!lane.check) return { text: "Done", tone: "good" };
      if (lane.check.old) return { text: "Changed since the check", tone: "" };
      return lane.check.ok ? { text: "Check passed", tone: "good" } : { text: lane.check.late ? "Check took too long" : "Check failed", tone: "bad" };
  }
}

/** The first lane whose work is there and, where there is a check, passed it. Null until one is. */
export function firstHome(race: Race): number | null {
  const home = race.lanes.filter((lane) => lane.status === "done" && lane.commit && (race.check === "" || (lane.check?.ok && !lane.check.old)) && lane.startedAt !== null && lane.agentMs !== null);
  if (race.lanes.length < 2 || home.length === 0) return null;
  /* Checks take turns, so what counts is when the agent was done, not when its check was. */
  home.sort((a, b) => a.startedAt! + a.agentMs! - (b.startedAt! + b.agentMs!));
  const first = home[0]!;
  const earlier = race.lanes.some((lane) => isGoing(lane) && lane.status !== "working" && lane.startedAt! + (lane.agentMs ?? 0) < first.startedAt! + first.agentMs!);
  return earlier ? null : first.n;
}

export const money = (usd: number): string => (usd < 0.01 ? "under $0.01" : `$${usd.toFixed(2)}`);

/** How a finished race went, in one line. */
export function result(race: Race): string {
  const picked = race.lanes.find((lane) => lane.n === race.picked);
  if (picked) return `${picked.label}’s result is on ${race.branch}.`;
  if (race.going) {
    const left = race.lanes.filter(isGoing).length;
    return `${left} of ${race.lanes.length} still going.`;
  }
  if (race.check === "") return "Finished. Compare the results and use one.";
  const passed = race.lanes.filter((lane) => lane.check?.ok && !lane.check.old).length;
  return passed === 0 ? "None passed the check." : `${passed} of ${race.lanes.length} passed the check.`;
}
