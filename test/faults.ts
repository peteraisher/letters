import { Resvg } from '@resvg/resvg-js';
import { svgPathProperties } from 'svg-path-properties';
import { CAP, inkStroke, ribbonPath, unfold, type Ribbon, type Shape } from '../src/engine/ribbon';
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

/** How far a point lies outside an outline; less than nothing inside it. */
const beyond = (line: Point[], p: Point) => {
  const far = Math.min(...line.map(([x1, y1], i) => {
    const [x2, y2] = line[(i + 1) % line.length];
    const long = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    const t = long ? Math.min(1, Math.max(0, ((p[0] - x1) * (x2 - x1) + (p[1] - y1) * (y2 - y1)) / long)) : 0;
    return apart(p, [x1 + t * (x2 - x1), y1 + t * (y2 - y1)]);
  }));
  return within(line, p) ? -far : far;
};

/** Print is cut to a line: where a square end meets another stroke, its corners fit exactly, or are well away from fitting. */
export function misses(stage: Stage): string[] {
  const EXACT = 0.6;
  const inks = Object.entries(stage.strokes).map(([key, stroke]) => {
    const ink = inkStroke(stroke, stage);
    const ends = tips(ink).flatMap((i, last) => {
      const end = { ...stage.ends, ...(last ? stroke.end : stroke.start) };
      return end.round || end.serif || end.point !== undefined ? [] : [{ which: last ? 'end' : 'start', a: at(ink.a, i), b: at(ink.b, i) }];
    });
    return { key, ends, line: outline(ink.a, ink.b) };
  });
  const found: string[] = [];
  for (const me of inks) for (const { which, a, b } of me.ends) {
    const say = (what: string) => found.push(`${stage.name} ${stage.year}: ${which} of ${me.key} ${what}`);
    const others = inks.filter((o) => o !== me);
    const off = (p: Point) => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / apart(a, b);
    // Two legs cut off along one line, like the flat top of a heavy A, or two ends laid edge to edge.
    if (others.some((o) => o.ends.some((e) => Math.max(off(e.a), off(e.b)) < EXACT))) continue;
    const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const gap = (p: Point) => Math.min(...others.map((o) => beyond(o.line, p)));
    const out = Math.max(gap(a), gap(b));
    if (gap(middle) < 0 && out > EXACT) say(`sticks out by ${out.toFixed(1)}`);
    else for (const o of others) {
      const gaps = [a, middle, b].map((p) => beyond(o.line, p));
      const [low, high] = [Math.min(...gaps), Math.max(...gaps)];
      if (high - low < 3 && low > EXACT && high < 10) say(`runs beside ${o.key}, ${high.toFixed(1)} away`);
      for (const p of [a, b]) for (const e of o.ends) for (const q of [e.a, e.b]) {
        if (gap(p) > EXACT && apart(p, q) > EXACT && apart(p, q) < 24 && beyond(me.line, q) > -5) say(`misses a corner of ${o.key} by ${apart(p, q).toFixed(1)}`);
      }
    }
  }
  return [...new Set(found)];
}

/** Where the pen ran on from one stroke into the next, both must end on one line: how far apart their edges are there, once the nib's marks are gone. */
export function parted(shape: Shape): { gap: number; key: string } {
  let worst = { gap: 0, key: '' };
  for (const [key, r] of shape) for (const end of [0, 1] as const) {
    const run = r.runs?.[end];
    const other = run && shape.get(run.into);
    if (!run || other?.runs?.[run.end]?.into !== key) continue;
    const back = run.end;
    const [p, q] = [tips(r)[end], tips(other)[back]];
    const sides = end !== back ? [other.a, other.b] : [other.b, other.a];
    const gap = run.how < 0.5 ? 0 : Math.max(apart(at(r.a, p), at(sides[0], q)), apart(at(r.b, p), at(sides[1], q)));
    if (gap > worst.gap) worst = { gap, key: `${key} to ${run.into}` };
  }
  return worst;
}

/** Strokes that carry straight on from an earlier one, with something else written in between: the pen would not have left. */
export function split(stage: Stage): string[] {
  const moves = stage.hand!.order.filter((entry) => !/\/\d$/.test(entry)).map((entry) => {
    const [key, back] = [entry.replace(/^-/, ''), entry.startsWith('-')];
    const path = new svgPathProperties(stage.strokes[key].d);
    const [first, last] = [0, path.getTotalLength()].map((l) => path.getPropertiesAtLength(l));
    return { key, from: back ? last : first, to: back ? first : last, way: back ? -1 : 1 };
  });
  return moves.flatMap((p, i) => moves.slice(i + 2).flatMap((q) => {
    const near = apart([p.to.x, p.to.y], [q.from.x, q.from.y]) < 25;
    const straight = p.way * q.way * (p.to.tangentX * q.from.tangentX + p.to.tangentY * q.from.tangentY) > 0.95;
    return near && straight ? [`${stage.name} ${stage.year}: ${p.key} runs on into ${q.key}, but is cut short`] : [];
  }));
}

/** Loops left in an edge that crosses itself: the fill hides them, but over a photograph the outline shows them. */
export function loops(shape: Shape): string[] {
  return [...shape].flatMap(([key, r]) => [r.a, r.b].flatMap((side) => {
    const e = unfold(side, r.fold);
    const p = Array.from({ length: e.length / 2 }, (_, i) => at(e, i)).filter((q, i, all) => !i || apart(q, all[i - 1]) > 0.01);
    // On a straight line, rounding alone can put a point on either side.
    const turn = ([a, b]: Point, [c, d]: Point, [x, y]: Point) => {
      const off = ((c - a) * (y - b) - (d - b) * (x - a)) / Math.hypot(c - a, d - b);
      return Math.abs(off) < 0.01 ? 0 : Math.sign(off);
    };
    for (let i = 0; i < p.length - 3; i++) {
      let run = 0;
      for (let j = i + 2; j < p.length - 1 && run < 260; j++) {
        run += apart(p[j - 1], p[j]);
        if (run > 6 && turn(p[i], p[i + 1], p[j]) * turn(p[i], p[i + 1], p[j + 1]) < 0 && turn(p[j], p[j + 1], p[i]) * turn(p[j], p[j + 1], p[i + 1]) < 0) return [`${key}, a loop of ${run.toFixed(0)}`];
      }
    }
    return [];
  }));
}

/** The holes in a letter, such as the eye of an e, each with its area. */
export function holes(shape: Shape): number[] {
  const [unit, size] = [5, 320]; // letter units to a pixel, pixels to a side
  const ink = [...shape].map(([, r]) => `<path d="${ribbonPath(r)}" stroke="#000" stroke-width="${r.soft}" stroke-linejoin="round"/>`);
  const view = `-${(size * unit) / 2} -1000 ${size * unit} ${size * unit}`;
  const { pixels } = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${view}">${ink.join('')}</svg>`, { font: { loadSystemFonts: false } }).render();
  const done = Uint8Array.from({ length: size * size }, (_, i) => Number(pixels[4 * i + 3] > 127));
  const found: number[] = [];
  for (let first = 0; first < done.length; first++) {
    if (done[first]) continue;
    done[first] = 1;
    const patch = [first];
    let open = false;
    for (const i of patch) {
      const [x, y] = [i % size, Math.floor(i / size)];
      if (!x || !y || x === size - 1 || y === size - 1) open = true;
      for (const j of [x ? i - 1 : i, x < size - 1 ? i + 1 : i, i - size, i + size]) if (done[j] === 0) (done[j] = 1, patch.push(j));
    }
    if (!open) found.push(patch.length * unit * unit);
  }
  return found;
}
