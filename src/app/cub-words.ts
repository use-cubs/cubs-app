/** Words around a cub (Raise a Cub), for the server and the browser: what its foods are, how it grows, and what it is doing. */
import type { CubState, Held } from "../lib/raise/raise.ts";
import type { Step } from "../lib/raise/pass.ts";
import type { Age } from "./cub-figure.ts";
import type { Food } from "./cub-room.ts";

/** What it feels like making after each food. The instructions that go with them are in src/lib/raise/words.ts. */
export const FOODS: Record<Food, { name: string; makes: string; short: string }> = {
  berries: { name: "Berries", makes: "a game", short: "Game" },
  honey: { name: "Honey", makes: "something to look at", short: "Picture" },
  fish: { name: "Fish", makes: "something useful", short: "Tool" },
  mushroom: { name: "Mushroom", makes: "a surprise", short: "Surprise" },
};

export const NATURES = { curious: "Curious", playful: "Playful", dreamy: "Dreamy", handy: "Handy", cheeky: "Cheeky", gentle: "Gentle" } as const;
export type Nature = keyof typeof NATURES;
export const isNature = (value: unknown): value is Nature => typeof value === "string" && Object.hasOwn(NATURES, value);

/** How old it is follows from what it has made. */
export const AGES: readonly { name: string; from: number }[] = [{ name: "Newborn", from: 0 }, { name: "Cub", from: 3 }, { name: "Young bear", from: 10 }, { name: "Bear", from: 30 }, { name: "Old bear", from: 100 }];
export const ageOf = (made: number): Age => Math.max(0, AGES.findLastIndex((age) => made >= age.from)) as Age;

const things = (made: number): string => `${made.toLocaleString("en-US")} ${made === 1 ? "thing" : "things"}`;
/** "A curious cub that has made 12 things and loves the sea" */
export const intro = ({ nature, made, loves }: { nature: Nature; made: number; loves: string }): string =>
  `A ${nature} ${AGES[ageOf(made)]!.name.toLowerCase()} that has made ${made === 0 ? "nothing yet" : things(made)}${loves ? ` and loves ${loves}` : ""}`;

/** A time on the reader's own clock. It is never more than a day away. */
export const atTime = (ms: number): string => `${new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${new Date(ms).getDate() === new Date().getDate() ? "" : " tomorrow"}`;

export type Mood = "asleep" | "making" | "idle";
/** Which way the cub is drawn (src/styles/cub.css). */
export const moodOf = (state: CubState): Mood => (state.is === "making" ? "making" : state.is === "asleep" || state.is === "held" ? "asleep" : "idle");

/** What it is doing. `clock` says a time as the reader's own clock does, and is null where nobody knows which clock that is. */
export function doing(name: string, state: CubState, step: Step | null, clock: ((ms: number) => string) | null): string {
  const at = (ms: number | null, before: string): string => (ms !== null && clock ? `${before} ${clock(ms)}` : "");
  if (state.is === "making") {
    if (step === "checking") return `${name} is looking over what it made`;
    if (step === "repairing") return `${name} is repairing what it made`;
    if (state.better) return step === "writing" ? `${name} is making something it made before better` : `${name} is looking at something it made before`;
    return `${name} is ${step === "writing" ? "making" : "thinking up"} ${FOODS[state.food].makes}`;
  }
  if (state.is === "soon") return `${name} is about to eat`;
  if (state.is === "resting") return `${name} is resting${at(state.until, " and makes the next thing at")}`;
  if (state.is === "asleep") return state.until === null ? `${name} is asleep until somebody feeds it` : `${name} is asleep. Nothing is left to eat${at(state.until, ", and it finds something at")}`;
  return { ...ELSEWHERE(name), day: `${name} has made enough for today${at(state.until, " and goes on at")}` }[state.why] ?? `${name} cannot work right now`;
}
const ELSEWHERE = (name: string): Partial<Record<Held, string>> => ({ off: `${name} is asleep while its computer is off`, home: `${name} is between two homes right now`, room: `${name} is waiting for its computer to start` });

/** The same for whoever raises it, with what to do about it. */
export const inTheWay = (name: string, why: Exclude<Held, "">, thinksWith: string): string => ({
  off: `This computer is off, and ${name} may not turn it on. Start it, or let ${name} do that in its settings.`,
  credit: `There is not enough credit to turn its computer on. Add some, or wait until somebody feeds ${name}: half of that becomes credit.`,
  home: `The computer ${name} lived on is gone. Let it move to this one.`,
  day: `${name} has made as many things in 24 hours as you allow. You can change that in its settings.`,
  agent: `${thinksWith} is not installed or not signed in on its computer. Set it up there, or let ${name} think with the free AI.`,
  disk: `The disk of its computer is nearly full. Make some room there first.`,
  room: `There was no room to start its computer just now. ${name} tries again in a few minutes.`,
  limit: `The daily limit you set for its computer is reached. It goes on tomorrow.`,
  busy: `${name} is about to start.`,
  trouble: `${name} tried several times and finished nothing. It tries again by itself, a little later every time.`,
})[why];
