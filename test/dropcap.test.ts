import { describe, expect, it } from 'vitest';
import { dropcap, onTheWay } from '../src/engine/dropcap';

/** The twenty-six, then the five lost ones, as they stand on a wide screen and on a phone. */
const page = (columns: number, start: number) => Array.from({ length: 31 }, (_, i) => (i < 26 ? i : i - 26 + start)).map((at) => ({ column: at % columns, row: Math.floor(at / columns) }));

describe.each([['wide', 8, 27, true], ['phone', 6, 30, false]] as const)('a letter that grows like a drop cap, %s', (_, columns, start, spare) => {
  const spots = page(columns, start);
  const rows = spots.at(-1)!.row + 1;
  it.each(spots.map((_, i) => i))('letter %i covers nobody, keeps its own place, and leaves the alphabet in order', (big) => {
    const to = dropcap(spots, big, columns, spare);
    const taken = new Set<string>();
    const take = (column: number, row: number) => {
      expect(taken.has(`${column} ${row}`), `${column} ${row} twice`).toBe(false);
      expect(column).toBeLessThan(columns + (spare ? 2 : 0));
      expect(row).toBeLessThan(rows);
      taken.add(`${column} ${row}`);
    };
    for (const c of [0, 1]) for (const r of [0, 1]) take(to[big].column + c, to[big].row + r);
    expect(taken.has(`${spots[big].column} ${spots[big].row}`)).toBe(true);
    to.forEach((s, i) => i !== big && take(s.column, s.row));
    const others = to.filter((_, i) => i !== big).map((s) => s.row * 100 + s.column);
    expect(others).toEqual([...others].sort((a, b) => a - b));
  });

  it('keeps everything inside the grid on the way, too, while one letter grows and another goes home', () => {
    const across = columns + (spare ? 2 : 0);
    const plans = spots.map((_, i) => dropcap(spots, i, columns, spare));
    let out = 0;
    for (const a of spots.keys()) for (const b of spots.keys()) for (const s of [0.1, 0.3, 0.45, 0.55, 0.7, 0.9, 1]) {
      if (a === b) continue;
      const now = onTheWay(spots, [{ big: a, size: s, plan: plans[a] }, { big: b, size: 1 - s, plan: plans[b] }], across, rows);
      for (const t of now) if (!(t.column >= 0 && t.row >= 0 && t.column + 1 + t.size <= across + 1e-9 && t.row + 1 + t.size <= rows + 1e-9)) out++;
    }
    expect(out).toBe(0);
  });

  it('arrives where the plan says', () => {
    for (const big of spots.keys()) {
      const plan = dropcap(spots, big, columns, spare);
      const there = onTheWay(spots, [{ big, size: 1, plan }], columns + (spare ? 2 : 0), rows);
      expect(there.map(({ column, row }) => ({ column, row }))).toEqual(plan);
    }
  });
});
