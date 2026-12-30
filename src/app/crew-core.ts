/** The words on the Crew page, and what can be done next. Plain functions, so a test can run them. */
import type { CrewLane, CrewTask, CrewView } from "../lib/workbench/crew.ts";

export const isAtWork = (lane: Pick<CrewLane, "status">): boolean => lane.status === "working" || lane.status === "checking";

export type StepState = "done" | "now" | "next" | "off";
/** The way from a goal to a result, and where on it the crew is. `off` is a step that did not work out. */
export function steps(crew: CrewView): { label: string; state: StepState }[] {
  const [lead] = crew.lanes;
  const labels = ["Plan", "Build", "Join", ...(crew.check ? ["Check"] : [])];
  const checking = crew.check !== "" && (lead!.status === "checking" || crew.repairs > 0);
  const at = crew.phase === "plan" ? 0 : crew.phase === "build" ? 1 : crew.phase === "join" ? (checking ? 3 : 2) : labels.length;
  const failed = crew.phase === "done" && lead!.check?.ok === false;
  return labels.map((label, i) => ({
    label,
    state: failed && i === labels.length - 1 ? "off" : i < at ? "done" : i > at ? "next" : crew.going ? "now" : crew.ended === "ready" ? "next" : "off",
  }));
}

/** What is happening, or how it ended, in a line. */
export function says(crew: CrewView): string {
  const [lead] = crew.lanes, name = lead!.label;
  if (crew.picked !== null) return `The result is on ${crew.branch}${crew.pickedAs ? ` as commit ${crew.pickedAs}` : ""}.`;
  if (crew.going) {
    if (crew.setup) return "Setting up the free AI on this computer. This happens once and takes about half a minute.";
    if (crew.phase === "plan") return `${name} is reading the repo and splitting the goal.`;
    if (crew.phase === "build") {
      const parts = crew.lanes.filter((lane) => crew.tasks.some((task) => task.n === lane.n)), built = parts.filter((lane) => lane.status === "done").length;
      return built === 0 ? "The parts are being built, all at the same time." : `${built} of ${parts.length} parts are built.`;
    }
    if (lead!.status === "checking") return "Running your check on the joined result.";
    return crew.repairs > 0 ? `The check failed. ${name} is repairing it.` : `${name} is joining the parts.`;
  }
  switch (crew.ended) {
    case "ready": return "The plan is ready. Nobody starts before you say so.";
    case "stopped": return "You stopped it. What was done so far is kept.";
    case "done":
      if (!lead!.commit) return "Done. Nothing was changed.";
      if (!lead!.check) return "Done. Look it over, then bring it in.";
      return lead!.check.ok ? "Done, and your check passed." : "Done, but your check still fails.";
    default: return crew.note || "It ended before it was done.";
  }
}

/** The one thing to press next, when nobody is at work and there is something left to do. */
export function next(crew: CrewView): { label: string; busy: string } | null {
  if (crew.going || crew.picked !== null) return null;
  if (crew.ended === "ready") return { label: "Start the work", busy: "Starting…" };
  if (crew.ended !== "done") return { label: "Go on", busy: "Starting…" };
  return crew.lanes[0]!.check?.ok === false ? { label: "Let the lead try again", busy: "Starting…" } : null;
}

/** The state of one of them in a few words, with how good or bad it is. */
export function standing(crew: CrewView, lane: CrewLane): { text: string; tone: "" | "good" | "bad" | "live" } {
  if (lane.n === 1) {
    if (lane.status === "checking") return { text: "Checking", tone: "live" };
    if (lane.status === "working") return { text: crew.phase === "plan" ? "Planning" : crew.repairs > 0 ? "Repairing" : "Joining", tone: "live" };
    if (crew.going) return { text: crew.setup || crew.phase === "plan" ? "Getting ready" : "Waiting for the others", tone: "" };
    if (crew.ended === "ready") return { text: "Plan ready", tone: "good" };
    if (crew.ended === "done") return !lane.commit ? { text: "No changes", tone: "" } : !lane.check ? { text: "Done", tone: "good" } : lane.check.old ? { text: "Changed since the check", tone: "" } : lane.check.ok ? { text: "Check passed", tone: "good" } : { text: "Check failed", tone: "bad" };
    if (crew.ended === "stopped") return { text: "Stopped", tone: "" };
    return crew.phase === "build" ? { text: "Waiting for the others", tone: "" } : { text: "Did not finish", tone: "bad" };
  }
  if (lane.status === "idle") return crew.tasks.length === 0 ? { text: crew.phase === "plan" ? "Waiting for the plan" : "Not needed", tone: "" } : partOf(crew, lane) ? { text: "Not started", tone: "" } : { text: "Not needed", tone: "" };
  switch (lane.status) {
    case "done": return lane.commit ? { text: "Built", tone: "good" } : { text: "No changes", tone: "" };
    case "failed": return { text: "Did not finish", tone: "bad" };
    case "stopped": return { text: "Stopped", tone: "" };
    case "lost": return { text: "Cut off", tone: "bad" };
    default: return { text: "Building", tone: "live" };
  }
}

export const partOf = (crew: CrewView, lane: Pick<CrewLane, "n">): CrewTask | undefined => crew.tasks.find((task) => task.n === lane.n);

/** Which way the work goes between the lead and one helper: down to it, back up from it, there already, or not at all. */
export function flow(crew: CrewView, lane: CrewLane): "none" | "down" | "up" | "done" {
  if (crew.phase === "plan" || !partOf(crew, lane)) return "none";
  if (crew.phase === "build") return isAtWork(lane) ? "down" : lane.commit ? "done" : "none";
  if (!lane.commit) return "none";
  return crew.going && crew.phase === "join" && crew.lanes[0]!.status === "working" && crew.repairs === 0 ? "up" : "done";
}

/** What everyone cost together, as far as they say. Null when nobody does. */
export function totalCost(crew: CrewView): number | null {
  const known = crew.lanes.map((lane) => lane.costUsd).filter((usd): usd is number => typeof usd === "number" && usd > 0);
  return known.length === 0 ? null : known.reduce((a, b) => a + b, 0);
}
