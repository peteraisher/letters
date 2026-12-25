import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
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
    for (const { id, from, stages: own, until } of file.lines) {
      const years = [from?.year ?? -Infinity, ...own.map((s) => s.year), until ?? Infinity];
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
