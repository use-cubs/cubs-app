/**
 * What a Cubit looks like: small blocks, one for every lesson, in the shape of the Cubs logo. Used by its pages and by the server.
 *
 * The first lesson is the corner that looks at you, a whole block. Every later one joins the nearest free place around it, so a
 * place never changes while it grows, and no block is hidden behind another: with `n` to a side, 3n² − 3n + 1 can be seen.
 *
 * `is`: free · note (in its notebook: an outline) · heart (known by heart: solid) · learning (being practised now).
 */
export type Bit = "free" | "note" | "heart" | "learning";

/** How many blocks can be seen with `n` to a side. */
export const seenOf = (n: number): number => 3 * n * n - 3 * n + 1;
/** The smallest side that has a place for every lesson, and never less than four: with three it looks like a well-known toy. */
export const sideFor = (lessons: number): number => { let n = 4; while (seenOf(n) < lessons) n += 1; return n; };

/** Places by the order in which they fill, as distances from the corner in front along the three edges. One of them is always 0. */
export function places(n: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let shell = 0; shell < n; shell += 1) {
    const ring: [number, number, number][] = [];
    for (let a = 0; a <= shell; a += 1) for (let b = 0; b <= shell; b += 1) for (let c = 0; c <= shell; c += 1) if (Math.max(a, b, c) === shell && Math.min(a, b, c) === 0) ring.push([a, b, c]);
    /* Around the corner, so that neighbours follow each other. */
    const turn = ([a, b, c]: [number, number, number]) => Math.atan2((a + b) / 2 - c, (b - a) * 0.866);
    out.push(...ring.sort((p, q) => turn(p) - turn(q)));
  }
  return out;
}

const X = Math.cos(Math.PI / 6), at = (v: number) => Math.round(v * 100) / 100;
/** One face with round corners: the outline is drawn `inset` inside of it, as thick as the corners are round. */
function face(points: [number, number][], inset: number): string {
  const cx = points.reduce((sum, [x]) => sum + x, 0) / 4, cy = points.reduce((sum, [, y]) => sum + y, 0) / 4;
  /* Every side moves inwards by the same distance, so that the gaps between faces are even. */
  const moved = points.map(([x, y], i): { x: number; y: number; dx: number; dy: number } => {
    const [x2, y2] = points[(i + 1) % 4], length = Math.hypot(x2 - x, y2 - y);
    let nx = -(y2 - y) / length, ny = (x2 - x) / length;
    if ((cx - x) * nx + (cy - y) * ny < 0) { nx = -nx; ny = -ny; }
    return { x: x + nx * inset, y: y + ny * inset, dx: x2 - x, dy: y2 - y };
  });
  const corner = moved.map((side, i) => {
    const last = moved[(i + 3) % 4], across = last.dx * side.dy - last.dy * side.dx, t = ((side.x - last.x) * side.dy - (side.y - last.y) * side.dx) / across;
    return [at(last.x + last.dx * t), at(last.y + last.dy * t)];
  });
  return `M${corner.map((p) => p.join(" ")).join("L")}Z`;
}

/** All of it as the inside of an <svg viewBox="-100 -100 200 200">. `bits[i]` is what lesson i is; places without one are free. */
export function cubitShapes(bits: Bit[], side = sideFor(bits.length)): string {
  const e = 96 / side, round = e * 0.085, inset = e * 0.035 + round, out: string[] = [];
  /* Distances from the front corner become distances from the back one. */
  const point = (i: number, j: number, k: number): [number, number] => [(i - j) * X * e, (i + j) * 0.5 * e - k * e];
  places(side).forEach(([a, b, c], order) => {
    const i = side - 1 - a, j = side - 1 - b, k = side - 1 - c, is = bits[order] ?? "free", faces: string[] = [];
    if (c === 0) faces.push(`<path class="qt" d="${face([point(i, j, k + 1), point(i + 1, j, k + 1), point(i + 1, j + 1, k + 1), point(i, j + 1, k + 1)], inset)}"/>`);
    if (b === 0) faces.push(`<path class="ql" d="${face([point(i, j + 1, k + 1), point(i + 1, j + 1, k + 1), point(i + 1, j + 1, k), point(i, j + 1, k)], inset)}"/>`);
    if (a === 0) faces.push(`<path class="qr" d="${face([point(i + 1, j, k + 1), point(i + 1, j + 1, k + 1), point(i + 1, j + 1, k), point(i + 1, j, k)], inset)}"/>`);
    out.push(`<g class="qb" data-is="${is}" data-at="${order}" style="--d:${Math.max(a, b, c)};--o:${order}">${faces.join("")}</g>`);
  });
  return `<g class="qs" stroke-width="${at(round * 2)}" style="--line:${at(Math.max(0.5, round * 0.55))}">${out.join("")}</g>`;
}

/** What the lessons are, in the order they were taught: how the blocks show them. */
export function bitsOf(lessons: { id: number; by: "heart" | "notebook" }[], practising: number[] = []): Bit[] {
  return lessons.map((lesson) => (practising.includes(lesson.id) ? "learning" : lesson.by === "heart" ? "heart" : "note"));
}
/** The same in words, for whoever does not see it. */
export function bodyWords(name: string, lessons: { by: "heart" | "notebook" }[]): string {
  const heart = lessons.filter((lesson) => lesson.by === "heart").length;
  return lessons.length === 0 ? `${name} has no lessons yet` : `${name}, made of ${lessons.length} ${lessons.length === 1 ? "block" : "blocks"}, one for every lesson, ${heart} known by heart`;
}
