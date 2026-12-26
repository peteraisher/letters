import { geoGraticule10, geoMercator, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { History } from '../engine/history';
import { MAP, Places } from '../engine/places';
import { svg } from './dom';
import { Glyph } from './glyph';

const { w: W, h: H } = MAP;
const SCALE = 0.03;

/** The coast is large, so it comes after the letter, and once. */
let coast: Promise<ReturnType<typeof feature>> | undefined;
const coastline = () => (coast ??= import('world-atlas/land-50m.json').then(({ default: world }) => {
  const topology = world as unknown as Parameters<typeof feature>[0];
  return feature(topology, topology.objects.land);
}));

/** Where the letter is, the move it has just made, and dots where it has been. Framed to fit its places. */
export class MapView {
  private moves = new Map<string, SVGPathElement>();
  private marks = new Map<string, { el: SVGGElement; label: SVGGElement; glyph: Glyph }>();
  private finds: { el: SVGCircleElement; year: number }[] = [];
  private places: Places;

  constructor(host: HTMLElement, private history: History) {
    const stages = history.file.lines.flatMap((l) => l.stages);
    const projection = geoMercator()
      .fitExtent([[34, 34], [W - 34, H - 30]], { type: 'MultiPoint', coordinates: stages.map((s) => s.at) })
      .clipExtent([[0, 0], [W, H]]);
    this.places = new Places(history, (at) => projection(at)!);
    const path = geoPath(projection);
    const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' }, host);
    const land = svg('path', { class: 'land' }, root);
    svg('path', { class: 'graticule', d: path(geoGraticule10()) ?? '' }, root);
    for (const same of Map.groupBy(stages, (s) => s.at.join()).values()) {
      const [cx, cy] = projection(same[0].at)!;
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
    void coastline().then((shape) => land.setAttribute('d', path(shape) ?? ''));
  }

  draw(year: number) {
    for (const { el, year: found } of this.finds) el.classList.toggle('seen', found <= year);
    const spots = this.places.spots(year);
    const offsets = this.places.offsets(year);
    for (const { line: { id } } of this.history.tracks) {
      const spot = spots.get(id);
      const { el, label, glyph } = this.marks.get(id)!;
      const move = this.moves.get(id)!;
      el.style.opacity = String(spot?.figure.opacity ?? 0);
      move.style.opacity = String(spot?.road ? spot.road.fresh * spot.figure.opacity : 0);
      if (!spot) continue;
      if (spot.road) move.setAttribute('d', spot.road.d);
      el.setAttribute('transform', `translate(${spot.at.map((v) => v.toFixed(1)).join(' ')})`);
      const offset = offsets.get(id);
      if (!offset) continue; // lost forms get a dot only
      glyph.draw(spot.figure.shape);
      label.setAttribute('transform', `translate(${offset.map((v) => v.toFixed(2)).join(' ')}) scale(${SCALE})`);
    }
  }
}
