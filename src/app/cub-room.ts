/**
 * Where a cub lives: the Cubs logo seen from the inside, two walls and a floor. What it has made hangs on the walls, and the room
 * fills up as it grows. Strings only, like cub-figure.ts, so the server draws the room and the page only changes classes on it.
 */
import { cubFigure, looksOf, mix, rounded, type Age } from "./cub-figure.ts";

export const FOOD_IDS = ["berries", "honey", "fish", "mushroom"] as const;
export type Food = (typeof FOOD_IDS)[number];

/** Each food on a 64 by 64 square, standing on its lower edge. */
export const FOOD_ART: Record<Food, string> = {
  berries: `<path d="M33 20C31 11 37 5 46 5C46 14 41 20 33 20Z" fill="#6fae62"/><path d="M31 21C30 14 25 9 17 9C17 16 22 21 31 21Z" fill="#4f8e4a"/><circle cx="20" cy="35" r="12" fill="#d5485a"/><circle cx="44" cy="34" r="12" fill="#c23a50"/><circle cx="32" cy="49" r="13" fill="#e35c6a"/><circle cx="16" cy="31" r="3" fill="#ffd9d9"/><circle cx="28" cy="44" r="3.4" fill="#ffd9d9"/><circle cx="40" cy="30" r="3" fill="#ffc7cb"/>`,
  honey: `<path d="M16 22H48C54 28 56 36 54 46C52 57 45 62 32 62C19 62 12 57 10 46C8 36 10 28 16 22Z" fill="#e9a13b"/><path d="M12 40C20 45 26 34 34 40C42 46 47 36 55 41C55 54 47 62 32 62C17 62 11 53 12 40Z" fill="#f6bf55"/><rect x="14" y="12" width="36" height="11" rx="5" fill="#b9793a"/><rect x="18" y="4" width="28" height="9" rx="4.5" fill="#d79a55"/><path d="M18 30C17 35 17 38 18 42" stroke="#ffe3a4" stroke-width="4" stroke-linecap="round" fill="none"/>`,
  fish: `<path d="M44 34L60 20C62 30 62 40 60 50Z" fill="#3f7f9d"/><path d="M4 36C12 20 34 17 48 35C34 53 12 51 4 36Z" fill="#6bb3cf"/><path d="M4 36C14 46 34 46 48 35C34 53 12 51 4 36Z" fill="#4f98b8"/><path d="M26 22C30 14 38 14 40 26Z" fill="#3f7f9d"/><circle cx="15" cy="33" r="3.4" fill="#142a35"/><path d="M24 29C28 33 28 39 24 43" stroke="#bfe3f0" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  mushroom: `<path d="M24 36H40C39 46 41 54 44 60H20C23 54 25 46 24 36Z" fill="#efe3cf"/><path d="M5 37C5 19 17 7 32 7C47 7 59 19 59 37C59 42 5 42 5 37Z" fill="#a65fd0"/><ellipse cx="22" cy="23" rx="6" ry="5" fill="#f3e3ff"/><ellipse cx="41" cy="18" rx="4.5" ry="3.6" fill="#f3e3ff"/><ellipse cx="46" cy="31" rx="5" ry="3.8" fill="#f3e3ff"/><path d="M8 38C20 42 44 42 56 38" stroke="#7d3fa6" stroke-width="3" stroke-linecap="round" fill="none"/>`,
};
export const foodSvg = (food: Food): string => `<svg class="food" viewBox="0 0 64 64" aria-hidden="true">${FOOD_ART[food]}</svg>`;

/** Something on the wall: where it leads, and its cover. */
export interface Hung { href: string; title: string; cover: string }

const S = 460, UP = 0.5, OUT = 0.866;
/* The walls and the floor meet in the middle of the back, at (500, 560). */
const at = (a: number, b: number, up = 0): string => `${(500 + OUT * (a - b)).toFixed(1)} ${(560 + UP * (a + b) - up).toFixed(1)}`;
const flat = (points: readonly (readonly [number, number, number])[]): string => `M${points.map(([a, b, up]) => at(a, b, up)).join("L")}Z`;
/** A box standing on the floor: its near corner is at a + w, b + d. */
const box = (a: number, b: number, w: number, d: number, h: number, color: string, up = 0): string =>
  `<path d="${flat([[a, b, up + h], [a + w, b, up + h], [a + w, b + d, up + h], [a, b + d, up + h]])}" fill="${mix(color, "#ffffff", 0.16)}"/><path d="${flat([[a, b + d, up + h], [a + w, b + d, up + h], [a + w, b + d, up], [a, b + d, up]])}" fill="${color}"/><path d="${flat([[a + w, b, up + h], [a + w, b + d, up + h], [a + w, b + d, up], [a + w, b, up]])}" fill="${mix(color, "#000000", 0.22)}"/>`;

const LEFT_WALL = "matrix(.866 -.5 0 1 101.6 330)", RIGHT_WALL = "matrix(.866 .5 0 1 500 100)", FLOOR = "matrix(.866 .5 -.866 .5 500 560)";
/** Where pictures hang, in the wall's own measure (460 by 460), the newest first. */
const PLACES: readonly { wall: "l" | "r"; x: number; y: number; w: number }[] = [
  { wall: "r", x: 46, y: 62, w: 178 }, { wall: "l", x: 232, y: 56, w: 178 }, { wall: "l", x: 56, y: 84, w: 142 },
  { wall: "l", x: 244, y: 204, w: 142 }, { wall: "r", x: 62, y: 214, w: 142 }, { wall: "l", x: 72, y: 214, w: 138 },
];

/** What hangs there: the newest things that have a picture. */
export const hungOf = (things: readonly { path: string; title: string; cover: string | null }[]): Hung[] =>
  things.flatMap(({ path, title, cover }) => (cover ? [{ href: path, title, cover }] : [])).slice(0, PLACES.length);

/** `bowl`: what it eats next, if there is anything. */
export interface Room { seed: number; age: Age; made: number; hung: readonly Hung[]; bowl?: Food | null }

/** From what it has made: the room of a newborn is empty. */
export const ROOM_THINGS = [[1, "a rug"], [2, "a lamp"], [4, "a plant"], [7, "books"], [12, "a telescope"], [20, "a stove"]] as const;

const escape = (text: string): string => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function cubRoom({ seed, age, made, hung, bowl: next = null }: Room): string {
  const { fur, ear } = looksOf(seed).coat, wall = mix("#2a2624", fur, 0.2), other = mix("#221f1d", fur, 0.15), wood = mix("#5b4636", fur, 0.12), dark = mix("#14110f", fur, 0.06);
  const has = (index: number): boolean => made >= ROOM_THINGS[index]![0];
  const frames = PLACES.map((place, i) => {
    const thing = hung[i], h = Math.round((place.w * 2) / 3), frame = `<rect x="${place.x - 7}" y="${place.y - 7}" width="${place.w + 14}" height="${h + 14}" rx="6" fill="${mix(wood, "#ffffff", 0.14)}"/><rect x="${place.x - 1}" y="${place.y - 1}" width="${place.w + 2}" height="${h + 2}" rx="2" fill="#191614"/>`;
    return thing
      ? `<a class="cr-hung" href="${escape(thing.href)}" aria-label="${escape(thing.title)}" transform="${place.wall === "l" ? LEFT_WALL : RIGHT_WALL}">${frame}<image href="${escape(thing.cover)}" x="${place.x}" y="${place.y}" width="${place.w}" height="${h}" preserveAspectRatio="xMidYMid slice"/></a>`
      : "";
  }).join("");
  const boards = Array.from({ length: 5 }, (_, i) => `<path d="M0 ${92 * (i + 1)}H460" stroke="#000" stroke-opacity=".16" stroke-width="3"/>`).join("");
  const window_ = `<g transform="${RIGHT_WALL}"><rect x="276" y="60" width="138" height="168" rx="12" fill="${mix(wood, "#ffffff", 0.18)}"/><rect class="cr-sky" x="286" y="70" width="118" height="148" rx="5"/><g class="cr-stars" fill="#fff"><circle cx="306" cy="96" r="2.6"/><circle cx="340" cy="84" r="2"/><circle cx="386" cy="110" r="2.6"/><circle cx="322" cy="132" r="1.8"/><circle cx="374" cy="88" r="1.8"/></g><circle class="cr-moon" cx="372" cy="118" r="17"/><path d="M286 186Q316 160 346 184T404 176V213Q404 218 399 218H291Q286 218 286 213Z" fill="#26352b" opacity=".9"/><path d="M345 70V218M286 144H404" stroke="${mix(wood, "#ffffff", 0.18)}" stroke-width="7"/></g>`;
  const rug = has(0) ? `<g transform="${FLOOR}"><ellipse cx="248" cy="248" rx="176" ry="176" fill="${mix(ear, "#2a2420", 0.34)}"/><ellipse cx="248" cy="248" rx="138" ry="138" fill="none" stroke="${mix(fur, "#2a2420", 0.2)}" stroke-width="13" stroke-dasharray="26 15"/></g>` : "";
  const lamp = has(1) ? `<g class="cr-lamp"><ellipse class="cr-glow" cx="222" cy="610" rx="300" ry="270" fill="url(#cr-warm${seed})"/><path d="M${at(34, 356)}L${at(34, 356, 96)}" stroke="#3b322b" stroke-width="9" stroke-linecap="round"/><ellipse cx="${at(34, 356).split(" ")[0]}" cy="${at(34, 356).split(" ")[1]}" rx="30" ry="15" fill="#3b322b"/><path d="M186 628L206 570H242L262 628Q224 644 186 628Z" class="cr-shade"/></g>` : "";
  const plant = has(2) ? `<g>${box(394, 30, 44, 44, 40, "#b06a4a")}<g fill="none" stroke="#5e9458" stroke-width="12" stroke-linecap="round"><path d="M838 740Q842 690 818 664"/><path d="M838 740Q838 676 846 640"/><path d="M838 740Q852 700 878 684"/></g><g fill="#74ad6a"><ellipse cx="813" cy="655" rx="21" ry="12" transform="rotate(38 813 655)"/><ellipse cx="848" cy="628" rx="21" ry="12" transform="rotate(-84 848 628)"/><ellipse cx="884" cy="678" rx="21" ry="12" transform="rotate(-28 884 678)"/></g></g>` : "";
  const books = has(3) ? `<g>${box(20, 226, 60, 62, 16, "#4f7da3")}${box(25, 230, 54, 54, 14, "#d2a04a", 16)}${box(22, 228, 56, 58, 15, "#a94f4f", 30)}</g>` : "";
  const scope = has(4) ? `<g stroke-linecap="round" fill="none"><path d="M700 716L676 772M700 716L726 776M700 716L702 786" stroke="#54483e" stroke-width="8"/><path d="M664 742L738 676" stroke="#c9b28a" stroke-width="23"/><path d="M731 682L752 663" stroke="#8b7650" stroke-width="29"/></g>` : "";
  const stove = has(5) ? `<g>${box(150, 18, 92, 62, 104, "#3c3a3e")}<path d="${flat([[166, 80, 76], [226, 80, 76], [226, 80, 24], [166, 80, 24]])}" class="cr-fire"/></g>` : "";
  const cub = `<g class="cr-cub"><ellipse cx="500" cy="892" rx="122" ry="50" fill="#000" opacity=".34"/><g class="cr-act"><svg x="376" y="638" width="248" height="267" viewBox="-20 -40 790 850" overflow="visible">${cubFigure(seed, age)}</svg></g><g class="cr-zz" fill="#e9e4dc" font-family="Geist, sans-serif" font-weight="600"><text x="612" y="668" font-size="34">z</text><text x="636" y="634" font-size="44">z</text><text x="668" y="594" font-size="56">z</text></g></g>`;
  const bowl = `<g class="cr-bowl"><ellipse cx="318" cy="902" rx="66" ry="30" fill="#000" opacity=".3"/>${FOOD_IDS.map((food) => `<svg class="cr-food${food === next ? " is-in" : ""}" data-food="${food}" x="279" y="800" width="78" height="78" viewBox="0 0 64 64">${FOOD_ART[food]}</svg>`).join("")}<path d="M254 868Q318 898 382 868L370 904Q318 930 266 904Z" fill="${mix(ear, "#ffffff", 0.12)}"/><ellipse cx="318" cy="868" rx="64" ry="17" fill="none" stroke="${mix(ear, "#ffffff", 0.32)}" stroke-width="7"/></g>`;
  const laptop = `<g class="cr-work"><ellipse class="cr-shine" cx="500" cy="905" rx="190" ry="96" fill="url(#cr-cool${seed})"/><path d="${flat([[340, 340, 0], [408, 340, 0], [408, 408, 0], [340, 408, 0]])}" fill="#201e1c"/><path d="M500 976L560 941L560 893L500 928Z" fill="#2e2c2a"/><path d="M500 976L440 941L440 893L500 928Z" fill="#403d3a"/><path d="M462 922L478 931M462 936L472 942" stroke="#77716a" stroke-width="4" stroke-linecap="round"/></g><g class="cr-sparks">${["#e8b46b", "#8fb0ee", "#8fbf7f", "#ec9ba4", "#b694dc"].map((color, i) => `<rect x="${428 + i * 32}" y="872" width="17" height="17" rx="4" fill="${color}"/>`).join("")}</g>`;
  const shell = rounded([[500, 82, 40], [914, 321, 60], [914, 799, 60], [500, 1038, 60], [86, 799, 60], [86, 321, 60]]);
  return `<defs><radialGradient id="cr-warm${seed}"><stop offset="0" stop-color="#ffd48a" stop-opacity=".6"/><stop offset=".45" stop-color="#ffc063" stop-opacity=".22"/><stop offset="1" stop-color="#ffc063" stop-opacity="0"/></radialGradient><radialGradient id="cr-cool${seed}"><stop offset="0" stop-color="#bfe0ff" stop-opacity=".75"/><stop offset="1" stop-color="#bfe0ff" stop-opacity="0"/></radialGradient><clipPath id="cr-in${seed}"><path d="${shell}"/></clipPath></defs><g clip-path="url(#cr-in${seed})"><path d="${shell}" fill="${dark}"/>` +
    `<path d="${rounded([[494, 104, 34], [494, 558, 10], [104, 783, 44], [104, 329, 44]])}" fill="${wall}"/><path d="${rounded([[506, 104, 34], [896, 329, 44], [896, 783, 44], [506, 558, 10]])}" fill="${other}"/><path d="${rounded([[500, 568, 10], [890, 793, 50], [500, 1018, 60], [110, 793, 50]])}" fill="${wood}"/><g transform="${FLOOR}">${boards}</g>` +
    `${window_}<path class="cr-beam" d="M${at(300, 0)}L${at(420, 0)}L${at(440, 250)}L${at(300, 250)}Z"/>${frames}${stove}${scope}${rug}${books}${lamp}${plant}${cub}${bowl}${laptop}<path class="cr-dim" d="${shell}"/></g>`;
}
