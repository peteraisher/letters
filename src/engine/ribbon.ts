import { svgPathProperties } from 'svg-path-properties';
import type { End, Pen, Stage, Stroke } from './types';

/** A stroke as ink: matching points down its spine and its two edges. */
export interface Ribbon {
  /** x,y pairs down the path the pen took. */
  c: Float64Array;
  /** Direction of travel at each point, in radians, without jumps. */
  angle: Float64Array;
  /** x,y pairs down one edge. */
  a: Float64Array;
  /** x,y pairs down the other edge. */
  b: Float64Array;
  /** How much of each edge is serif, as x,y offsets; absent if the stroke has none. */
  serif?: { a: Float64Array; b: Float64Array };
  /** Corner softness, in units. */
  soft: number;
}

export type Shape = Map<string, Ribbon>;

export const SAMPLES = 96;
const rad = (deg: number) => (deg * Math.PI) / 180;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

export function swellAt(swell: number[] | undefined, t: number): number {
  if (!swell?.length) return 1;
  const x = t * (swell.length - 1);
  const i = Math.min(Math.floor(x), swell.length - 2);
  if (i < 0) return swell[0];
  return swell[i] + (swell[i + 1] - swell[i]) * smooth(x - i);
}

export const penFor = (stroke: Stroke, stage: Stage): Required<Omit<Pen, 'swell'>> & Pen => ({
  thin: 1, angle: 0, ...stage.pen, ...stroke,
});

/** Serif reach (1 at the tip, 0 up the stem) at a distance from the end. */
function serifAt(dist: number, { slab, bracket }: { slab: number; bracket: number }): number {
  if (dist <= slab) return 1;
  return Math.pow(1 - clamp01((dist - slab) / Math.max(bracket, 0.01)), 3);
}

/** Share of the stroke's length at sample i: denser towards the ends, where caps and serifs need it. */
export const sampleAt = (i: number) => (1 - Math.cos((Math.PI * i) / (SAMPLES - 1))) / 2;

export function inkStroke(stroke: Stroke, stage: Stage): Ribbon {
  const pen = penFor(stroke, stage);
  const ends: [End, End] = [
    { ...stage.ends, ...stroke.start },
    { ...stage.ends, ...stroke.end },
  ];
  const serif = stage.serif ?? { slab: 12, bracket: 60 };
  const path = new svgPathProperties(stroke.d);
  const length = path.getTotalLength();

  // An ellipse nib swept along the path: its reach along normal n is Mn / sqrt(n·Mn).
  const [cos, sin] = [Math.cos(rad(pen.angle)), -Math.sin(rad(pen.angle))];
  const [p, q] = [(pen.width / 2) ** 2, ((pen.width * pen.thin) / 2) ** 2];
  const [mxx, mxy, myy] = [p * cos * cos + q * sin * sin, (p - q) * cos * sin, p * sin * sin + q * cos * cos];

  const a = new Float64Array(SAMPLES * 2);
  const b = new Float64Array(SAMPLES * 2);
  const c = new Float64Array(SAMPLES * 2);
  const angle = new Float64Array(SAMPLES);
  const feet = { a: new Float64Array(SAMPLES * 2), b: new Float64Array(SAMPLES * 2) };
  for (let i = 0; i < SAMPLES; i++) {
    const t = sampleAt(i);
    const at = path.getPropertiesAtLength(t * length);
    [c[2 * i], c[2 * i + 1]] = [at.x, at.y];
    const heading = Math.atan2(at.tangentY, at.tangentX);
    angle[i] = i ? heading + Math.round((angle[i - 1] - heading) / (2 * Math.PI)) * 2 * Math.PI : heading;
    const [nx, ny] = [-at.tangentY, at.tangentX];
    const reach = Math.sqrt(nx * nx * mxx + 2 * nx * ny * mxy + ny * ny * myy) || 1e-6;
    const k = swellAt(pen.swell, t);
    let vx = ((mxx * nx + mxy * ny) / reach) * k;
    let vy = ((mxy * nx + myy * ny) / reach) * k;
    let growA = 0;
    let growB = 0;
    let [ux, uy] = [0, 0];

    ends.forEach((end, which) => {
      const dist = (which === 0 ? t : 1 - t) * length;
      const along = end.cut === undefined ? 1 : Math.abs(Math.cos(rad(end.cut)) * at.tangentX - Math.sin(rad(end.cut)) * at.tangentY);
      // A cut that runs along the stroke means nothing: crossbars ignore the stage's level feet.
      if (end.cut !== undefined && along < 0.94) {
        // Turn the edge towards the cut while keeping the stem's sides where they are.
        const zone = pen.width * 1.5 + serif.slab + serif.bracket;
        const w = smooth(1 - clamp01(dist / Math.min(zone, length / 2)));
        if (w > 0) {
          let [cx, cy] = [Math.cos(rad(end.cut)), -Math.sin(rad(end.cut))];
          const forward = cx * vx + cy * vy >= 0 ? 1 : -1;
          const size = Math.hypot(vx, vy) || 1e-6;
          let [dx, dy] = [(vx / size) * (1 - w) + cx * forward * w, (vy / size) * (1 - w) + cy * forward * w];
          const across = dx * nx + dy * ny;
          const keep = (vx * nx + vy * ny) / (Math.abs(across) < 0.2 ? 0.2 * Math.sign(across || 1) : across);
          [vx, vy] = [dx * keep, dy * keep];
          if (end.serif) {
            const f = serifAt(dist, serif);
            const [left, right] = end.serif;
            [ux, uy] = [cx, cy];
            growA += (forward > 0 ? right : -left) * f;
            growB += (forward > 0 ? -left : right) * f;
          }
        }
      }
      if (end.round) {
        const r = Math.max(Math.hypot(vx, vy), 0.01);
        if (dist < r) {
          const cap = Math.sqrt(1 - (1 - dist / r) ** 2);
          [vx, vy] = [vx * cap, vy * cap];
        }
      }
    });

    feet.a.set([ux * growA, uy * growA], 2 * i);
    feet.b.set([ux * growB, uy * growB], 2 * i);
    a[2 * i] = at.x + vx + ux * growA;
    a[2 * i + 1] = at.y + vy + uy * growA;
    b[2 * i] = at.x - vx + ux * growB;
    b[2 * i + 1] = at.y - vy + uy * growB;
  }
  ends.forEach((end, which) => {
    if (end.point !== undefined) trim(a, b, which === 0 ? 0 : SAMPLES - 1, which === 0 ? 1 : SAMPLES - 2, end.point);
  });
  return { a, b, c, angle, soft: stage.soft ?? 0, serif: ends.some((e) => e.serif) ? feet : undefined };
}

/** Slides ink that lies beyond a line through one corner of the end back onto that line. */
function trim(a: Float64Array, b: Float64Array, tip: number, inside: number, angle: number) {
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
  const [cx, cy, sign] = lean > 0 ? [ax, ay, 1] : [bx, by, -1];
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

export function inkStage(stage: Stage): Shape {
  return new Map(Object.entries(stage.strokes).map(([key, s]) => [key, inkStroke(s, stage)]));
}

/** SVG path data for a ribbon, or for the part of it between two sample positions. */
export function ribbonPath({ a, b }: Ribbon, from = 0, to = a.length / 2 - 1): string {
  if (to <= from) return '';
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
