import { geoInterpolate } from 'd3-geo';
import { scaleLinear } from 'd3-scale';
import { morph } from './morph';
import { inkStage, type Shape } from './ribbon';
import type { LetterFile, Line, Stage } from './types';

/** One living form at a moment in time. */
export interface Figure {
  line: Line;
  shape: Shape;
  /** 0 → still part of its parent, 1 → a letter in its own right. */
  apart: number;
  /** Share of the stage this form claims, 0–1. */
  weight: number;
  opacity: number;
  /** 1 while it lives, then down to 0 once it has faded and the row closes up. */
  stays: number;
  /** How much it counts when the row is fitted to the screen: 0 before it has come and once it has gone. */
  present: number;
  /** Drawn size: a form arrives full size, then settles to its line's own. */
  size: number;
  /** Nearest documented form, and how close we are to it (0–1). */
  stage: Stage;
  near: number;
  at: [number, number];
  /** The last form of a letter that has died out: it pales, but stays. */
  ghost: boolean;
}

interface Step {
  year: number;
  shape: Shape;
  at: [number, number];
  stage?: Stage;
}
interface Track {
  line: Line;
  steps: Step[];
  blends: ((t: number) => Shape)[];
  parent?: Track;
}

const smooth = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
/** How much of the axis (0–1) a lost form takes to fade. */
const FADE = 0.035;
/** How much ink the last forms of a dead letter keep: its page never ends empty. */
const GHOST = 0.25;
/** The least room between two forms of one line, where a year apart is 7. */
const ROOM = 13;

/** Inking is slow, so a form is inked when it is first looked at, and then kept. */
const inked = (step: Omit<Step, 'shape'>, ink: () => Shape): Step => {
  let shape: Shape | undefined;
  return { ...step, get shape() { return (shape ??= ink()); } };
};

/** Everything about a letter that can be worked out from its file. */
export class History {
  readonly now = new Date().getFullYear();
  /** Every year at which something is documented, in order. */
  readonly stops: number[];
  /** Year → 0–1. Long silences are compressed, busy decades opened up. */
  readonly axis;
  readonly tracks: Track[] = [];
  /** The last forms of a letter that nobody writes any more. Empty for a living one. */
  private readonly ghosts: Set<string>;

  constructor(readonly file: LetterFile) {
    const own = file.lines.filter((l) => !l.onward);
    const end = Math.max(...own.map((l) => l.until ?? Infinity));
    this.ghosts = new Set(own.filter((l) => end < Infinity && l.until === end).map((l) => l.id));
    this.stops = [...new Set(file.lines.flatMap((l) => l.stages.map((s) => s.year)))].sort((a, b) => a - b);
    const marks = [...this.stops, this.now];
    const places: number[] = [];
    for (const [i, y] of marks.entries()) {
      // Two forms of one line stand side by side on the timeline, so they need room, however close in time.
      const before = file.lines.map((l) => l.stages[l.stages.findIndex((s) => s.year === y) - 1]).filter((s) => s);
      const room = before.map((s) => places[marks.indexOf(s.year)] + ROOM);
      places.push(i ? Math.max(places[i - 1] + Math.sqrt(y - marks[i - 1]) + 6, ...room) : 0);
    }
    this.axis = scaleLinear().domain(marks).range(places.map((p) => p / places.at(-1)!)).clamp(true);

    const waiting = [...file.lines];
    while (waiting.length) {
      const i = waiting.findIndex((l) => !l.from || this.tracks.some((t) => t.line.id === l.from));
      if (i < 0) throw new Error(`${file.letter}: "${waiting[0].id}" grows from an unknown line`);
      this.tracks.push(this.track(waiting.splice(i, 1)[0]));
    }
    this.tracks.sort((a, b) => file.lines.indexOf(a.line) - file.lines.indexOf(b.line));
  }

  private track(line: Line): Track {
    const steps: Step[] = line.stages.map((stage) => inked({ year: stage.year, at: stage.at, stage }, () => inkStage(stage)));
    const parent = this.tracks.find((t) => t.line.id === line.from);
    if (parent) {
      // It divides on the way to its first form, so no documented year shows a half-made split.
      const year = this.stops.findLast((y) => y < line.stages[0].year)!;
      const { at } = this.pose(parent, year);
      steps.unshift(inked({ year, at }, () => this.pose(parent, year).shape));
    }
    return { line, steps, parent, blends: steps.slice(1).map((s, i) => {
      let blend: ReturnType<typeof morph> | undefined;
      return (t: number) => (blend ??= morph(steps[i].shape, s.shape, steps[i].year < 0))(t);
    }) };
  }

  /** How far a year lies between two others, as seen on the axis. */
  private between(from: number, to: number, year: number) {
    const [a, b] = [this.axis(from), this.axis(to)];
    return b > a ? clamp01((this.axis(year) - a) / (b - a)) : 1;
  }

  private pose({ steps, blends, parent }: Track, year: number): { shape: Shape; at: [number, number]; stage: Stage; near: number } {
    const i = steps.findLastIndex((s) => s.year <= year);
    if (i < 0) return { ...steps[0], stage: steps[0].stage!, near: 1 };
    const [here, next] = [steps[i], steps[i + 1]];
    if (!next) return { ...here, stage: here.stage!, near: 1 };
    // Each form holds until the last step before the next one, so every documented year shows documented forms.
    const leaves = Math.max(here.year, this.stops.findLast((y) => y < next.year) ?? here.year);
    if (year <= leaves && here.stage) return { ...here, stage: here.stage, near: 1 };
    const t = this.between(leaves, next.year, year);
    // A branch leaves its parent as the parent is now, which may itself be on the move.
    const live = i === 0 && parent ? this.pose(parent, year) : undefined;
    const at = geoInterpolate(live?.at ?? here.at, next.at)(smooth(t));
    const shape = (live ? morph(live.shape, next.shape, here.year < 0) : blends[i])(smooth(t));
    // A form stands until the next has nearly arrived: the past is known, the future is not.
    const turn = here.stage ? 0.8 : 0;
    const [stage, near] = t < turn ? [here.stage!, 1 - t / turn] : [next.stage!, (t - turn) / (1 - turn)];
    return { shape, at, stage, near };
  }

  /** All the forms alive in a given year, in file order. */
  figures(year: number): Figure[] {
    return this.tracks.flatMap((track) => {
      const { line, steps, parent } = track;
      // A branch leaves its parent; a letter from elsewhere, like thorn, comes in on its own. Only the first line was always there.
      const born = parent ? steps[0].year : this.stops.findLast((y) => y < steps[0].year);
      if (born !== undefined && year <= born) return [];
      const apart = born === undefined ? 1 : smooth(this.between(born, steps[parent ? 1 : 0].year, year));
      // What has died out is gone by today, however late it died.
      const gone = line.until === undefined ? 0 : clamp01((this.axis(year) - this.axis(line.until)) / Math.min(FADE, this.axis(this.now) - this.axis(line.until)));
      const ghost = this.ghosts.has(line.id);
      if (gone >= 1 && !ghost) return [];
      const settled = smooth(clamp01((this.axis(year) - this.axis(steps.at(-1)!.year)) / FADE));
      const size = 1 + ((line.size ?? 1) - 1) * settled;
      // First it fades, then the row closes up: neighbours never move into a form that can still be seen.
      const stays = ghost ? 1 : 1 - smooth(clamp01(2 * gone - 1));
      return [{
        line, apart, size, ghost, stays,
        weight: apart * stays * size,
        // It comes from nothing, or out of a parent that may be smaller, and has its room before it has all its ink.
        present: Math.min(1, apart * 24) * stays,
        opacity: Math.min(1, apart * 12) * Math.max(ghost ? GHOST : 0, 1 - 2 * gone),
        ...this.pose(track, year),
      }];
    });
  }

  /** The move a line is making, or the last one it made: how much of it is done, and how fresh it still is. */
  journey(track: Track, year: number): { from: [number, number]; to: [number, number]; done: number; fresh: number } | undefined {
    const { steps, parent } = track;
    const i = steps.findLastIndex((s) => s.year <= year);
    if (i < 0) return undefined;
    const [here, next] = [steps[i], steps[i + 1]];
    const leaves = next && Math.max(here.year, this.stops.findLast((y) => y < next.year) ?? here.year);
    if (next && year > leaves) {
      const from = i === 0 && parent ? this.pose(parent, year).at : here.at;
      return { from, to: next.at, done: smooth(this.between(leaves, next.year, year)), fresh: 1 };
    }
    if (!i) return undefined;
    const after = this.stops.find((y) => y > here.year) ?? this.now;
    return { from: steps[i - 1].at, to: here.at, done: 1, fresh: 1 - this.between(here.year, after, year) };
  }

  /** The ground each year is written on, following the forms that survived, and until there are any, those that did not. */
  grounds(): { year: number; ground: string }[] {
    const on = (lines: Line[]) => lines.flatMap((l) => l.stages.map(({ year, ground }) => ({ year, ground })));
    const lasting = on(this.file.lines.filter((l) => l.until === undefined));
    const first = Math.min(...lasting.map((s) => s.year));
    return [...lasting, ...on(this.file.lines).filter((s) => s.year < first)]
      .sort((a, b) => a.year - b.year);
  }
}

export const formatYear = (year: number) => (year < 0 ? `${Math.round(-year)} BCE` : `${Math.max(1, Math.round(year))} CE`);
export const formatDate = (s: Stage) => (s.circa ? 'c. ' : '') + formatYear(s.year);
