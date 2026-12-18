/** Where the workspace puts its panes. Plain functions with no imports, so a test can run them as they are. */

/** Which pane goes first: the tree, then the files (the one that follows the tree, then any kept), then terminals. Panes of one kind keep the order they were opened in. */
export function orderPanes(keys: readonly string[]): string[] {
  const rank = (key: string) => (key === "files" ? 0 : key === "file" || key.startsWith("pin:") ? 1 : 2);
  return [...keys].sort((a, b) => rank(a) - rank(b));
}

type Cell = { column: number | string; row: string };
export type Layout = { columns: string; rows: string; cells: Cell[]; scroll: boolean };

/** The smallest a terminal tile may be before the workspace stops squeezing and scrolls instead: about 62 columns by 18 rows at
 *  the terminal's 13px type, enough for a shell, an editor or a chat-style tool to keep its lines whole. */
export const MIN_TILE = { width: 520, height: 400 };
const GAP = 8;
/* The tree takes 22.5% of the width (9 of 40 parts), never under 12rem. */
const TREE_COLUMN = "minmax(12rem, 9fr) ";
const TREE_MIN = 192;

/**
 * The tiling used when everything fits: the file tree, when it is first, is a narrow column on the left that runs the full
 * height, and the rest is tiled to its right so all of it is on screen at once.
 *
 *   1 pane    fills the area
 *   2 panes   side by side
 *   3 to 5    two larger panes on top, the rest in a row below: 3 is two over one, 4 is two over two, 5 is two over three
 *
 * The top row is the taller one (11 parts to 9) because the first two panes are the ones in use. A six-column grid under the
 * tiles makes the halves of the top row and the halves or thirds of the bottom row come out of the same columns, so every
 * edge is straight and every gap is the same size. The same rule applies with no tree, using the whole width.
 */
function bento(count: number, treeFirst: boolean): Layout {
  if (count <= 1) return { columns: "minmax(0, 1fr)", rows: "minmax(0, 1fr)", cells: [{ column: 1, row: "1" }], scroll: false };
  const tiles = count - (treeFirst ? 1 : 0);
  if (tiles <= 2) {
    const columns = treeFirst ? TREE_COLUMN + (tiles === 1 ? "minmax(0, 31fr)" : "repeat(2, minmax(0, 15.5fr))") : "repeat(2, minmax(0, 1fr))";
    return { columns, rows: "minmax(0, 1fr)", cells: Array.from({ length: count }, (_, index) => ({ column: index + 1, row: "1" })), scroll: false };
  }
  const columns = treeFirst ? TREE_COLUMN + "repeat(6, minmax(0, 5.1667fr))" : "repeat(6, minmax(0, 1fr))";
  const first = treeFirst ? 2 : 1;
  const cells: Cell[] = treeFirst ? [{ column: 1, row: "1 / span 2" }] : [];
  for (let index = 0; index < tiles; index += 1) {
    if (index < 2) {
      cells.push({ column: `${first + index * 3} / span 3`, row: "1" });
    } else {
      const below = tiles - 2;
      const span = 6 / below;
      cells.push({ column: `${first + (index - 2) * span} / span ${span}`, row: "2" });
    }
  }
  return { columns, rows: "minmax(0, 11fr) minmax(0, 9fr)", cells, scroll: false };
}

/**
 * Where the workspace puts its panes. Given no size, or when the tiling above leaves every tile at least MIN_TILE, that is the
 * layout. Given the grid's size in pixels and the tiles would come out smaller than that, they are not squeezed: they go two
 * to a row (one to a row if the area is narrower than two tiles), each row at least MIN_TILE tall, and the area scrolls up and
 * down when the rows do not fit. The tree stays pinned and as tall as the area (`scroll` tells the page to pin it).
 */
export function layoutFor(count: number, treeFirst = false, area?: { width: number; height: number }): Layout {
  const tiles = count - (treeFirst ? 1 : 0);
  if (!area || tiles <= 1) return bento(count, treeFirst);
  const width = area.width - (treeFirst ? Math.max(TREE_MIN, (area.width - GAP) * (9 / 40)) + GAP : 0);
  const wide = width >= 2 * MIN_TILE.width + GAP;
  if (tiles === 2) {
    if (wide) return bento(count, treeFirst);
  } else if (wide) {
    const below = tiles - 2;
    const topWidth = (width - GAP) / 2;
    const topHeight = ((area.height - GAP) * 11) / 20;
    const bottomWidth = (width - GAP * (below - 1)) / below;
    const bottomHeight = ((area.height - GAP) * 9) / 20;
    if (topWidth >= MIN_TILE.width && topHeight >= MIN_TILE.height && bottomWidth >= MIN_TILE.width && bottomHeight >= MIN_TILE.height) {
      return bento(count, treeFirst);
    }
  }
  const across = wide ? 2 : 1;
  const rowCount = Math.ceil(tiles / across);
  const rowHeight = Math.max(MIN_TILE.height, Math.floor((area.height - GAP * (rowCount - 1)) / rowCount));
  const first = treeFirst ? 2 : 1;
  const cells: Cell[] = treeFirst ? [{ column: 1, row: `1 / span ${rowCount}` }] : [];
  for (let index = 0; index < tiles; index += 1) {
    const row = String(1 + Math.floor(index / across));
    const alone = across === 2 && index === tiles - 1 && index % 2 === 0;
    cells.push({ column: alone ? `${first} / span 2` : first + (index % across), row });
  }
  const tree = treeFirst ? TREE_COLUMN : "";
  const columns = across === 2 ? tree + (treeFirst ? "repeat(2, minmax(0, 15.5fr))" : "repeat(2, minmax(0, 1fr))") : tree + (treeFirst ? "minmax(0, 31fr)" : "minmax(0, 1fr)");
  return { columns, rows: `repeat(${rowCount}, ${rowHeight}px)`, cells, scroll: rowHeight * rowCount + GAP * (rowCount - 1) > area.height + 1 };
}
