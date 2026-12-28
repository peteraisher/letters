import { svgPathProperties } from 'svg-path-properties';
import { CAP, penFor, samples, SAMPLES, strandOf, swellAt } from './ribbon';
import type { Stage } from './types';

/** Units per second for a careful book hand on a gentle curve. Real scribes were faster; this is for looking. */
const SPEED = 520;
/** Below this gap the pen stays on the page between strokes. */
const JOINED = 45;

/** A nib thinner than this, for its width, is broad: it can be pulled, but not pushed. */
export const BROAD = 0.5;
/** The stroke that an entry of the order is about: `-top` is top from its end, `top/1` the first pull of it. */
export const strokeOf = (entry: string) => entry.replace(/^-|\/\d$/g, '');
/** So much a pen may give way upwards, in units: the turn of a curve, or a hair at the end of it. */
export const GIVE = 15;

/** How far down a point lies for a pen held at this angle, square to its edge. A pull goes down, a push goes up. */
export const below = (x: number, y: number, angle: number) => {
  const a = (angle * Math.PI) / 180;
  return x * Math.sin(a) + y * Math.cos(a);
};

/** Cuts a line where it turns from down to up or from up to down, seen from the nib. Each part is a pair of indices, in the direction in which the pen is pulled. */
const pulls = (down: number[]): [number, number][] => {
  const cuts = [0];
  let [top, low, way] = [0, 0, 0];
  down.forEach((d, i) => {
    if (d > down[low]) low = i;
    if (d < down[top]) top = i;
    if (way >= 0 && d < down[low] - GIVE) {
      if (way > 0 || low > 0 && down[low] - down[0] > GIVE) cuts.push(low);
      [way, top] = [-1, i];
    } else if (way <= 0 && d > down[top] + GIVE) {
      if (way < 0 || top > 0 && down[0] - down[top] > GIVE) cuts.push(top);
      [way, low] = [1, i];
    }
  });
  cuts.push(down.length - 1);
  return cuts.slice(1).map((to, n) => (down[to] < down[cuts[n]] - GIVE ? [to, cuts[n]] : [cuts[n], to]));
};

interface Movement {
  key: string;
  pen: ReturnType<typeof penFor>;
  length: number;
  /** The samples of the whole stroke, as it lies in the file: how far along each is, and where. */
  all: number[];
  spots: ReturnType<InstanceType<typeof svgPathProperties>['getPropertiesAtLength']>[];
  /** Those that this movement crosses, in the order in which the pen does. */
  on: number[];
}

/** What the pen does, one pull after the other. */
export function movements(stage: Stage): Movement[] {
  const moves: Movement[] = [];
  for (const entry of stage.hand!.order) {
    const backwards = entry.startsWith('-');
    const key = strokeOf(entry);
    const only = entry.match(/\/(\d)$/)?.[1];
    const pen = penFor(stage.strokes[key], stage);
    const path = new svgPathProperties(stage.strokes[key].d);
    const length = path.getTotalLength();
    const all = samples(path);
    const spots = all.map((t) => path.getPropertiesAtLength(t * length));
    const way = all.map((_, i) => (backwards ? SAMPLES - 1 - i : i));
    const parts: [number, number][] = pen.thin < BROAD ? pulls(way.map((i) => below(spots[i].x, spots[i].y, pen.angle))) : [[0, SAMPLES - 1]];
    // Go on from where the pen is, if one end of the stroke is there.
    const before = moves.at(-1);
    const tip = before?.spots[before.on.at(-1)!];
    const far = ([i]: [number, number]) => (tip ? Math.hypot(spots[way[i]].x - tip.x, spots[way[i]].y - tip.y) : 0);
    if (!only && far(parts.at(-1)!) < Math.min(JOINED, far(parts[0]))) parts.reverse();
    for (const [from, to] of only ? parts.slice(+only - 1, +only) : parts) {
      const step = from < to ? 1 : -1;
      moves.push({ key, pen, length, all, spots, on: Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => way[from + i * step]) });
    }
  }
  return moves;
}

interface Pass {
  key: string;
  strand: string;
  /** Carries straight on from the pass before, without lifting: together they are one stroke. */
  joined: boolean;
  start: number;
  end: number;
  /** Seconds since the pass began at which the pen reaches each point it crosses. */
  clock: number[];
  /** Where on the whole stroke, as it lies in the file, each of those points is. */
  on: number[];
  x: number[];
  y: number[];
  size: number[];
  pen: ReturnType<typeof penFor>;
}

export interface Moment {
  /** The stretches of each stroke that are on the page, as positions along its ribbon. A stroke pulled from both ends has two until they meet. */
  inked: Map<string, [number, number][]>;
  nib: { x: number; y: number; rx: number; ry: number; angle: number; lifted: number; strand: string };
}

/** The movement that wrote a form: order, direction, lifts, and speed. */
export class Ductus {
  readonly passes: Pass[] = [];
  readonly duration: number;
  readonly angle: number;
  readonly tool: string;

  constructor(stage: Stage) {
    const { order, pace = 1, tool } = stage.hand!;
    this.tool = tool;
    this.angle = penFor(stage.strokes[strokeOf(order[0])], stage).angle;
    let time = 0;
    for (const { key, pen, length, all, spots, on } of movements(stage)) {
      time = this.pull(key, pen, pace, length, on.map((i) => all[i]), on.map((i) => spots[i]), on, time);
    }
    this.duration = time;
  }

  /** Adds one movement of the pen, and says when it is over. */
  private pull(key: string, pen: Pass['pen'], pace: number, length: number, ts: number[], at: ReturnType<InstanceType<typeof svgPathProperties>['getPropertiesAtLength']>[], on: number[], time: number) {
    const clock = [0];
    for (let i = 1; i < ts.length; i++) {
      const step = Math.abs(ts[i] - ts[i - 1]) * length;
      const [p, q] = [at[i - 1], at[i]];
      const bend = Math.abs(Math.atan2(p.tangentX * q.tangentY - p.tangentY * q.tangentX, p.tangentX * q.tangentX + p.tangentY * q.tangentY));
      // The two-thirds power law of handwriting: speed falls with the cube root of curvature.
      const curve = Math.min(bend / Math.max(step, 0.5), 0.05);
      const law = Math.min(1.5, Math.cbrt(0.004 / (curve + 0.001)));
      const edge = Math.min(1, 0.35 + Math.min(Math.abs(ts[i] - ts[0]), Math.abs(ts.at(-1)! - ts[i])) * length / 90);
      clock.push(clock[i - 1] + step / (SPEED * pace * law * edge));
    }
    const last = this.passes.at(-1);
    let joined = false;
    if (last) {
      const gap = Math.hypot(at[0].x - last.x.at(-1)!, at[0].y - last.y.at(-1)!);
      joined = gap <= JOINED;
      if (!joined) time += (0.18 + gap / 1400) / Math.sqrt(pace);
    }
    const end = time + clock.at(-1)!;
    this.passes.push({
      key, strand: strandOf(key), joined, pen, clock, on, start: time, end,
      x: at.map((p) => p.x), y: at.map((p) => p.y), size: ts.map((t) => swellAt(pen.swell, t)),
    });
    return end;
  }

  at(time: number): Moment {
    const inked: Moment['inked'] = new Map();
    let nib!: Moment['nib'];
    const place = (p: Pass, i: number, f: number, lifted = 0) => {
      const j = Math.min(i + 1, p.x.length - 1);
      const mix = (v: number[]) => v[i] + (v[j] - v[i]) * f;
      const w = (p.pen.width / 2) * mix(p.size);
      nib = { x: mix(p.x), y: mix(p.y), rx: w, ry: w * p.pen.thin, angle: p.pen.angle, lifted, strand: p.strand };
    };
    this.passes.forEach((p, n) => {
      if (time < p.start) {
        const prev = this.passes[n - 1];
        if (prev && time >= prev.end && p.start > prev.end) {
          // In the air, on the way to the next stroke.
          const t = (time - prev.end) / (p.start - prev.end);
          const s = t * t * (3 - 2 * t);
          const [x0, y0] = [prev.x.at(-1)!, prev.y.at(-1)!];
          place(p, 0, 0, Math.sin(Math.PI * t));
          nib.x = x0 + (p.x[0] - x0) * s;
          nib.y = y0 + (p.y[0] - y0) * s;
        } else if (n === 0) place(p, 0, 0);
        return;
      }
      const t = time - p.start;
      let i = p.clock.findLastIndex((c) => c <= t);
      let f = 0;
      // Rounding can leave the clock a hair short of the end, and the stroke without its last mark.
      const over = time >= p.end || i >= p.on.length - 1;
      if (over) i = p.on.length - 1;
      else f = (t - p.clock[i]) / (p.clock[i + 1] - p.clock[i] || 1);
      // The ribbon has the nib's own mark before and after the stroke itself.
      const edge = (n: number) => (n <= 0 ? 0 : n >= SAMPLES - 1 ? SAMPLES - 1 + 2 * CAP : CAP + n);
      const [first, way] = [p.on[0], Math.sign(p.on.at(-1)! - p.on[0])];
      const reached = over ? edge(p.on.at(-1)!) : CAP + p.on[i] + f * way;
      const spans = [...(inked.get(p.key) ?? []), [Math.min(edge(first), reached), Math.max(edge(first), reached)] as [number, number]].sort((q, r) => q[0] - r[0]);
      inked.set(p.key, spans.slice(1).reduce((all, [from, to]) => {
        const last = all.at(-1)!;
        if (from > last[1]) all.push([from, to]);
        else last[1] = Math.max(last[1], to);
        return all;
      }, [spans[0]]));
      place(p, i, f);
    });
    return { inked, nib };
  }
}
