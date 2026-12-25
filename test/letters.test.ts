import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { svgPathProperties } from 'svg-path-properties';
import { parse } from 'yaml';
import { Ductus } from '../src/engine/ductus';
import { History } from '../src/engine/history';
import { strandOf } from '../src/engine/ribbon';
import type { LetterFile, Palette } from '../src/engine/types';

const read = (f: string) => parse(readFileSync(`letters/${f}`, 'utf8'));
const palette: Palette = read('palette.yaml');

// Every letter file, present and future, is held to the same rules.
describe.each(readdirSync('letters').filter((f) => /^[a-z]\.yaml$/.test(f)))('%s', (name) => {
  const file: LetterFile = read(name);
  const stages = file.lines.flatMap((l) => l.stages);

  it('uses known grounds, inks and strands', () => {
    for (const s of stages) {
      expect(palette.grounds, s.name).toHaveProperty(s.ground);
      for (const key of Object.keys(s.strokes)) expect(file.strands, s.name).toHaveProperty(strandOf(key));
    }
    for (const s of Object.values(file.strands)) expect(palette.inks).toHaveProperty(s.ink);
  });

  it('tells each line in order', () => {
    for (const { id, stages: own, until } of file.lines) {
      const years = [...own.map((s) => s.year), until ?? Infinity];
      expect(years, id).toEqual([...years].sort((a, b) => a - b));
      expect(new Set(years).size, id).toBe(years.length);
    }
  });

  it('draws a finite shape in every year', () => {
    const history = new History(file);
    for (let u = 0; u <= 1; u += 0.005) {
      for (const f of history.figures(history.axis.invert(u))) {
        for (const { a, b } of f.shape.values()) expect([...a, ...b].every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('starts each branch as its parent, not as a shadow beside it', () => {
    const history = new History(file);
    for (let u = 0; u <= 1; u += 0.001) {
      const figures = history.figures(history.axis.invert(u));
      for (const f of figures.filter((x) => x.line.from && x.apart < 0.05)) {
        const parent = figures.find((x) => x.line.id === f.line.from)!;
        for (const [key, { a }] of f.shape) {
          const own = parent.shape.get(key)?.a;
          if (own) expect(Math.max(...a.map((v, i) => Math.abs(v - own[i]))), `${f.line.id}, ${key}`).toBeLessThan(60);
        }
      }
    }
  });

  it('has every form whole or absent in a documented year', () => {
    const history = new History(file);
    for (const year of history.stops) {
      for (const f of history.figures(year)) expect(f.apart, `${f.line.id}, ${year}`).toBe(1);
    }
  });

  it('joins strokes that carry on from one another without a step', () => {
    for (const s of stages) {
      const ends = Object.entries(s.strokes).flatMap(([key, { d }]) => {
        const path = new svgPathProperties(d);
        return [0, path.getTotalLength()].map((at) => ({ key, ...path.getPropertiesAtLength(at) }));
      });
      for (const [i, p] of ends.entries()) {
        for (const q of ends.slice(i + 1).filter((e) => e.key !== p.key)) {
          const gap = Math.hypot(p.x - q.x, p.y - q.y);
          const bend = Math.abs(p.tangentX * q.tangentY - p.tangentY * q.tangentX);
          if (gap > 45 || bend > 0.4) continue; // not a continuation
          expect(gap, `${s.name}: ${p.key} to ${q.key}, gap`).toBeLessThan(1);
          expect(bend, `${s.name}: ${p.key} to ${q.key}, bend`).toBeLessThan(0.05);
        }
      }
    }
  });

  it('pulls a broad nib, and hardly ever pushes it', () => {
    for (const s of stages.filter((x) => x.hand)) {
      for (const { key, pen, x, y } of new Ductus(s).passes.filter((p) => p.pen.thin < 0.5)) {
        let [pushed, all] = [0, 0];
        for (let i = 1; i < x.length; i++) {
          const [dx, dy] = [x[i] - x[i - 1], y[i] - y[i - 1]];
          all += Math.hypot(dx, dy);
          if (dx < 0 && -dx > dy * 1.2) pushed += Math.hypot(dx, dy); // mostly leftward
        }
        // Room for the leftward start of a bowl, as in italic; not for a whole stroke.
        expect(pushed / all, `${s.name}, ${key}, nib ${pen.thin}`).toBeLessThan(0.25);
      }
    }
  });

  it('writes every stroke of a handwritten form', () => {
    for (const s of stages.filter((x) => x.hand)) {
      expect(s.hand!.order.map((k) => k.replace(/^-/, '')).sort(), s.name).toEqual(Object.keys(s.strokes).sort());
      const d = new Ductus(s);
      expect(d.duration, s.name).toBeGreaterThan(0.5);
      expect(d.duration, s.name).toBeLessThan(12);
      expect(d.at(d.duration).inked.size).toBe(s.hand!.order.length);
    }
  });
});
