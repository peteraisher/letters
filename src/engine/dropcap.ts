/** A place in the grid, in tiles. */
export interface Spot { column: number; row: number }

/** Whether one place comes straight after another, line by line. */
const follows = (a: Spot, b: Spot, columns: number) => b.row * columns + b.column === a.row * columns + a.column + 1;

/**
 * Where everyone goes when one letter grows to 2 × 2 like a drop cap, given all their places in order.
 * With `spare` room beside the lines, only what stands in the way slides along its line. Without, all that comes after
 * flows on around the block, as text would; whoever starts apart from the others, as the lost letters do, stays apart.
 * For the letter itself, it is the corner of its block, which always holds its own place.
 */
export function dropcap(spots: Spot[], big: number, columns: number, spare: boolean): Spot[] {
  const own = spots[big];
  if (spare) {
    const row = Math.min(own.row, spots.at(-1)!.row - 1);
    return spots.map((s, i) => {
      if (i === big) return { column: own.column, row };
      const by = s.row === own.row ? Number(s.column > own.column) : s.row === row || s.row === row + 1 ? 2 * Number(s.column >= own.column) : 0;
      return { column: s.column + by, row: s.row };
    });
  }
  // The block stays within the lines of its own group.
  let end = big;
  while (end + 1 < spots.length && follows(spots[end], spots[end + 1], columns)) end++;
  const corner = { column: Math.min(own.column, columns - 2), row: Math.min(own.row, spots[end].row - 1) };
  const covered = (at: number) => {
    const [c, r] = [(at % columns) - corner.column, Math.floor(at / columns) - corner.row];
    return c >= 0 && c < 2 && r >= 0 && r < 2;
  };
  let at = 0;
  return spots.map((s, i) => {
    if (!i || !follows(spots[i - 1], s, columns)) at = Math.max(at, s.row * columns + s.column);
    if (i === big) return corner;
    while (covered(at)) at++;
    return { column: at % columns, row: Math.floor(at++ / columns) };
  });
}

/** How much ink the others keep while a letter is large. */
const ASIDE = 0.7;
/** A letter that is growing, or on its way home: which one, how far (0 to 1), and where everyone goes for it. */
export interface Growing { big: number; size: number; plan: Spot[] }

/**
 * Where everyone is at one moment, and how much ink they have, while letters grow and shrink.
 * On the way, too, everything stays inside a grid of `columns` by `rows`: there is text above it, and the edge of the screen beside it.
 */
export function onTheWay(spots: Spot[], growing: Growing[], columns: number, rows: number) {
  return spots.map((s, i) => {
    let { column, row } = s;
    let [size, fade, aside] = [0, 1, 1];
    for (const g of growing) {
      const [dx, dy] = [g.plan[i].column - s.column, g.plan[i].row - s.row];
      if (g.big === i) size = g.size;
      else aside *= 1 - (1 - ASIDE) * g.size;
      if (dy && g.big !== i) {
        // On to the next line: out at the end of this one, and in at the start of that.
        if (g.size < 0.5) column += g.size;
        else [column, row] = [column + dx - (1 - g.size), row + dy];
        fade *= (1 - 2 * g.size) ** 2;
      } else [column, row] = [column + dx * g.size, row + dy * g.size];
    }
    const inside = (at: number, all: number) => Math.max(0, Math.min(at, all - 1 - size));
    return { column: inside(column, columns), row: inside(row, rows), size, ink: fade * (aside + (1 - aside) * size) };
  });
}
