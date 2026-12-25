import type { Figure, History } from './history';

export type Point = [number, number];
type Offsets = Map<string, Point>;

/** The size of the map, and the room one letter takes on it: width, and height above its foot. */
export const MAP = { w: 340, h: 230 };
const LETTER = { wide: 15, tall: 22 };
/** Letters whose dots are nearer than this stand together. */
const TOWN = 5;

const smooth = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

/** How far along a move, as a curve that bows upwards: the point reached, and the path to it. */
export function arc([x0, y0]: Point, [x1, y1]: Point, t: number): { at: Point; d: string; points: Point[] } {
  const bow = 0.2 * Math.sign(x1 - x0 || 1);
  const [cx, cy] = [(x0 + x1) / 2 + (y1 - y0) * bow, (y0 + y1) / 2 - (x1 - x0) * bow];
  const on = (u: number): Point => [
    (1 - u) ** 2 * x0 + 2 * u * (1 - u) * cx + u * u * x1,
    (1 - u) ** 2 * y0 + 2 * u * (1 - u) * cy + u * u * y1,
  ];
  const at = on(t);
  const d = `M${x0.toFixed(1)} ${y0.toFixed(1)}Q${(x0 + (cx - x0) * t).toFixed(1)} ${(y0 + (cy - y0) * t).toFixed(1)} ${at[0].toFixed(1)} ${at[1].toFixed(1)}`;
  return { at, d, points: Array.from({ length: 9 }, (_, i) => on((t * i) / 8)) };
}

/** Where a form is on the map, and the move it is making or has just made. */
export interface Spot {
  figure: Figure;
  at: Point;
  road?: { d: string; points: Point[]; fresh: number };
}

/**
 * Where letters stand beside their dots. A side is chosen only for the documented years; in between
 * a letter glides from one to the next, so it never changes its mind on the way.
 */
export class Places {
  private rests: Offsets[] = [];

  constructor(private history: History, private project: (at: Point) => Point) {
    for (const year of history.stops) this.rests.push(this.choose(year, this.rests.at(-1)));
  }

  spots(year: number): Map<string, Spot> {
    const figures = new Map(this.history.figures(year).map((f) => [f.line.id, f]));
    const spots = new Map<string, Spot>();
    for (const track of this.history.tracks) {
      const figure = figures.get(track.line.id);
      if (!figure) continue;
      const journey = this.history.journey(track, year);
      const way = journey && arc(this.project(journey.from), this.project(journey.to), journey.done);
      spots.set(track.line.id, {
        figure,
        at: way?.at ?? this.project(figure.at),
        road: way && { d: way.d, points: way.points, fresh: journey!.fresh },
      });
    }
    return spots;
  }

  /** How far each letter stands from its dot. Lost forms have a dot only. */
  offsets(year: number): Offsets {
    const { stops, axis } = this.history;
    const i = stops.findLastIndex((y) => y <= year);
    const [before, after] = [this.rests[Math.max(i, 0)], this.rests[Math.min(i + 1, stops.length - 1)]];
    const [a, b] = [axis(stops[Math.max(i, 0)]), axis(stops[Math.min(i + 1, stops.length - 1)])];
    const t = b > a ? smooth(Math.min(1, Math.max(0, (axis(year) - a) / (b - a)))) : 0;
    return new Map([...new Set([...before.keys(), ...after.keys()])].map((id) => {
      // A newcomer steps out from where its parent stands.
      const from = before.get(id) ?? before.get(this.history.tracks.find((x) => x.line.id === id)?.line.from ?? '');
      const to = after.get(id) ?? from!;
      const [x, y] = from ?? to;
      return [id, [x + (to[0] - x) * t, y + (to[1] - y) * t] as Point];
    }));
  }

  /** Letters in one town stand together by its dot, on whichever side is clearest, and rather where they stood before. */
  choose(year: number, last?: Offsets): Offsets {
    const { wide, tall } = LETTER;
    const towns: { at: Point; ids: string[] }[] = [];
    /** What letters should keep clear of. */
    const busy: Point[] = [];
    for (const [id, { figure, at, road }] of this.spots(year)) {
      busy.push(at, ...(road && road.fresh > 0.3 ? road.points : []));
      if (figure.line.until !== undefined) continue;
      const town = towns.find((t) => Math.hypot(t.at[0] - at[0], t.at[1] - at[1]) < TOWN);
      if (town) town.ids.push(id);
      else towns.push({ at, ids: [id] });
    }
    const taken: { x: number; y: number; w: number }[] = [];
    const chosen: Offsets = new Map();
    for (const { at: [x, y], ids } of towns) {
      const w = ids.length * wide;
      const beside = 6 + w / 2;
      // Middle and foot of the group, best side first.
      const sides: Point[] = [[0, -6], [beside, 7], [-beside, 7], [0, tall + 5], [beside, -6], [-beside, -6]];
      const stand = ([dx, dy]: Point) => ids.map((_, i): Point => [dx + (i - (ids.length - 1) / 2) * wide, dy]);
      const cost = (side: Point, rank: number) => {
        const [cx, foot] = [x + side[0], y + side[1]];
        const hits = taken.filter((t) => Math.abs(t.x - cx) < (t.w + w) / 2 + 1 && Math.abs(t.y - foot) < tall).length;
        const crossed = busy.filter(([px, py]) => Math.abs(px - cx) < w / 2 + 1 && py < foot + 2 && py > foot - tall).length;
        const outside = cx - w / 2 < 8 || cx + w / 2 > MAP.w - 8 || foot - tall < 4 ? 1 : 0;
        const moved = stand(side).reduce((sum, p, i) => {
          const was = last?.get(ids[i]);
          return sum + (was ? Math.hypot(p[0] - was[0], p[1] - was[1]) : 0);
        }, 0) / ids.length;
        return hits * 20 + outside * 20 + crossed * 2 + rank * 0.9 + moved * 0.1;
      };
      const best = sides.map((s, i) => ({ s, cost: cost(s, i) })).reduce((a, b) => (b.cost < a.cost ? b : a)).s;
      taken.push({ x: x + best[0], y: y + best[1], w });
      stand(best).forEach((p, i) => chosen.set(ids[i], p));
    }
    return chosen;
  }
}
