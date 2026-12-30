/** What the Point page says, and where it puts the note. Nothing here touches the page, so it is tested without a browser. */
import { freeIsFull, NAME } from "./make-core.ts";
import { STEP } from "./race-core.ts";
import { plural } from "./wb-core.ts";
import type { PointAgent, PointChange, Written } from "../lib/workbench/point.ts";

export interface Box { left: number; top: number; width: number; height: number }

/** A file the way people talk about it: its name and the line. */
export const fileLabel = (where: readonly Written[]): string => {
  const first = where[0];
  return first ? `${first.file.split("/").at(-1)}${first.line ? `:${first.line}` : ""}` : "";
};
const cut = (text: string, most: number): string => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);

/** What was asked, on one line. */
export function headline(change: Pick<PointChange, "kind" | "notes">): string {
  if (change.kind === "fix") return "Fix the error on the page";
  if (change.kind === "words") return `“${cut(change.notes[0]!.from ?? "", 60)}” is now “${cut(change.notes[0]!.text, 60)}”`;
  return cut(change.notes.map((note) => note.text.replace(/\s+/g, " ")).join(" · "), 160);
}

/** What is happening now, for the line under the site. */
export function stageWords(change: Pick<PointChange, "stage" | "feed" | "agent">): string {
  const who = change.agent ? NAME[change.agent] : "Cubs";
  if (change.stage === "setup") return "Setting up the free AI on this computer. This happens once and takes about half a minute.";
  if (change.stage === "checking") return "Looking whether the page still works";
  if (change.stage === "fixing") return "Found an error in it, and repairing it";
  const step = change.feed.at(-1);
  if (!step) return `${who} is reading your code`;
  return cut(`${step.kind === "say" ? "" : `${STEP[step.kind] ?? "Working on"} `}${step.text}`, 140);
}

/** How it ended. */
export function outcome(change: Pick<PointChange, "status" | "kind" | "note" | "summary" | "files" | "agent" | "undone" | "notes">): { text: string; tone: "" | "good" | "bad" } {
  const { status, files, note } = change;
  if (change.undone) return { text: "Taken back.", tone: "" };
  if (change.kind === "words") return { text: `Changed in ${fileLabel(change.notes[0]!.where)}.`, tone: "good" };
  const there = files > 0 ? " What it changed is still there: keep it, or undo it." : " Nothing was changed.";
  if (status === "done") return { text: change.summary ? cut(change.summary.replace(/[*_`#]+/g, "").replace(/\s+/g, " ").trim(), 220) : "Done.", tone: "good" };
  if (status === "stopped") return { text: (note || "You stopped it.") + there, tone: "" };
  if (status === "lost") return { text: (note || "The computer stopped while this was going on.") + there, tone: "bad" };
  if (change.agent === "free" && files === 0 && freeIsFull(note)) return { text: "The free AI is very busy right now, or this computer has used its share for today. Try again later, or use Claude Code or Codex with your own account.", tone: "bad" };
  if (note === "It changed nothing." && change.summary) return { text: `Nothing was changed: ${cut(change.summary.replace(/\s+/g, " "), 220)}`, tone: "bad" };
  return { text: (note || "It did not work.") + (files > 0 || note !== "It changed nothing." ? there : ""), tone: "bad" };
}

/** `3 files, +12 −4`. */
export const lines = (change: Pick<PointChange, "files" | "added" | "removed" | "undone">): string => (change.files === 0 || change.undone ? "" : `${plural(change.files, "file")}, +${change.added} −${change.removed}`);

/** Who makes the change when nobody was chosen yet: an account that is signed in here, else the free AI. */
export const firstAgent = (agents: Record<"claude" | "codex", { installed: boolean; signedIn: boolean }> | null): PointAgent => (agents?.claude.signedIn ? "claude" : agents?.codex.signedIn ? "codex" : "free");

/**
 * Where a note of `size` goes next to a part, inside `room`: beside it where there is space, else under or over it, else in the
 * corner where it covers the least of it. Never over the edge.
 */
export function beside(part: Box, size: { width: number; height: number }, room: { width: number; height: number }, gap = 14): { left: number; top: number } {
  const inside = (value: number, most: number) => Math.max(8, Math.min(value, most - 8));
  const top = inside(part.top + Math.min(0, part.height / 2 - 40), room.height - size.height), left = inside(part.left, room.width - size.width);
  if (part.left + part.width + gap + size.width <= room.width - 8) return { left: Math.max(8, part.left + part.width + gap), top };
  if (part.left - gap - size.width >= 8) return { left: part.left - gap - size.width, top };
  if (part.top + part.height + gap + size.height <= room.height - 8) return { left, top: Math.max(8, part.top + part.height + gap) };
  if (part.top - gap - size.height >= 8) return { left, top: part.top - gap - size.height };
  return { left: inside(room.width, room.width - size.width), top: part.top + part.height / 2 > room.height / 2 ? 8 : inside(room.height, room.height - size.height) };
}

/** How large the site is drawn: a laptop's width made to fit, or a phone's in the middle. */
export function fit(room: { width: number; height: number }, phone: boolean): { width: number; height: number; zoom: number } {
  if (phone) {
    const zoom = Math.min(1, (room.width - 24) / 390, Math.max(0.5, (room.height - 24) / 700)), height = Math.min(844, (room.height - 24) / zoom);
    return { width: 390, height: Math.round(height), zoom };
  }
  const width = Math.max(1280, room.width), zoom = room.width / width;
  return { width, height: Math.ceil(room.height / zoom), zoom };
}

/** An address inside the site from what somebody typed or pasted. */
export function pathFrom(typed: string): string {
  const text = typed.trim();
  let path = text;
  try { const url = new URL(text); if (/^https?:$/.test(url.protocol)) path = url.pathname + url.search; } catch { /* a path already */ }
  path = `/${path.replace(/^\/+/, "")}`;
  return /^\/[\x21-\x7e]*$/.test(path) ? path : encodeURI(path);
}
