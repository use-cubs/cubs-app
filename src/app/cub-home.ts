/** A cub in its room (cub-room.ts) that lives: it looks at the pointer, eats, works, sleeps, and likes to be petted. Its looks are in src/styles/cub.css. */
import type { Age } from "./cub-figure.ts";
import { cubRoom, hungOf, type Food } from "./cub-room.ts";
import { moodOf } from "./cub-words.ts";
import type { CubState } from "../lib/raise/raise.ts";

export interface AtHome { seed: number; age: Age; made: number; state: CubState; pantry: Partial<Record<Food, number>>; things: readonly { path: string; title: string; cover: string | null }[] }

/** What it eats next, as far as anyone can tell from outside. While it eats, that. */
export const bowlOf = ({ state, pantry }: Pick<AtHome, "state" | "pantry">): Food | null => (Object.entries(pantry) as [Food, number][]).find(([, many]) => many > 0)?.[0] ?? (state.is === "making" ? state.food : null);

export class CubHome {
  private readonly box: HTMLElement;
  private readonly room: SVGSVGElement;
  private now: AtHome;
  private drawn = "";
  /** Something it does for a moment, over what it is doing. */
  private moment: { is: "is-eating" | "is-glad"; food: Food | null } | null = null;
  private timer = 0;

  /** `box` holds an <svg class="room">, as the server drew it. */
  constructor(box: HTMLElement, now: AtHome) {
    this.box = box;
    this.room = box.querySelector<SVGSVGElement>("svg.room")!;
    this.now = now;
    this.draw();
    addEventListener("pointermove", (event) => { if (event.pointerType === "mouse") this.look(event.clientX, event.clientY); }, { passive: true });
    this.room.addEventListener("click", (event) => { if ((event.target as Element).closest(".cr-cub")) this.glad(1800); });
    setInterval(() => this.light(), 60_000);
  }

  show(next: AtHome): void {
    const was = this.now;
    this.now = next;
    /* Another cub in the same room has not eaten or finished anything just now. */
    if (next.seed !== was.seed) { clearTimeout(this.timer); this.moment = null; }
    else if (next.state.is === "making" && was.state.is !== "making") this.act("is-eating", 2600, next.state.food);
    else if (was.state.is === "making" && next.made > was.made) this.glad(4500);
    this.draw();
  }

  glad(ms: number): void { this.act("is-glad", ms, null); }

  private act(is: "is-eating" | "is-glad", ms: number, food: Food | null): void {
    clearTimeout(this.timer);
    this.moment = { is, food };
    this.timer = window.setTimeout(() => { this.moment = null; this.draw(); }, ms);
    this.draw();
  }

  private draw(): void {
    const { seed, age, made, state, things } = this.now, bowl = this.moment?.food ?? bowlOf(this.now), key = JSON.stringify([seed, age, made, bowl, things.slice(0, 8).map((thing) => thing.cover)]);
    if (key !== this.drawn) {
      this.drawn = key;
      this.room.innerHTML = cubRoom({ seed, age, made, hung: hungOf(things), bowl });
    }
    const mood = this.moment?.is ?? `is-${moodOf(state)}`;
    for (const one of ["is-asleep", "is-making", "is-idle", "is-eating", "is-glad"]) this.box.classList.toggle(one, one === mood);
    this.light();
  }

  /** Outside its window it is as late as it is here. */
  private light(): void {
    const hour = new Date().getHours();
    this.box.classList.toggle("is-night", hour < 7 || hour >= 19);
  }

  private look(x: number, y: number): void {
    const box = this.room.getBoundingClientRect(), far = (value: number): number => Math.max(-1, Math.min(1, value));
    this.box.style.setProperty("--eye-x", `${(far((x - box.left - box.width / 2) / 420) * 26).toFixed(1)}px`);
    this.box.style.setProperty("--eye-y", `${(far((y - box.top - box.height * 0.78) / 420) * 16).toFixed(1)}px`);
  }
}
