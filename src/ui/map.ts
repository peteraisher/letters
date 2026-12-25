import { geoGraticule10, geoMercator, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { History } from '../engine/history';
import { svg } from './dom';
import { Glyph } from './glyph';

const W = 340;
const H = 230;

/** Where the letter is, and the road it took. Framed to fit whatever places the letter visits. */
export class MapView {
  private trails = new Map<string, { old: SVGPathElement; latest: SVGPathElement }>();
  private marks = new Map<string, { el: SVGGElement; glyph: Glyph }>();
  private path;
  private projection;

  constructor(host: HTMLElement, private history: History) {
    const places = history.file.lines.flatMap((l) => l.stages.map((s) => s.at));
    this.projection = geoMercator().fitExtent([[34, 34], [W - 34, H - 30]], { type: 'MultiPoint', coordinates: places }).clipExtent([[0, 0], [W, H]]);
    this.path = geoPath(this.projection);
    const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' }, host);
    const land = svg('path', { class: 'land' }, root);
    svg('path', { class: 'graticule', d: this.path(geoGraticule10()) ?? '' }, root);
    for (const { line } of history.tracks) {
      const style = line.until === undefined ? 'trail' : 'trail lost';
      this.trails.set(line.id, { old: svg('path', { class: `${style} old` }, root), latest: svg('path', { class: style }, root) });
    }
    for (const { line } of history.tracks) {
      const el = svg('g', { class: 'traveller' }, root);
      svg('circle', { r: 2.5 }, el);
      this.marks.set(line.id, { el, glyph: new Glyph(history.file, svg('g', { transform: 'translate(0 -6) scale(.03)' }, el)) });
    }
    void import('world-atlas/land-50m.json').then(({ default: world }) => {
      const topology = world as unknown as Parameters<typeof feature>[0];
      land.setAttribute('d', this.path(feature(topology, topology.objects.land)) ?? '');
    });
  }

  draw(year: number) {
    const draw = (el: SVGPathElement, coordinates: [number, number][]) => el.setAttribute('d', this.path({ type: 'LineString', coordinates }) ?? '');
    const placed: [number, number][] = [];
    const figures = new Map(this.history.figures(year).map((f) => [f.line.id, f]));
    for (const track of this.history.tracks) {
      const { id } = track.line;
      const figure = figures.get(id);
      const trail = this.trails.get(id)!;
      const { el, glyph } = this.marks.get(id)!;
      const road = this.history.trail(track, year);
      // The leg just travelled stands out; the rest of the road recedes.
      const cut = Math.max(0, road.length - (figure && figure.near > 0.9 ? 3 : 2));
      draw(trail.old, road.slice(0, cut + 1));
      draw(trail.latest, road.slice(cut));
      el.style.opacity = String(figure ? figure.opacity : 0);
      for (const part of Object.values(trail)) part.style.display = track.line.until === undefined || figure ? '' : 'none';
      if (!figure) continue;
      const [x, y] = this.projection(figure.at)!;
      el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      if (track.line.until !== undefined) continue; // lost forms get a dot only
      // Letters in the same town stand next to each other.
      let shift = 0;
      while (placed.some(([px, py]) => Math.abs(px - x - shift) < 15 && Math.abs(py - y) < 18)) shift += 16;
      placed.push([x + shift, y]);
      glyph.el.setAttribute('transform', `translate(${shift / 0.03} 0)`);
      glyph.draw(figure.shape);
    }
  }
}
