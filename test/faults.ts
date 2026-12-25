import { svgPathProperties } from 'svg-path-properties';
import { CAP, inkStroke, unfold, type Ribbon, type Shape } from '../src/engine/ribbon';
import type { Stage } from '../src/engine/types';

// What the eye calls a glitch, measured.
type Point = [number, number];
const at = (e: Float64Array, i: number): Point => [e[2 * i], e[2 * i + 1]];
const apart = ([a, b]: Point, [c, d]: Point) => Math.hypot(a - c, b - d);
const outline = (a: Float64Array, b: Float64Array): Point[] => {
  const all = Array.from({ length: a.length / 2 }, (_, i) => i);
  return [...all.map((i) => at(a, i)), ...all.reverse().map((i) => at(b, i))];
};
const within = (line: Point[], [x, y]: Point) => {
  let yes = false;
  line.forEach(([x1, y1], i) => {
    const [x2, y2] = line[(i + 1) % line.length];
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) yes = !yes;
  });
  return yes;
};
/** The two ends of a stroke's body, before its caps. */
const tips = (r: Ribbon) => [CAP, r.a.length / 2 - CAP - 1];

/** Where one stroke carries on from another but is wider or narrower, or lies to one side. */
export function steps(stage: Stage): string[] {
  const ends = Object.entries(stage.strokes).flatMap(([key, stroke]) => {
    const path = new svgPathProperties(stroke.d);
    const ink = inkStroke(stroke, stage);
    return tips(ink).map((i, last) => {
      const { x, y, tangentX, tangentY } = path.getPropertiesAtLength(last * path.getTotalLength());
      const way = last ? 1 : -1;
      return { key, x, y, nib: { ...stage.pen, ...stroke }.angle, dx: way * tangentX, dy: way * tangentY, a: at(ink.a, i), b: at(ink.b, i), round: { ...stage.ends, ...(last ? stroke.end : stroke.start) }.round };
    });
  });
  return ends.flatMap((p, i) => ends.slice(i + 1).flatMap((q) => {
    if (p.key === q.key || apart([p.x, p.y], [q.x, q.y]) > 3 || p.dx * q.dx + p.dy * q.dy > -0.94) return [];
    if (p.round && q.round) return []; // round ends overlap
    if (stage.hand && p.nib !== q.nib) return []; // the pen was lifted, and turned
    const sides = [p, q].map((e) => [e.a, e.b].map(([x, y]) => (y - p.y) * p.dx - (x - p.x) * p.dy).sort((m, n) => m - n));
    const step = Math.max(...[0, 1].map((k) => Math.abs(sides[0][k] - sides[1][k])));
    return step > 1.3 ? [`${stage.name} ${stage.year}: ${p.key} to ${q.key}, a step of ${step.toFixed(1)}`] : [];
  }));
}

/** A hairline that ends in a ball must end inside it, not beside it. */
export function loose(stage: Stage): string[] {
  return Object.keys(stage.strokes).filter((k) => k.endsWith('.ball')).flatMap((key) => {
    const [ball, line] = [key, key.slice(0, -5)].map((k) => inkStroke(stage.strokes[k], stage));
    const edge = outline(ball.a, ball.b);
    const near = tips(line).sort((i, j) => apart(at(line.c, i), at(ball.c, 0)) - apart(at(line.c, j), at(ball.c, 0)))[0];
    const out = [line.a, line.b].map((e) => at(e, near)).filter((p) => !within(edge, p) && Math.min(...edge.map((q) => apart(p, q))) > 2);
    return out.length ? [`${stage.name} ${stage.year}: ${key}`] : [];
  });
}

/** The longest needle on show: where a stroke's edge runs out and comes straight back. */
export function needle(shape: Shape): { depth: number; key: string } {
  let worst = { depth: 0, key: '' };
  const inks = [...shape].map(([key, r]) => ({ key, a: unfold(r.a, r.fold), b: unfold(r.b, r.fold) }));
  const edges = inks.map(({ a, b }) => outline(a, b));
  for (const { key, a, b } of inks) for (const e of [a, b]) {
    const line: Point[] = [];
    const run: number[] = [];
    for (let i = CAP; i < e.length / 2 - CAP; i++) {
      const gap = line.length ? apart(at(e, i), line.at(-1)!) : 1;
      if (gap < 0.3) continue;
      run.push(line.length ? run.at(-1)! + gap : 0);
      line.push(at(e, i));
    }
    const along = (d: number): Point => {
      const m = Math.max(1, run.findIndex((r) => r >= d));
      const f = (d - run[m - 1]) / (run[m] - run[m - 1]);
      return [0, 1].map((k) => line[m - 1][k] + (line[m][k] - line[m - 1][k]) * f) as Point;
    };
    for (let i = 1; i < line.length - 1; i++) {
      const [[x0, y0], [x, y], [x1, y1]] = [line[i - 1], line[i], line[i + 1]];
      if (Math.cos(Math.atan2(y1 - y, x1 - x) - Math.atan2(y - y0, x - x0)) > 0.5) continue;
      let depth = 0;
      for (let d = 5; d < Math.min(200, run[i], run.at(-1)! - run[i]); d += 3) {
        if (apart(along(run[i] - d), along(run[i] + d)) > 0.8 * d) break;
        depth = d;
      }
      if (depth <= worst.depth) continue;
      const [p, q] = [along(run[i] - depth), along(run[i] + depth)];
      const [dx, dy] = [x - (p[0] + q[0]) / 2, y - (p[1] + q[1]) / 2];
      const size = Math.hypot(dx, dy) || 1;
      if (!edges.some((o) => within(o, [x + dx / size, y + dy / size]))) worst = { depth, key };
    }
  }
  return worst;
}
