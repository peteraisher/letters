import { interpolateRgb } from 'd3-interpolate';
import { morph } from './morph';
import { inkStage, type Shape } from './ribbon';
import type { LetterFile, Stage } from './types';

/** How many points along a stroke tell how far it has to go. */
const PROBE = 24;
/** Even a small change takes a moment. In units. */
const LEAST = 40;

/** The furthest any part of a stroke that both shapes have must travel. */
const way = (a: Shape, b: Shape) => {
  let most = 0;
  for (const [key, { c }] of a) {
    const d = b.get(key)?.c;
    if (!d) continue;
    for (let i = 0; i <= PROBE; i++) {
      const [m, n] = [c, d].map((e) => 2 * Math.round((i / PROBE) * (e.length / 2 - 1)));
      most = Math.max(most, Math.hypot(c[m] - d[n], c[m + 1] - d[n + 1]));
    }
  }
  return most + LEAST;
};

/**
 * One line of a letter, followed back through whatever it grew out of, from form to form at an even speed.
 * History itself moves by the calendar, and waits at every date; this is for a quick look.
 */
export class Lineage {
  /** The forms on the way: the latest first, and last what the letter's file says it was. */
  readonly stages: Stage[] = [];
  private readonly size: number;
  private readonly shapes: Shape[] = [];
  private readonly blends: ((t: number) => Shape)[] = [];
  /** Where on the way each form is reached, 0–1. */
  private marks?: number[];

  /** `grounds` are the colours of what the forms are written on. */
  constructor(readonly file: LetterFile, private readonly grounds: Record<string, string> = {}) {
    const { lines, was } = file;
    let line = lines.find((l) => l.id === 'capital') ?? lines[0];
    this.size = line.size ?? 1;
    for (let before = Infinity; ; ) {
      this.stages.push(...line.stages.filter((s) => s.year < before).toReversed());
      const parent = lines.find((l) => l.id === line.from);
      if (!parent) break;
      before = line.stages[0].year;
      line = parent;
    }
    const end = this.stages.findIndex((s) => s.year <= (was.year ?? -Infinity));
    if (end >= 0) this.stages.splice(end + 1);
  }

  private shape = (i: number) => (this.shapes[i] ??= inkStage(this.stages[i]));

  private ground = (i: number) => this.grounds[this.stages[i].ground] ?? '#fff';

  /** Does one piece of the slow work; false when there is none left. */
  prepare(): boolean {
    const i = this.blends.length;
    if (i >= this.stages.length - 1) return false;
    this.blends.push(morph(this.shape(i), this.shape(i + 1), this.stages[i + 1].year < 0));
    return true;
  }

  /** 0 is the latest form, 1 what it was. */
  at(past: number): { shape: Shape; size: number; ground: string } {
    const size = this.size + (1 - this.size) * past;
    if (past <= 0) return { shape: this.shape(0), size, ground: this.ground(0) };
    if (past >= 1) return { shape: this.shape(this.stages.length - 1), size, ground: this.ground(this.stages.length - 1) };
    while (this.prepare());
    if (!this.marks) {
      let sum = 0;
      const ends = [0, ...this.blends.map((_, i) => (sum += way(this.shape(i), this.shape(i + 1))))];
      this.marks = ends.map((v) => v / sum);
    }
    const i = this.marks.findLastIndex((m) => m <= past);
    const t = (past - this.marks[i]) / (this.marks[i + 1] - this.marks[i]);
    return { shape: this.blends[i](t), size, ground: interpolateRgb(this.ground(i), this.ground(i + 1))(t) };
  }
}
