import { geoGraticule10, geoMercator, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { History } from '../engine/history';
import { svg } from './dom';
import { Glyph } from './glyph';

const W = 340;
const H = 230;

type Point = [number, number];
/** Room one letter takes on the map: width, and height above its foot. */
const LETTER: Point = [15, 22];
const SCALE = 0.03;

/** How far along a move, as a curve that bows upwards: the point reached, and the path to it. */
function arc([x0, y0]: Point, [x1, y1]: Point, t: number): { at: Point; d: string; points: Point[] } {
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

/** Where the letter is, the move it has just made, and dots where it has been. Framed to fit its places. */
export class MapView {
  private moves = new Map<string, SVGPathElement>();
  private marks = new Map<string, { el: SVGGElement; label: SVGGElement; glyph: Glyph }>();
  private finds: { el: SVGCircleElement; year: number }[] = [];
  private projection;

  constructor(host: HTMLElement, private history: History) {
    const stages = history.file.lines.flatMap((l) => l.stages);
    this.projection = geoMercator()
      .fitExtent([[34, 34], [W - 34, H - 30]], { type: 'MultiPoint', coordinates: stages.map((s) => s.at) })
      .clipExtent([[0, 0], [W, H]]);
    const path = geoPath(this.projection);
    const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' }, host);
    const land = svg('path', { class: 'land' }, root);
    svg('path', { class: 'graticule', d: path(geoGraticule10()) ?? '' }, root);
    for (const same of Map.groupBy(stages, (s) => s.at.join()).values()) {
      const [cx, cy] = this.projection(same[0].at)!;
      this.finds.push({ el: svg('circle', { class: 'find', r: 1.7, cx, cy }, root), year: Math.min(...same.map((s) => s.year)) });
    }
    for (const { line } of history.tracks) {
      this.moves.set(line.id, svg('path', { class: line.until === undefined || line.onward ? 'move' : 'move lost' }, root));
    }
    for (const { line } of history.tracks) {
      const el = svg('g', { class: 'traveller' }, root);
      svg('circle', { r: 2.5 }, el);
      const label = svg('g', { class: 'label' }, el);
      this.marks.set(line.id, { el, label, glyph: new Glyph(history.file, label) });
    }
    void import('world-atlas/land-50m.json').then(({ default: world }) => {
      const topology = world as unknown as Parameters<typeof feature>[0];
      land.setAttribute('d', path(feature(topology, topology.objects.land)) ?? '');
    });
  }

  draw(year: number) {
    for (const { el, year: found } of this.finds) el.classList.toggle('seen', found <= year);
    const figures = new Map(this.history.figures(year).map((f) => [f.line.id, f]));
    const towns: { at: Point; ids: string[] }[] = [];
    /** What letters should keep clear of. */
    const busy: Point[] = [];
    for (const track of this.history.tracks) {
      const { id, until } = track.line;
      const figure = figures.get(id);
      const { el, glyph } = this.marks.get(id)!;
      const move = this.moves.get(id)!;
      el.style.opacity = String(figure ? figure.opacity : 0);
      const journey = figure && this.history.journey(track, year);
      move.style.opacity = String(journey ? journey.fresh * figure.opacity : 0);
      if (!figure) continue;
      let at = this.projection(figure.at)!;
      if (journey) {
        const road = arc(this.projection(journey.from)!, this.projection(journey.to)!, journey.done);
        at = road.at;
        move.setAttribute('d', road.d);
        if (journey.fresh > 0.3) busy.push(...road.points);
      }
      busy.push(at);
      el.setAttribute('transform', `translate(${at[0].toFixed(1)} ${at[1].toFixed(1)})`);
      if (until !== undefined) continue; // lost forms get a dot only
      glyph.draw(figure.shape);
      const town = towns.find((t) => Math.hypot(t.at[0] - at[0], t.at[1] - at[1]) < 5);
      if (town) town.ids.push(id);
      else towns.push({ at, ids: [id] });
    }
    this.place(towns, busy);
  }

  /** Letters in one town stand together by its dot, on whichever side is clearest. */
  private place(towns: { at: Point; ids: string[] }[], busy: Point[]) {
    const [wide, tall] = LETTER;
    const taken: { x: number; y: number; w: number }[] = [];
    for (const { at: [x, y], ids } of towns) {
      const w = ids.length * wide;
      const beside = 6 + w / 2;
      // Middle and foot of the group, best side first.
      const sides: Point[] = [[0, -6], [beside, 7], [-beside, 7], [0, tall + 5], [beside, -6], [-beside, -6]];
      const cost = ([dx, dy]: Point, rank: number) => {
        const [cx, foot] = [x + dx, y + dy];
        const hits = taken.filter((t) => Math.abs(t.x - cx) < (t.w + w) / 2 + 1 && Math.abs(t.y - foot) < tall).length;
        const crossed = busy.filter(([px, py]) => Math.abs(px - cx) < w / 2 + 1 && py < foot + 2 && py > foot - tall).length;
        const outside = cx - w / 2 < 8 || cx + w / 2 > W - 8 || foot - tall < 4 ? 1 : 0;
        return hits * 20 + outside * 20 + crossed * 2 + rank * 0.9;
      };
      const [dx, dy] = sides.map((s, i) => ({ s, cost: cost(s, i) })).reduce((a, b) => (b.cost < a.cost ? b : a)).s;
      taken.push({ x: x + dx, y: y + dy, w });
      ids.forEach((id, i) => {
        this.marks.get(id)!.label.style.transform = `translate(${dx + (i - (ids.length - 1) / 2) * wide}px, ${dy}px) scale(${SCALE})`;
      });
    }
  }
}
