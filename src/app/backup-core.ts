/** The words on the Backup agent page. Plain functions, so a test can run them. */
export type Agent = "claude" | "codex";
export type Backup = Agent | "free";
export type RunStatus = "starting" | "waiting" | "working" | "done" | "stopped" | "late" | "failed" | "open" | "lost";

export interface Round {
  agent: Backup;
  model: string;
  status: "working" | "done" | "stopped" | "late" | "limited" | "failed";
  startedAt: number;
  endedAt: number | null;
  summary: string;
  note: string;
  files: string[];
  /** How many files more than the ones named. */
  more: number;
  /** What it was not allowed to do, and left for the person. */
  left: string[];
}
export interface Run {
  id: string;
  from: Agent;
  /** The first agent's conversation. */
  session: string;
  why: "limit" | "asked";
  terminal: string;
  /** Its terminal is still there. */
  open: boolean;
  folder: string;
  createdAt: number;
  endedAt: number | null;
  status: RunStatus;
  title: string;
  to: Backup;
  feed: { kind: string; text: string; at: number }[];
  /** The first agent has heard about it. */
  told: boolean;
  rounds: Round[];
}
export interface Talk {
  terminal: string;
  agent: Agent;
  session: string;
  folder: string;
  busy: boolean;
  title: string;
  /** It began before Backup agent was switched on, and cannot say that it reached its limit. */
  early: boolean;
}
export interface Missed { at: number; from: Agent; no: Partial<Record<Backup, "off" | "missing" | "signed-out" | "limit">>; back?: number }
export interface Light {
  /** The computer's own clock, which its times are in. */
  now: number;
  runs: Run[];
  missed: Missed | null;
}
export interface View extends Light {
  on: boolean;
  may: Record<Backup, boolean>;
  not: Partial<Record<Backup, "missing" | "signed-out" | "limit">>;
  until: Partial<Record<Agent, number>>;
  codex: "" | "old" | "refused" | "taken";
  talks: Talk[];
}

export const NAME: Readonly<Record<Backup, string>> = { claude: "Claude Code", codex: "Codex", free: "Free AI" };
const GOING: ReadonlySet<RunStatus> = new Set(["starting", "waiting", "working"]);
export const isGoing = (run: Pick<Run, "status">): boolean => GOING.has(run.status);

/** The time, with the day in front when that is another one. */
export function timeOf(at: number, now = Date.now()): string {
  const then = new Date(at), time = then.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return then.toDateString() === new Date(now).toDateString() ? time : `${then.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}, ${time}`;
}

/** Whether an agent could take over now, in a few words. */
export function readiness(view: Pick<View, "not" | "until">, who: Backup, now = Date.now()): { text: string; ready: boolean } {
  if (who === "free") return { text: "Needs no account.", ready: true };
  const why = view.not[who];
  if (why === "missing") return { text: "Not installed. See Agents & Tools.", ready: false };
  if (why === "signed-out") return { text: "Not signed in. Start it once in a terminal.", ready: false };
  if (why === "limit") return { text: view.until[who] ? `At its own limit until ${timeOf(view.until[who], now)}.` : "At its own limit.", ready: false };
  return { text: "Ready. Uses your own account.", ready: true };
}

const ORDER: readonly Backup[] = ["claude", "codex", "free"];
/** Who goes on for whom as things are now, or what is missing. */
export function cover(view: Pick<View, "not" | "may">): string {
  const here = (["claude", "codex"] as const).filter((who) => view.not[who] === undefined || view.not[who] === "limit");
  if (here.length === 0) return "Sign in to Claude Code or Codex in a terminal first. There is nobody to go on for yet.";
  return here.map((who) => {
    const next = ORDER.find((one) => one !== who && view.may[one] && view.not[one] === undefined), other = who === "claude" ? "codex" : "claude";
    if (next) return `When ${NAME[who]} reaches its limit, ${next === "free" ? "the free AI" : NAME[next]} goes on.`;
    const missing = !view.may[other] ? `allow ${NAME[other]}` : view.not[other] === "limit" ? "" : `sign in to ${NAME[other]}`;
    return `When ${NAME[who]} reaches its limit, nobody can go on yet: ${missing ? `${missing}, or ` : ""}allow the free AI.`;
  }).join(" ");
}

/** Why Codex cannot call for a backup by itself. */
export const CODEX_TROUBLE: Readonly<Record<Exclude<View["codex"], "">, string>> = {
  old: "This version of Codex does not say when it reaches its limit, so it cannot call for a backup. Run codex update in a terminal, then open this page again.",
  refused: "Codex could not be told about this, so it cannot call for a backup by itself. You can still hand its work over below.",
  taken: "This computer has its own /etc/codex/hooks.json, and it was left alone. So Codex cannot call for a backup by itself. You can still hand its work over below.",
};

const WHY_NOT = { off: "is switched off here", missing: "is not installed", "signed-out": "is not signed in", limit: "is at its own limit" };
/** The last limit that nobody took over, and why. */
export function missedWords(missed: Missed, now = Date.now()): string {
  const said = `${NAME[missed.from]} reached its limit at ${timeOf(missed.at, now)}`;
  if (missed.back) return `${said}. Its limit ends at ${timeOf(missed.back, now)}, so it goes on by itself and nobody took over.`;
  const why = (["claude", "codex", "free"] as const).filter((who) => missed.no[who]).map((who) => `${who === "free" ? "the free AI" : NAME[who]} ${WHY_NOT[missed.no[who]!]}`);
  return `${said}, and nobody could take over${why.length > 0 ? `: ${why.length > 1 ? `${why.slice(0, -1).join(", ")} and ${why.at(-1)}` : why[0]}` : ""}.`;
}

/** Everyone who had the work, in order, starting with the agent that stopped. */
export function chain(run: Pick<Run, "from" | "to" | "rounds">): Backup[] {
  const all: Backup[] = [run.from, ...run.rounds.map((round) => round.agent)];
  if (run.rounds.length === 0) all.push(run.to);
  return all.filter((who, i) => who !== all[i - 1]);
}

/** How a handover stands in a word or two, with how good or bad that is. */
export function standing(run: Pick<Run, "status">): { text: string; tone: "" | "good" | "bad" | "live" } {
  switch (run.status) {
    case "starting": return { text: "Starting", tone: "live" };
    case "waiting": return { text: "Waiting for its turn", tone: "live" };
    case "working": return { text: "At work", tone: "live" };
    case "done": return { text: "Done", tone: "good" };
    case "open": return { text: "Open in its terminal", tone: "" };
    case "stopped": return { text: "Stopped", tone: "" };
    case "late": return { text: "Took too long", tone: "bad" };
    case "failed": return { text: "Did not finish", tone: "bad" };
    case "lost": return { text: "Cut off", tone: "bad" };
  }
}

/** Where, when and why, for the line under a handover's title. */
export const about = (run: Pick<Run, "from" | "why" | "createdAt" | "folder">, now = Date.now()): string =>
  `${run.why === "limit" ? `${NAME[run.from]} reached its limit` : `You handed over ${NAME[run.from]}’s work`} at ${timeOf(run.createdAt, now)}, in ${run.folder}.`;

/** The turns before the last one: who tried, and why it did not end with them. */
export const earlier = (run: Pick<Run, "rounds">): string[] =>
  run.rounds.slice(0, -1).map((round) => `${NAME[round.agent]} ${round.status === "done" ? "worked on it first" : `stopped. ${round.note || "It gave no reason."}`}${round.files.length > 0 ? ` It changed ${fileWords(round)}.` : ""}`);

export const fileWords = (round: Pick<Round, "files" | "more">): string => {
  const shown = round.files.slice(0, 6), rest = round.files.length - shown.length + round.more;
  return `${shown.join(", ")}${rest > 0 ? ` and ${rest.toLocaleString("en-US")} more` : ""}`;
};
