/** The words on the Make page. Plain functions, so a test can run them. */
import type { MadePage } from "../lib/workbench/make.ts";

export type MakeAgent = "free" | "claude" | "codex";
export interface Make {
  id: string;
  idea: string;
  asks: string[];
  agent: MakeAgent;
  model: string;
  folder: string;
  createdAt: number;
  /** All the time spent on it, changes included. */
  madeMs: number;
  /** The time of this round so far, by the computer's own clock. */
  workedMs: number;
  endedAt: number | null;
  going: boolean;
  /** There is a page to look at. */
  ready: boolean;
  title: string;
  undo: boolean;
  status: "working" | "done" | "failed" | "stopped" | "lost";
  stage: "setup" | "making" | "fixing";
  feed: { kind: string; text: string; at: number }[];
  summary?: string;
  note?: string;
}

export const NAME: Readonly<Record<MakeAgent, string>> = { free: "Free AI", claude: "Claude Code", codex: "Codex" };

export const headline = (make: Make): string => make.title || (make.idea.length > 80 ? `${make.idea.slice(0, 79).trimEnd()}…` : make.idea);

/** What is happening, for the line above the steps. */
export function stageWords(make: Make): string {
  if (make.stage === "setup") return "Setting up the free AI on this computer. This happens once and takes about half a minute.";
  if (make.stage === "fixing") return "Found a mistake in it. Repairing.";
  return make.asks.length > 0 ? "Making your change." : "Building it.";
}

/** Whether the free AI had no room, from what it said. */
export const freeIsFull = (why: string): boolean => /\b(?:429|rate|limit|quota|overloaded|capacity|busy|unavailable)\b/i.test(why);

/** How it ended, when it did not simply work. */
export function outcome(make: Make): { text: string; tone: "" | "bad" } | null {
  if (make.status === "done" || make.status === "working") return null;
  const kept = make.ready ? " The page is as it was before." : "";
  if (make.status === "stopped") return { text: `${make.note || "You stopped it."}${kept}`, tone: "" };
  if (make.status === "lost") return { text: `${make.note || "The computer stopped while this was being made."}${make.ready ? "" : " Try it again."}`, tone: "bad" };
  const why = make.note || "It did not work.";
  const busy = make.agent === "free" && freeIsFull(why);
  return { text: busy ? `The free AI is very busy right now, or this computer has used its share for today. Try again later, or use Claude Code or Codex with your own account.${kept}` : `It did not work out: ${why}${kept}`, tone: "bad" };
}

/** Whether what is online is the page as it is now. */
export type Online = "no" | "same" | "older";
export const onlineState = (page: Pick<MadePage, "print"> | undefined, print: string): Online => (!page ? "no" : page.print === print ? "same" : "older");

/** A change that asks for a repair, from what the page reported while it ran. */
export const repairFor = (error: string): string => `When the page runs, it reports this error: ${error}\nFind the cause and repair it. Check that nothing else in the script has the same mistake.`;
