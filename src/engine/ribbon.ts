import { svgPathProperties } from 'svg-path-properties';
import { movements } from './ductus';
import type { End, Pen, Stage, Stroke } from './types';

/** A stroke as ink: matching points down its spine and its two edges. */
export interface Ribbon {
  /** x,y pairs down the path the pen took. Here and below, the first and last CAP points draw the stroke's end. */
  c: Float64Array;
  /** Direction of travel at each point, in radians, without jumps. */
  angle: Float64Array;
  /** x,y pairs down one edge. */
  a: Float64Array;
  /** x,y pairs down the other edge. */
  b: Float64Array;
  /** How much of each edge is serif, as x,y offsets; absent if the stroke has none. */
  serif?: { a: Float64Array; b: Float64Array };
  /** Longest loop to cut out of an edge where it folds over itself in a bend, in units. */
  fold: number;
  /** Corner softness, in units. */
  soft: number;
  /** The pen: with the spine, this is all it takes to write the stroke. `size` scales it at each point. */
  nib?: Nib & { size: Float64Array };
  /** Whether a pen did write it, and its edges and ends are the nib's own. */
  written?: boolean;
  /** Where the pen ran on from this stroke's start or end into another without lifting. */
  runs?: [Run?, Run?];
}

export interface Run {
  /** The stroke it ran on into. */
  into: string;
  /** Which end of it. */
  end: 0 | 1;
  /** From 1, one movement, to 0, apart. */
  how: number;
}

export interface Nib {
  width: number;
  thin: number;
  angle: number;
}

export type Shape = Map<string, Ribbon>;

export const SAMPLES = 96;
const rad = (deg: number) => (deg * Math.PI) / 180;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** How wide the pen is a share `t` of the way along: one even curve through the given sizes, never past them. */
export function swellAt(swell: number[] | undefined, t: number): number {
  if (!swell?.length) return 1;
  const x = t * (swell.length - 1);
  const i = Math.min(Math.floor(x), swell.length - 2);
  if (i < 0) return swell[0];
  const rise = (j: number) => swell[j + 1] - swell[j];
  const slope = (j: number) => {
    if (j === 0 || j === swell.length - 1) return 0; // even at the ends, so that it carries on smoothly into the next stroke
    const [p, q] = [rise(j - 1), rise(j)];
    return p * q > 0 ? (2 * p * q) / (p + q) : 0;
  };
  const u = x - i;
  return swell[i] + smooth(u) * rise(i) + u * (1 - u) * ((1 - u) * slope(i) - u * slope(i + 1));
}

export const penFor = (stroke: Stroke, stage: Stage): Required<Omit<Pen, 'swell'>> & Pen => ({
  thin: 1, angle: 0, ...stage.pen, ...stroke,
});

/** Points that draw each end of a stroke, whether flat, round, or the nib's own mark: ends of any kind can then blend. */
export const CAP = 16;

/**
 * The point of a nib furthest along a direction, from its centre. `x` runs along the nib's edge.
 * An edged nib is straight, with slightly eased corners; any other is an ellipse.
 */
function nibReach(half: number, thick: number, nx: number, ny: number, q: number): [number, number] {
  const [u, v] = [Math.abs(half * nx), Math.abs(thick * ny)];
  const h = Math.pow(u ** q + v ** q, 1 / q) || 1e-6;
  return [Math.sign(nx) * half * (u / h) ** (q - 1), Math.sign(ny) * thick * (v / h) ** (q - 1)];
}

/** How round the nib of a printed form is. */
export const ROUND = 2;
/** 2 for a round nib; near 1 for one with a straight edge. In a morph from one to the other, the change is gradual. */
export const bluntness = (thin: number) => 1.15 + 0.85 * clamp01((thin - 0.45) / 0.05);

/** From the middle of a tilted nib to its furthest point in a direction. */
function reachOf({ width, thin, angle }: Nib, q: number) {
  const [cos, sin] = [Math.cos(rad(angle)), -Math.sin(rad(angle))];
  return (nx: number, ny: number, size: number): [number, number] => {
    const half = (width / 2) * size;
    const [x, y] = nibReach(half, half * thin, nx * cos + ny * sin, ny * cos - nx * sin, q);
    return [x * cos - y * sin, x * sin + y * cos];
  };
}

/** Writes a stroke: a nib, held at its angle, drawn down a spine. Ends in the nib's own mark. */
export function write(spine: Float64Array, nib: Nib, size: Float64Array, soft: number, headings?: Float64Array, blunt = bluntness(nib.thin)): Ribbon {
  const n = spine.length / 2;
  const reach = reachOf(nib, blunt);
  const angle = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let heading = headings?.[i];
    if (heading === undefined) {
      // The direction between neighbours, looking further if they lie on one spot.
      let [j, k] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
      while (Math.hypot(spine[2 * k] - spine[2 * j], spine[2 * k + 1] - spine[2 * j + 1]) < 0.5 && (j > 0 || k < n - 1)) [j, k] = [Math.max(0, j - 1), Math.min(n - 1, k + 1)];
      heading = Math.atan2(spine[2 * k + 1] - spine[2 * j + 1], spine[2 * k] - spine[2 * j]);
    }
    angle[i] = i ? heading + Math.round((angle[i - 1] - heading) / (2 * Math.PI)) * 2 * Math.PI : heading;
  }
  const total = n + 2 * CAP;
  const out = { a: new Float64Array(2 * total), b: new Float64Array(2 * total), c: new Float64Array(2 * total), angle: new Float64Array(total), size: new Float64Array(total) };
  const put = (at: number, i: number, a: number[], b: number[]) => {
    out.a.set(a, 2 * at);
    out.b.set(b, 2 * at);
    out.c.set([spine[2 * i], spine[2 * i + 1]], 2 * at);
    out.angle[at] = angle[i];
    out.size[at] = size[i];
  };
  for (let i = 0; i < n; i++) {
    const [vx, vy] = reach(-Math.sin(angle[i]), Math.cos(angle[i]), size[i]);
    put(CAP + i, i, [spine[2 * i] + vx, spine[2 * i + 1] + vy], [spine[2 * i] - vx, spine[2 * i + 1] - vy]);
  }
  for (const [i, way] of [[0, -1], [n - 1, 1]]) {
    // The whole nib rests on the page where a stroke begins and ends: once round it, from one edge to the other.
    const [tx, ty, nx, ny] = [Math.cos(angle[i]) * way, Math.sin(angle[i]) * way, -Math.sin(angle[i]), Math.cos(angle[i])];
    const rim = evenly(Array.from({ length: 61 }, (_, j) => {
      const [f, g] = [Math.sin((j * Math.PI) / 60), Math.cos((j * Math.PI) / 60)];
      const [x, y] = reach(nx * g + tx * f, ny * g + ty * f, size[i]);
      return [spine[2 * i] + x, spine[2 * i + 1] + y];
    }), 2 * CAP + 1);
    for (let j = 0; j < CAP; j++) put(way < 0 ? CAP - 1 - j : CAP + n + j, i, rim[j + 1], rim[2 * CAP - 1 - j]);
  }
  const { size: sizes, ...edges } = out;
  return { ...edges, fold: nib.width * 2, soft, nib: { ...nib, size: sizes }, written: true };
}

/** The nib's outline as SVG path data, lying flat. */
export function nibPath(half: number, thick: number): string {
  const points = Array.from({ length: 72 }, (_, i) => nibReach(half, thick, Math.cos(rad(i * 5 + 0.1)), Math.sin(rad(i * 5 + 0.1)), bluntness(thick / half)));
  return `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
}

/** Serif reach (1 at the tip, 0 up the stem) at a distance from the end. */
function serifAt(dist: number, { slab, bracket }: { slab: number; bracket: number }): number {
  if (dist <= slab) return 1;
  return Math.pow(1 - clamp01((dist - slab) / Math.max(bracket, 0.01)), 3);
}

/** Shares of a stroke's length to sample: denser towards the ends, and with one either side of every sharp corner. */
export function samples(path: InstanceType<typeof svgPathProperties>): number[] {
  const ts = Array.from({ length: SAMPLES }, (_, i) => (1 - Math.cos((Math.PI * i) / (SAMPLES - 1))) / 2);
  const length = path.getTotalLength();
  const parts = path.getParts();
  let done = 0;
  parts.slice(0, -1).forEach((part, n) => {
    done += part.length;
    const [p, q] = [part.getTangentAtLength(part.length), parts[n + 1].getTangentAtLength(0)];
    if (p.x * q.x + p.y * q.y > 0.95) return;
    const i = ts.findLastIndex((t) => t * length < done);
    if (i < 1 || i > SAMPLES - 3) return;
    [ts[i], ts[i + 1]] = [(done - 0.01) / length, (done + 0.01) / length];
  });
  return ts;
}

/** At most this many samples draw a sharp corner. */
const TURN = 9;
/** A sharper turn than this would run out into a spike. */
const MITRE = rad(120);

/** Where to sample a stroke that no pen wrote, between its round ends. Each sharp corner gets samples of its own, `turn` of the way round it. */
function stops(path: InstanceType<typeof svgPathProperties>, [first, last]: number[]) {
  const length = path.getTotalLength();
  const parts = path.getParts();
  let done = 0;
  const sharp = parts.slice(0, -1).flatMap((part, n) => {
    done += part.length;
    const [p, q] = [part.getTangentAtLength(part.length), parts[n + 1].getTangentAtLength(0)];
    if (p.x * q.x + p.y * q.y > 0.95 || done <= first || done >= length - last) return [];
    return [{ s: done, from: Math.atan2(p.y, p.x), by: Math.atan2(p.x * q.y - p.y * q.x, p.x * q.x + p.y * q.y) }];
  });
  // The corners take half the samples at most, so that the curves between them stay smooth.
  const each = Math.min(TURN, Math.floor(SAMPLES / 2 / Math.max(1, sharp.length)));
  const rest = SAMPLES - each * sharp.length;
  const at: { s: number; turn?: number; from?: number; by?: number }[] = [
    ...Array.from({ length: rest }, (_, i) => ({ s: first + ((1 - Math.cos((Math.PI * i) / (rest - 1))) / 2) * (length - first - last) })),
    ...sharp.flatMap((corner) => Array.from({ length: each }, (_, k) => ({ ...corner, turn: k / (each - 1) }))),
  ].sort((x, y) => x.s - y.s);
  return at;
}

/** `runs` says whether the stroke runs on into another, or turns a corner into it, at its start and at its end. */
export function inkStroke(stroke: Stroke, stage: Stage, runs: [boolean, boolean] = [false, false]): Ribbon {
  const pen = penFor(stroke, stage);
  const ends: [End, End] = [
    { ...stage.ends, ...stroke.start },
    { ...stage.ends, ...stroke.end },
  ];
  const serif = stage.serif ?? { slab: 12, bracket: 60 };
  const path = new svgPathProperties(stroke.d);
  const length = path.getTotalLength();

  if (stage.hand) {
    const at = samples(path).map((t) => ({ t, ...path.getPropertiesAtLength(t * length) }));
    return write(
      Float64Array.from(at.flatMap(({ x, y }) => [x, y])), { width: pen.width, thin: pen.thin, angle: pen.angle },
      Float64Array.from(at, ({ t }) => swellAt(pen.swell, t)), stage.soft ?? 0, Float64Array.from(at, (p) => Math.atan2(p.tangentY, p.tangentX)),
    );
  }

  // The nib swept along the path: the ink's edges are the nib's furthest points to either side.
  const reach = reachOf(pen, ROUND);

  const a = new Float64Array(SAMPLES * 2);
  const b = new Float64Array(SAMPLES * 2);
  const c = new Float64Array(SAMPLES * 2);
  const angle = new Float64Array(SAMPLES);
  // A round end is drawn past the last sample.
  const rounding = ends.map((end, which) => {
    if (!end.round) return 0;
    const { tangentX, tangentY } = path.getPropertiesAtLength(which * length);
    return Math.min(Math.hypot(...reach(-tangentY, tangentX, swellAt(pen.swell, which))), length * 0.49);
  });
  // So the samples stop short of it, unless the stroke runs on: then it is as wide as ever where it meets the next.
  const inset = rounding.map((r, which) => (runs[which] ? 0 : r));
  const spots = stops(path, inset);
  const ts = spots.map(({ s }) => s / length);
  const feet = { a: new Float64Array(SAMPLES * 2), b: new Float64Array(SAMPLES * 2) };
  for (let i = 0; i < SAMPLES; i++) {
    const at = path.getPropertiesAtLength(ts[i] * length);
    [c[2 * i], c[2 * i + 1]] = [at.x, at.y];
    const { turn, from = 0, by = 0 } = spots[i];
    const heading = turn === undefined ? Math.atan2(at.tangentY, at.tangentX) : from + by * turn;
    angle[i] = i ? heading + Math.round((angle[i - 1] - heading) / (2 * Math.PI)) * 2 * Math.PI : heading;
    const side = (way: number) => reach(-Math.sin(way), Math.cos(way), swellAt(pen.swell, ts[i]));
    let [vx, vy] = side(heading);
    if (turn !== undefined && !ends.some((e) => e.round) && Math.abs(by) < MITRE) {
      // A tool with round ends turns round, as the nib does; without them, both edges run on until they meet.
      const [[px, py], [qx, qy]] = [side(from), side(from + by)];
      const on = ((qx - px) * Math.sin(from + by) - (qy - py) * Math.cos(from + by)) / Math.sin(by);
      [vx, vy] = [px + Math.cos(from) * on, py + Math.sin(from) * on];
    }
    a.set([at.x + vx, at.y + vy], 2 * i);
    b.set([at.x - vx, at.y - vy], 2 * i);
  }
  ends.forEach((end, which) => {
    if (end.cut === undefined) return;
    const tip = which === 0 ? 0 : SAMPLES - 1;
    const [cx, cy] = [Math.cos(rad(end.cut)), -Math.sin(rad(end.cut))];
    const [tx, ty] = [Math.cos(angle[tip]), Math.sin(angle[tip])];
    // A cut that runs along the stroke means nothing: crossbars ignore the stage's level feet.
    if (Math.abs(cx * tx + cy * ty) >= 0.94) return;
    const shape = { ...serif, bracket: end.bracket ?? serif.bracket };
    const zone = Math.min(pen.width * 1.5 + shape.slab + shape.bracket, length / 2);
    const dist = ts.map((t) => (which === 0 ? t : 1 - t) * length);
    // Each edge ends on the line of the cut: its points slide along it, never off it.
    slide(a, tip, [c[2 * tip], c[2 * tip + 1], cx, cy], dist, zone);
    slide(b, tip, [c[2 * tip], c[2 * tip + 1], cx, cy], dist, zone);
    if (!end.serif) return;
    const forward = cx * -ty + cy * tx >= 0;
    const [left, right] = end.serif;
    dist.forEach((d, i) => {
      if (d >= zone) return;
      const f = serifAt(d, shape);
      const [ga, gb] = forward ? [right * f, -left * f] : [-left * f, right * f];
      for (const [k, u] of [cx, cy].entries()) {
        feet.a[2 * i + k] += u * ga;
        feet.b[2 * i + k] += u * gb;
      }
    });
  });
  for (let i = 0; i < 2 * SAMPLES; i++) {
    a[i] += feet.a[i];
    b[i] += feet.b[i];
  }
  ends.forEach((end, which) => {
    if (end.point !== undefined) trim(a, b, which === 0 ? 0 : SAMPLES - 1, which === 0 ? 1 : SAMPLES - 2, end.point, end.flat);
  });

  const ink = { a: [...a], b: [...b], c: [...c], angle: [...angle], fa: [...feet.a], fb: [...feet.b] };
  ends.forEach((end, which) => {
    const i = which === 0 ? 0 : SAMPLES - 1;
    const at = (e: Float64Array) => [e[2 * i], e[2 * i + 1]];
    const out = which === 0 ? -1 : 1;
    const [tx, ty] = [Math.cos(angle[i]) * out, Math.sin(angle[i]) * out];
    const [o, l, r, fl, fr] = [at(c), at(a), at(b), at(feet.a), at(feet.b)];
    // Once round the end, from one edge to the other.
    const rim = [l, ...Array.from({ length: 59 }, (_, j) => {
      const [f, g] = [Math.sin(((j + 1) * Math.PI) / 60), Math.cos(((j + 1) * Math.PI) / 60)];
      if (end.round) return [o[0] + (l[0] - o[0]) * g + tx * rounding[which] * f, o[1] + (l[1] - o[1]) * g + ty * rounding[which] * f];
      return l;
    }), r];
    const round = evenly(rim, 2 * CAP + 1);
    const cap = Array.from({ length: CAP }, (_, j) => {
      const share = (j + 1) / CAP;
      return { a: round[j + 1], b: round[2 * CAP - 1 - j], c: o, angle: [angle[i]], fa: halfway(fl, fr, fl, share), fb: halfway(fl, fr, fr, share) };
    });
    if (which === 0) cap.reverse();
    for (const side of ['a', 'b', 'c', 'angle', 'fa', 'fb'] as const) {
      const extra = cap.flatMap((p) => p[side]);
      ink[side] = which === 0 ? [...extra, ...ink[side]] : [...ink[side], ...extra];
    }
  });
  const sizes = ts.map((t) => swellAt(pen.swell, t));
  const size = Float64Array.from([...Array(CAP).fill(sizes[0]), ...sizes, ...Array(CAP).fill(sizes.at(-1))]);
  return {
    nib: { width: pen.width, thin: pen.thin, angle: pen.angle, size },
    a: Float64Array.from(ink.a), b: Float64Array.from(ink.b), fold: pen.width * 3 + (spots.some(({ by = 0 }) => Math.abs(by) > MITRE) ? 120 : 60), // a hairpin leaves a longer loop
    c: Float64Array.from(ink.c), angle: Float64Array.from(ink.angle), soft: stage.soft ?? 0,
    serif: ends.some((e) => e.serif) ? { a: Float64Array.from(ink.fa), b: Float64Array.from(ink.fb) } : undefined,
  };
}

/** Brings the end of an edge to a line, given by a point and a direction, by moving points along the edge; past its tip it runs on straight. */
function slide(edge: Float64Array, tip: number, [ox, oy, cx, cy]: number[], dist: number[], zone: number) {
  const step = tip ? -1 : 1;
  const n = edge.length / 2;
  // The edge from its tip inwards, with the distance walked.
  const line = Array.from({ length: n }, (_, i) => [edge[2 * (tip + i * step)], edge[2 * (tip + i * step) + 1]]);
  const run = [0];
  for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const side = ([x, y]: number[]) => (x - ox) * cy - (y - oy) * cx;
  const along = (s: number) => {
    let i = 1;
    while (i < n - 1 && run[i] < s) i++;
    const f = (s - run[i - 1]) / (run[i] - run[i - 1] || 1);
    return line[i].map((v, k) => line[i - 1][k] + (v - line[i - 1][k]) * f);
  };
  // Where the edge, or the straight line it leaves along, meets the cut.
  let move = 0;
  const inwards = side(line[1]) - side(line[0]);
  if (side(line[0]) * inwards < 0) {
    const i = line.findIndex((p, k) => k > 0 && side(p) * side(line[0]) <= 0);
    if (i < 0) return;
    move = run[i - 1] + (run[i] - run[i - 1]) * (side(line[i - 1]) / (side(line[i - 1]) - side(line[i])));
  } else if (inwards) move = (-side(line[0]) / inwards) * run[1];
  const moved = line.map((_, i) => along(run[i] + move * smooth(1 - clamp01(dist[tip + i * step] / zone))));
  moved.forEach((p, i) => edge.set(p, 2 * (tip + i * step)));
}

/** Points at equal distances along a line of points, its two ends included. */
function evenly(line: number[][], count: number): number[][] {
  const run = [0];
  for (let i = 1; i < line.length; i++) run.push(run[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  let i = 1;
  return Array.from({ length: count }, (_, n) => {
    const at = (n / (count - 1)) * run[run.length - 1];
    while (i < line.length - 1 && run[i] < at) i++;
    const f = Math.min(1, (at - run[i - 1]) / (run[i] - run[i - 1] || 1));
    return line[i].map((v, k) => line[i - 1][k] + (v - line[i - 1][k]) * f);
  });
}

/** From a point towards the middle of a flat end. */
const halfway = (l: number[], r: number[], from: number[], share: number) =>
  from.map((v, k) => v + ((l[k] + r[k]) / 2 - v) * share);

/** Inside a tight bend an edge crosses itself and doubles back. Cuts loops up to a given length off where they cross. */
export function unfold(raw: Float64Array, longest: number) {
  if (!longest) return raw;
  const e = raw.slice();
  const n = e.length / 2;
  for (let i = 0; i < n - 3; i++) {
    let far = i + 1;
    for (let run = 0; far < n - 2 && run < longest; far++) run += Math.hypot(e[2 * far + 2] - e[2 * far], e[2 * far + 3] - e[2 * far + 1]);
    for (let j = far; j > i + 1; j--) {
      const [x, y, dx, dy] = [e[2 * i], e[2 * i + 1], e[2 * i + 2] - e[2 * i], e[2 * i + 3] - e[2 * i + 1]];
      const [u, v, du, dv] = [e[2 * j], e[2 * j + 1], e[2 * j + 2] - e[2 * j], e[2 * j + 3] - e[2 * j + 1]];
      const cross = dx * dv - dy * du;
      if (Math.abs(cross) < 1e-9) continue;
      const s = ((u - x) * dv - (v - y) * du) / cross;
      const t = ((u - x) * dy - (v - y) * dx) / cross;
      if (s < 0 || s > 1 || t < 0 || t > 1) continue;
      for (let k = i + 1; k <= j; k++) [e[2 * k], e[2 * k + 1]] = [x + dx * s, y + dy * s];
      break;
    }
  }
  return e;
}

/** Slides ink that lies beyond a line through one corner of the end back onto that line. */
function trim(a: Float64Array, b: Float64Array, tip: number, inside: number, angle: number, flat = 0) {
  const at = (e: Float64Array, i: number) => [e[2 * i], e[2 * i + 1]] as const;
  // Along the end's edge, then along the trimming line, pointed into the stroke.
  const [ax, ay] = at(a, tip);
  const [bx, by] = at(b, tip);
  let [lx, ly] = [Math.cos(rad(angle)), -Math.sin(rad(angle))];
  const [ix, iy] = [a[2 * inside] + b[2 * inside] - ax - bx, a[2 * inside + 1] + b[2 * inside + 1] - ay - by];
  if (lx * ix + ly * iy < 0) [lx, ly] = [-lx, -ly];
  const [ex, ey] = [bx - ax, by - ay];
  // Start from the corner whose line crosses the stroke, not the one whose line leaves it.
  const lean = (lx * iy - ly * ix) / (ex * iy - ey * ix || 1);
  const sign = lean > 0 ? 1 : -1;
  const kept = (sign * flat) / (Math.hypot(ex, ey) || 1);
  const [cx, cy] = [(sign > 0 ? ax : bx) + ex * kept, (sign > 0 ? ay : by) + ey * kept];
  const across = (ex * ly - ey * lx) * sign;
  for (const e of [a, b]) {
    for (let i = 0; i < SAMPLES; i++) {
      const [x, y] = at(e, i);
      const over = ((x - cx) * ly - (y - cy) * lx) / across;
      if (over > 0) {
        e[2 * i] = x - ex * sign * over;
        e[2 * i + 1] = y - ey * sign * over;
      }
    }
  }
}

type Tip = Omit<Run, 'how'>;
/** Where soft ink has square ends that meet, they overlap by that softness: a thin line across the stroke, unless they are joined. */
const SOFT = 1.5;
/**
 * The ends of a form that no pen wrote where strokes may be joined, and how two of them meet: by how much the line turns there, if they do.
 * Those are the round ones, and in soft ink the plain square ones.
 */
function openTips(stage: Stage) {
  if (stage.hand) return { tips: [], turn: () => undefined };
  const tips = Object.entries(stage.strokes).flatMap(([into, stroke]) => {
    const path = new svgPathProperties(stroke.d);
    const { width } = penFor(stroke, stage);
    // One that nearly comes back to where it began would fill its own eye if it were any longer.
    const [from, to] = [path.getPointAtLength(0), path.getPointAtLength(path.getTotalLength())];
    return ([0, 1] as const).flatMap((end) => {
      const { round = false, cut, serif, point } = { ...stage.ends, ...(end ? stroke.end : stroke.start) };
      if (!round && ((stage.soft ?? 0) < SOFT || [cut, serif, point].some((v) => v !== undefined))) return [];
      const { x, y, tangentX, tangentY } = path.getPropertiesAtLength(end * path.getTotalLength());
      return [{ into, end, round, x, y, ring: path.getTotalLength() > 2 * width, loop: path.getTotalLength() > 2 * width && Math.hypot(from.x - to.x, from.y - to.y) < width, out: Math.atan2(tangentY, tangentX) + (end ? 0 : Math.PI) }];
    });
  });
  type T = (typeof tips)[number];
  return { tips, turn: (p: T, q: T) => (p === q || p.round !== q.round || (p.into === q.into && !(p.round && p.ring)) || Math.hypot(p.x - q.x, p.y - q.y) > 3 ? undefined : Math.acos(Math.min(1, Math.max(-1, -Math.cos(p.out - q.out)))) / rad(1)) };
}

/** Where two such ends meet and go the same way: one line, in two inks, or a ring that closes. */
export function joints(stage: Stage): [Tip, Tip][] {
  const { tips, turn } = openTips(stage);
  const pairs = tips.flatMap((p, i) => tips.slice(i + 1).filter((q) => (turn(p, q) ?? 90) < 6).map((q) => [p, q] as [Tip, Tip]));
  // Rings close first: whatever touches one there is not part of its line.
  const met = new Set<Tip>();
  return pairs.sort((m, n) => Number(n[0].into === n[1].into) - Number(m[0].into === m[1].into)).filter(([p, q]) => !met.has(p) && !met.has(q) && met.add(p).add(q));
}

/** Round ends that meet at a corner. Each is centred on it, or there would be a neck, or two lobes side by side. */
export function corners(stage: Stage): Tip[] {
  const { tips, turn } = openTips(stage);
  return tips.filter((p) => tips.some((q) => p.round && p.into !== q.into && (turn(p, q) ?? 180) < 150) && !p.loop);
}

export function inkStage(stage: Stage): Shape {
  const one = joints(stage);
  const full = [...one.flat(), ...corners(stage)];
  const meets = (key: string, end: 0 | 1) => full.some((e) => e.into === key && e.end === end);
  const shape: Shape = new Map(Object.entries(stage.strokes).map(([key, s]) => [key, inkStroke(s, stage, [meets(key, 0), meets(key, 1)])]));
  // A ring in one ink needs no more than that. Two strokes stop at the line where they meet.
  for (const [p, q] of one) if (p.into !== q.into) for (const [here, there] of [[p, q], [q, p]]) (shape.get(here.into)!.runs ??= [])[here.end] = { into: there.into, end: there.end, how: 1 };
  // Strokes written one after the other that meet, going the same way with the same nib, are one movement.
  const moves = stage.hand ? movements(stage) : [];
  moves.slice(1).forEach((next, i) => {
    const [end, start] = [moves[i].on.at(-1)!, next.on[0]];
    // Only at the tips of both: where two pulls of one stroke meet, or in the middle of one, nothing runs on.
    if (moves[i].key === next.key || ![end, start].every((n) => n === 0 || n === SAMPLES - 1)) return;
    const [p, q] = [{ key: moves[i].key, back: end === 0 }, { key: next.key, back: start !== 0 }];
    const [r, s] = [shape.get(p.key)!, shape.get(q.key)!];
    const [out, into] = [p.back ? CAP : r.angle.length - 1 - CAP, q.back ? s.angle.length - 1 - CAP : CAP];
    const gap = Math.hypot(r.c[2 * out] - s.c[2 * into], r.c[2 * out + 1] - s.c[2 * into + 1]);
    const turn = Math.cos(r.angle[out] - s.angle[into]) * (p.back === q.back ? 1 : -1);
    if (gap > 3 || turn < 0.995 || r.nib?.angle !== s.nib?.angle) return;
    const [last, first] = [p.back ? 0 : 1, q.back ? 1 : 0] as const;
    (r.runs ??= [])[last] = { into: q.key, end: first, how: 1 };
    (s.runs ??= [])[first] = { into: p.key, end: last, how: 1 };
  });
  return shape;
}

/** The line on which a stroke's own ink begins or ends, before the nib's mark: from one edge to the other, and the way out of it. */
export function brink({ c, angle, a, b }: Ribbon, end: 0 | 1) {
  const i = end ? angle.length - 1 - CAP : CAP;
  const [dx, dy] = [b[2 * i] - a[2 * i], b[2 * i + 1] - a[2 * i + 1]];
  const width = Math.hypot(dx, dy) || 1;
  const way = angle[i] + (end ? 0 : Math.PI);
  const side = Math.cos(way) * dy - Math.sin(way) * dx < 0 ? -1 : 1;
  return { x: c[2 * i], y: c[2 * i + 1], width, along: [dx / width, dy / width], out: [(side * dy) / width, (-side * dx) / width] };
}

/** The part of a ribbon that is on show: where it runs on into another stroke, it has no end of its own. */
export const shown = ({ runs, a }: Ribbon): [number, number] => [runs?.[0] ? CAP : 0, a.length / 2 - 1 - (runs?.[1] ? CAP : 0)];

/** SVG path data for a ribbon, or for the part of it between two sample positions. */
export function ribbonPath(ink: Ribbon, from = 0, to = ink.a.length / 2 - 1): string {
  if (to <= from) return '';
  const [a, b] = [unfold(ink.a, ink.fold), unfold(ink.b, ink.fold)];
  const marks = [from];
  for (let i = Math.floor(from) + 1; i < to; i++) marks.push(i);
  marks.push(to);
  const at = (e: Float64Array, x: number) => {
    const i = Math.min(Math.floor(x), a.length / 2 - 2);
    const f = x - i;
    return `${(e[2 * i] * (1 - f) + e[2 * i + 2] * f).toFixed(1)} ${(e[2 * i + 1] * (1 - f) + e[2 * i + 3] * f).toFixed(1)}`;
  };
  return `M${[...marks.map((x) => at(a, x)), ...marks.reverse().map((x) => at(b, x))].join('L')}Z`;
}

export const strandOf = (key: string) => key.split('.')[0];
