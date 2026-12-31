/**
 * How a cub looks (Raise a Cub, src/lib/raise/): the Cubs logo with ears and a face.
 *
 * Everything about a cub's looks follows from one number, its seed, so the same cub is drawn the same way in the app, on its page,
 * in a link's preview and in a mail, and nothing about it has to be stored. Only strings here: the server draws with it too.
 */

/** How grown up it is, by what it has made (stageOf in src/lib/raise/words.ts). */
export type Age = 0 | 1 | 2 | 3 | 4;

const COATS = [
  { name: "honey", fur: "#e8b46b", ear: "#a8622c" },
  { name: "cocoa", fur: "#a8744f", ear: "#e3b48d" },
  { name: "rust", fur: "#d9774d", ear: "#7d3420" },
  { name: "moss", fur: "#8fbf7f", ear: "#3f6b3e" },
  { name: "sky", fur: "#8fb0ee", ear: "#3d5796" },
  { name: "plum", fur: "#b694dc", ear: "#614089" },
  { name: "rose", fur: "#ec9ba4", ear: "#a1455a" },
  { name: "snow", fur: "#eeeae2", ear: "#c39a8c" },
  { name: "night", fur: "#62626f", ear: "#b9b6cc" },
  { name: "mint", fur: "#7cc8b4", ear: "#2b7565" },
  { name: "sand", fur: "#d6c39c", ear: "#8a7146" },
  { name: "coral", fur: "#f0906f", ear: "#9b3f2c" },
] as const;
const MARKS = ["none", "blaze", "patch", "socks", "spots", "star", "cap"] as const;
const EARS = ["round", "small", "wide"] as const;
const EYES = ["round", "tall", "wide", "soft"] as const;

export interface Looks { coat: (typeof COATS)[number]; mark: (typeof MARKS)[number]; ears: (typeof EARS)[number]; eyes: (typeof EYES)[number]; cheeks: boolean }

/** A small generator, so that neighbouring seeds look nothing alike. */
export function dice(seed: number): () => number {
  let at = seed >>> 0;
  return () => { at = (at + 0x6d2b79f5) >>> 0; let t = at; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = <T>(list: readonly T[], roll: number): T => list[Math.floor(roll * list.length)]!;
export const MAX_SEED = 2_147_483_647;
export function looksOf(seed: number): Looks {
  const roll = dice(seed);
  return { coat: pick(COATS, roll()), mark: pick(MARKS, roll()), ears: pick(EARS, roll()), eyes: pick(EYES, roll()), cheeks: roll() < 0.45 };
}

const part = (hex: string, at: number): number => Number.parseInt(hex.slice(at, at + 2), 16);
/** Between two colours, `share` of the second. */
export const mix = (a: string, b: string, share: number): string => `#${[1, 3, 5].map((at) => Math.round(part(a, at) + (part(b, at) - part(a, at)) * share).toString(16).padStart(2, "0")).join("")}`;

type Point = readonly [x: number, y: number, radius: number];
/** A shape with round corners, the way the logo has them. */
export function rounded(points: readonly Point[]): string {
  const n = points.length, one = (value: number): string => String(Math.round(value * 10) / 10);
  return `${points.map(([x, y, r], i) => {
    const [px, py] = points[(i + n - 1) % n]!, [nx, ny] = points[(i + 1) % n]!, a = Math.hypot(px - x, py - y), b = Math.hypot(nx - x, ny - y), ra = Math.min(r, a / 2), rb = Math.min(r, b / 2);
    return `${i === 0 ? "M" : "L"}${one(x + ((px - x) / a) * ra)} ${one(y + ((py - y) / a) * ra)}Q${one(x)} ${one(y)} ${one(x + ((nx - x) / b) * rb)} ${one(y + ((ny - y) / b) * rb)}`;
  }).join("")}Z`;
}

/* The three sides of the logo, on its own 750 by 787. */
const BODY = rounded([[375, 4, 80], [734, 200, 60], [734, 592, 70], [375, 786, 40], [16, 592, 70], [16, 200, 60]]);
const TOP = rounded([[375, -6, 78], [738, 190, 70], [375, 386, 84], [12, 190, 70]]);
const LEFT = rounded([[2, 231, 22], [356, 424, 150], [356, 794, 26], [2, 598, 74]]);
const RIGHT = rounded([[748, 231, 22], [394, 424, 150], [394, 794, 26], [748, 598, 74]]);

const EAR: Record<Looks["ears"], { r: number; x: number; y: number; flat: number }> = {
  round: { r: 92, x: 142, y: 92, flat: 1 },
  small: { r: 74, x: 160, y: 88, flat: 1 },
  wide: { r: 104, x: 128, y: 100, flat: 0.9 },
};
const EYE: Record<Looks["eyes"], { rx: number; ry: number; x: number; y: number }> = {
  round: { rx: 31, ry: 36, x: 205, y: 482 },
  tall: { rx: 25, ry: 44, x: 212, y: 478 },
  wide: { rx: 35, ry: 40, x: 190, y: 486 },
  soft: { rx: 28, ry: 32, x: 216, y: 492 },
};
const INK = "#1c1714";

const ears = ({ ears: kind, coat }: Looks, age: Age): string => {
  const { r, x, y, flat } = EAR[kind], size = r * [0.72, 0.9, 1, 1.08, 1.08][age]!, dark = mix(coat.fur, "#000000", 0.18);
  const one = (side: 1 | -1): string => {
    const cx = side === 1 ? x : 750 - x;
    return `<g class="cf-ear cf-ear--${side === 1 ? "l" : "r"}"><ellipse cx="${cx}" cy="${y}" rx="${size}" ry="${size * flat}" fill="${dark}"/><ellipse cx="${cx}" cy="${y + 6}" rx="${size * 0.56}" ry="${size * 0.56 * flat}" fill="${coat.ear}"/></g>`;
  };
  return one(1) + one(-1);
};

/** What is drawn on its fur. Each stays inside the side it is on. One page can show many cubs, so what a drawing refers to has the seed in its name. */
const marks = ({ mark, coat }: Looks, seed: number): string => {
  const light = coat.name === "snow" ? mix(coat.fur, coat.ear, 0.45) : mix(coat.fur, "#fffaf0", 0.62), dark = mix(coat.fur, coat.ear, 0.55);
  switch (mark) {
    case "blaze": return `<path d="M375 200Q440 300 420 372L375 388L330 372Q310 300 375 200Z" fill="${light}"/>`;
    case "patch": return `<clipPath id="cf-l${seed}"><path d="${LEFT}"/></clipPath><g clip-path="url(#cf-l${seed})"><ellipse cx="196" cy="480" rx="112" ry="128" transform="rotate(16 196 480)" fill="${dark}"/></g>`;
    case "socks": return `<clipPath id="cf-l${seed}"><path d="${LEFT}"/></clipPath><clipPath id="cf-r${seed}"><path d="${RIGHT}"/></clipPath><g clip-path="url(#cf-l${seed})"><path d="M-20 520L375 738V820H-20Z" fill="${light}"/></g><g clip-path="url(#cf-r${seed})"><path d="M770 520L375 738V820H770Z" fill="${mix(light, "#000000", 0.12)}"/></g>`;
    case "spots": return `<g fill="${dark}"><ellipse cx="250" cy="176" rx="46" ry="25"/><ellipse cx="388" cy="98" rx="34" ry="18"/><ellipse cx="478" cy="218" rx="52" ry="28"/><ellipse cx="352" cy="286" rx="30" ry="16"/></g>`;
    case "star": return `<path transform="matrix(1 .54 -1 .54 375 190)" d="M0-92L20-20L92 0L20 20L0 92L-20 20L-92 0L-20-20Z" fill="${light}"/>`;
    case "cap": return `<path d="${TOP}" fill="${dark}"/>`;
    default: return "";
  }
};

const eyes = ({ eyes: kind }: Looks, age: Age): string => {
  const { rx, ry, x, y } = EYE[kind], size = [1.22, 1.08, 1, 0.94, 0.9][age]!;
  const one = (side: 1 | -1): string => {
    const cx = side === 1 ? x : 750 - x, slope = side * 0.3;
    return `<g class="cf-eye" transform="matrix(1 ${slope} 0 1 0 ${-slope * cx})"><ellipse class="cf-open" cx="${cx}" cy="${y}" rx="${rx * size}" ry="${ry * size}" fill="${INK}"/><circle class="cf-open" cx="${cx - 9}" cy="${y - ry * size * 0.4}" r="${9 * size}" fill="#fff"/>` +
      `<path class="cf-shut" d="M${cx - 36} ${y + 2}Q${cx} ${y + 36} ${cx + 36} ${y + 2}" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round"/>` +
      `<path class="cf-glad" d="M${cx - 34} ${y + 14}Q${cx} ${y - 34} ${cx + 34} ${y + 14}" fill="none" stroke="${INK}" stroke-width="15" stroke-linecap="round"/></g>`;
  };
  return `<g class="cf-eyes">${one(1)}${one(-1)}</g>`;
};

/** What comes with the years: a scarf, then brows, then glasses. */
const worn = ({ coat }: Looks, age: Age): string => {
  const cloth = coat.name === "rust" || coat.name === "coral" || coat.name === "rose" ? "#3f6f8f" : "#d2553f", deep = mix(cloth, "#000000", 0.24);
  const scarf = `<path d="${rounded([[-10, 618, 30], [356, 820, 10], [356, 880, 20], [-10, 676, 30]])}" transform="translate(0 -86)" fill="${cloth}"/><path d="${rounded([[760, 618, 30], [394, 820, 10], [394, 880, 20], [760, 676, 30]])}" transform="translate(0 -86)" fill="${deep}"/><path d="${rounded([[334, 742, 16], [416, 742, 16], [416, 812, 16], [334, 812, 16]])}" fill="${mix(cloth, "#ffffff", 0.14)}"/>`;
  const brow = (side: 1 | -1): string => `<path d="M${375 - side * 214} 424Q${375 - side * 176} 398 ${375 - side * 132} 424" fill="none" stroke="${mix(coat.fur, "#fffaf0", 0.75)}" stroke-width="20" stroke-linecap="round"/>`;
  return `${age >= 3 ? scarf : ""}${age >= 4 ? brow(1) + brow(-1) : ""}`;
};

/**
 * One cub, as the inside of an <svg viewBox="-20 -40 790 850">. Whoever shows it decides with a class on a parent what it does:
 * `is-asleep` shuts its eyes and `is-glad` makes them smile (cub.css).
 */
export function cubFigure(seed: number, age: Age): string {
  const looks = looksOf(seed), { fur, ear } = looks.coat, muzzle = looks.coat.name === "snow" ? "#fffdf8" : mix(fur, "#fff6e6", 0.66);
  return ears(looks, age) +
    /* The gap between the sides is dark on any background, because it draws the bridge of the nose. */
    `<path d="${BODY}" fill="${mix(fur, "#120e0b", 0.8)}"/><path d="${TOP}" fill="${mix(fur, "#ffffff", 0.2)}"/><path d="${LEFT}" fill="${fur}"/><path d="${RIGHT}" fill="${mix(fur, "#000000", 0.16)}"/>` +
    marks(looks, seed) +
    `<g class="cf-face">${looks.cheeks ? `<ellipse cx="128" cy="560" rx="40" ry="25" transform="rotate(28 128 560)" fill="${mix(fur, "#ff6f61", 0.45)}"/><ellipse cx="622" cy="560" rx="40" ry="25" transform="rotate(-28 622 560)" fill="${mix(fur, "#ff6f61", 0.5)}"/>` : ""}` +
    `<path d="M375 498C452 498 498 548 498 606C498 672 440 706 375 706C310 706 252 672 252 606C252 548 298 498 375 498Z" fill="${muzzle}"/>` +
    eyes(looks, age) +
    `<path d="M375 588C346 588 326 566 326 549C326 532 348 526 375 526C402 526 424 532 424 549C424 566 404 588 375 588Z" fill="${INK}"/><ellipse cx="360" cy="541" rx="13" ry="6" fill="#fff" opacity=".5"/>` +
    `<path class="cf-mouth" d="M375 588V620M330 622Q346 650 375 622Q404 650 420 622" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<ellipse class="cf-yum" cx="375" cy="636" rx="26" ry="22" fill="${mix(ear, "#7a1f1f", 0.5)}"/></g>` +
    worn(looks, age);
}

/** The whole picture, for places that show nothing else. `label` names it for a screen reader; without one it is decoration. */
export const cubSvg = (seed: number, age: Age, label = ""): string =>
  `<svg class="cf" viewBox="-20 -40 790 850" xmlns="http://www.w3.org/2000/svg" ${label ? `role="img" aria-label="${label.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}"` : 'aria-hidden="true"'}>${cubFigure(seed, age)}</svg>`;
