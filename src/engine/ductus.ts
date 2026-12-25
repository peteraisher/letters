import { svgPathProperties } from 'svg-path-properties';
import { CAP, penFor, samples, SAMPLES, strandOf, swellAt } from './ribbon';
import type { Stage } from './types';

/** Units per second for a careful book hand on a gentle curve. Real scribes were faster; this is for looking. */
const SPEED = 520;
/** Below this gap the pen stays on the page between strokes. */
const JOINED = 45;

interface Pass {
  key: string;
  strand: string;
  backwards: boolean;
  /** Carries straight on from the pass before, without lifting: together they are one stroke. */
  joined: boolean;
  start: number;
  end: number;
  /** Seconds since the pass began at which the pen reaches each point it crosses. */
  clock: number[];
  x: number[];
  y: number[];
  size: number[];
  pen: ReturnType<typeof penFor>;
}

export interface Moment {
  /** How much of each stroke is on the page, as positions along its ribbon. */
  inked: Map<string, [number, number]>;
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
    this.angle = penFor(stage.strokes[order[0].replace(/^-/, '')], stage).angle;
    let time = 0;
    for (const entry of order) {
      const backwards = entry.startsWith('-');
      const key = entry.replace(/^-/, '');
      const stroke = stage.strokes[key];
      const pen = penFor(stroke, stage);
      const path = new svgPathProperties(stroke.d);
      const length = path.getTotalLength();
      const ts = samples(path);
      if (backwards) ts.reverse();
      const at = ts.map((t) => path.getPropertiesAtLength(t * length));

      const clock = [0];
      for (let i = 1; i < SAMPLES; i++) {
        const step = Math.abs(ts[i] - ts[i - 1]) * length;
        const [p, q] = [at[i - 1], at[i]];
        const bend = Math.abs(Math.atan2(p.tangentX * q.tangentY - p.tangentY * q.tangentX, p.tangentX * q.tangentX + p.tangentY * q.tangentY));
        // The two-thirds power law of handwriting: speed falls with the cube root of curvature.
        const curve = Math.min(bend / Math.max(step, 0.5), 0.05);
        const law = Math.min(1.5, Math.cbrt(0.004 / (curve + 0.001)));
        const edge = Math.min(1, 0.35 + Math.min(Math.abs(ts[i] - ts[0]), Math.abs(ts[SAMPLES - 1] - ts[i])) * length / 90);
        clock.push(clock[i - 1] + step / (SPEED * pace * law * edge));
      }
      const last = this.passes.at(-1);
      let joined = false;
      if (last) {
        const gap = Math.hypot(at[0].x - last.x[SAMPLES - 1], at[0].y - last.y[SAMPLES - 1]);
        joined = gap <= JOINED;
        if (!joined) time += (0.18 + gap / 1400) / Math.sqrt(pace);
      }
      this.passes.push({
        key, strand: strandOf(key), backwards, joined, pen, clock,
        start: time, end: time + clock[SAMPLES - 1],
        x: at.map((p) => p.x), y: at.map((p) => p.y), size: ts.map((t) => swellAt(pen.swell, t)),
      });
      time += clock[SAMPLES - 1];
    }
    this.duration = time;
  }

  at(time: number): Moment {
    const inked: Moment['inked'] = new Map();
    let nib!: Moment['nib'];
    const place = (p: Pass, i: number, f: number, lifted = 0) => {
      const j = Math.min(i + 1, SAMPLES - 1);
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
          const [x0, y0] = [prev.x[SAMPLES - 1], prev.y[SAMPLES - 1]];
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
      if (time >= p.end || i >= SAMPLES - 1) i = SAMPLES - 1;
      else f = (t - p.clock[i]) / (p.clock[i + 1] - p.clock[i] || 1);
      const done = i + f;
      // The ribbon has the nib's own mark before and after the stroke itself.
      const end = SAMPLES - 1 + 2 * CAP;
      const reached = done >= SAMPLES - 1 ? end : CAP + done;
      inked.set(p.key, p.backwards ? [end - reached, end] : [0, reached]);
      place(p, i, f);
    });
    return { inked, nib };
  }
}
