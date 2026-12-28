import { geoMercator } from 'd3-geo';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { svgPathProperties } from 'svg-path-properties';
import { parse } from 'yaml';
import { below, BROAD, Ductus, GIVE, strokeOf } from '../src/engine/ductus';
import { family } from '../src/engine/family';
import { History } from '../src/engine/history';
import { brink, CAP, inkStage, inkStroke, penFor, strandOf, type Ribbon, type Shape } from '../src/engine/ribbon';
import { MAP, Places } from '../src/engine/places';
import { morph } from '../src/engine/morph';
import { Lineage } from '../src/engine/lineage';
import { latest, reach, slot } from '../src/engine/row';
import { inkBox, SOFT, windowKey, windowOn } from '../src/engine/window';
import { holes, loops, loose, misses, needle, parted, split, steps } from './faults';
import type { Average, LetterFile, Palette, Photo, Stage } from '../src/engine/types';

const read = (f: string) => parse(readFileSync(`letters/${f}`, 'utf8'));
const palette: Palette = read('palette.yaml');
const photos: Record<string, Photo> = read('photos/photos.yaml');
const averages: Record<string, Average> = read('photos/averages.yaml');

// Every letter file, present and future, is held to the same rules.
type Point = [number, number];
/** The edge of a stroke, all the way round. */
const outline = ({ a, b }: Ribbon): Point[] => {
  const points = (e: Float64Array) => Array.from({ length: e.length / 2 }, (_, i): Point => [e[2 * i], e[2 * i + 1]]);
  return [...points(a), ...points(b).reverse()];
};
/** The first and last point of a stroke, as written in the letter's file. */
const strokeEnds = (s: Stage, key: string) => {
  const n = s.strokes[key].d.match(/-?[\d.]+/g)!.map(Number);
  return [n.slice(0, 2), n.slice(-2)];
};
/** How far a point lies outside an outline; 0 if it is within. */
const outside = (line: Point[], [x, y]: Point) => {
  let [within, near] = [false, Infinity];
  line.forEach(([x1, y1], i) => {
    const [x2, y2] = line[(i + 1) % line.length];
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) within = !within;
    const t = Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2 || 1)));
    near = Math.min(near, Math.hypot(x1 + t * (x2 - x1) - x, y1 + t * (y2 - y1) - y));
  });
  return within ? 0 : near;
};

/** Where each form lies in an original we may trace but not show. */
const traced = Object.keys(read('seen.yaml'));

/** How far the farthest point of one line lies from another line. */
const farthest = (from: ArrayLike<number>, to: ArrayLike<number>) => {
  let far = 0;
  for (let i = 0; i < from.length; i += 2) {
    let near = Infinity;
    for (let k = 0; k < to.length - 2; k += 2) {
      const [x, y, u, v] = [from[i] - to[k], from[i + 1] - to[k + 1], to[k + 2] - to[k], to[k + 3] - to[k + 1]];
      const t = Math.min(1, Math.max(0, (x * u + y * v) / (u * u + v * v || 1)));
      near = Math.min(near, (x - t * u) ** 2 + (y - t * v) ** 2);
    }
    far = Math.max(far, near);
  }
  return Math.sqrt(far);
};
const files = readdirSync('letters').filter((f) => /^(?!palette|seen)[a-z]+\.yaml$/.test(f)).map((f): LetterFile & { file: string } => ({ ...read(f), file: f.slice(0, -5) }));
const all = [...family(new Map(files.map((f) => [f.letter, f])))];
/** How many files share the letters between them, so that they are tested side by side. */
export const PARTS = 4;
/** Holds every fourth letter, from the given one on, to the rules. */
export const check = (part: number) => describe.each(all.filter((_, i) => i % PARTS === part))('%s', (_, file) => {
  const stages = file.lines.flatMap((l) => l.stages);

  it('uses known grounds, inks and strands', () => {
    for (const s of stages) {
      expect(palette.grounds, s.name).toHaveProperty(s.ground);
      for (const key of Object.keys(s.strokes)) expect(file.strands, s.name).toHaveProperty(strandOf(key));
    }
    for (const s of Object.values(file.strands)) expect(palette.inks).toHaveProperty(s.ink);
  });

  it('calls each stroke what it is: two strands tell one story only if they light up together', () => {
    const whole = new Map<string, string>();
    for (const [key, s] of Object.entries(file.strands)) {
      const one = s.with ?? key;
      expect(whole.get(s.story) ?? one, `${key}, “${s.story}”`).toBe(one);
      whole.set(s.story, one);
    }
    // A form from a letter that is no relation is told in that letter's words.
    for (const { visits, stages: [stage] } of file.lines) if (visits) for (const key of Object.keys(stage.strokes)) {
      expect(file.strands[strandOf(key)].story).toBe(files.find((f) => f.letter === visits.letter)!.strands[strandOf(key).replace(`${visits.letter}-`, '')].story);
    }
  });

  it('knows what it is written on from the first year', () => {
    const history = new History(file);
    expect(history.grounds()[0]?.year).toBe(history.stops[0]);
  });

  it('says little enough to read in passing', () => {
    for (const s of stages) expect((s.note ?? '').length, `${s.name}: ${s.note}`).toBeLessThanOrEqual(45);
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
        const parent = figures.find((x) => x.line.id === f.line.from);
        if (!parent) continue; // eth came back long after it had died out
        const near = (e: Float64Array, x: number, y: number) =>
          Math.min(...Array.from({ length: e.length / 2 }, (_, j) => Math.hypot(e[2 * j] - x, e[2 * j + 1] - y)));
        for (const [key, { c }] of f.shape) {
          const own = parent.shape.get(key)?.c;
          if (!own) continue;
          for (let i = 0; i < c.length; i += 20) expect(near(own, c[i], c[i + 1]), `${f.line.id}, ${key}`).toBeLessThan(60);
        }
      }
    }
  });

  it('has every form whole or absent in a documented year', () => {
    const history = new History(file);
    for (const year of history.stops) {
      for (const f of history.figures(year)) {
        expect(f.apart, `${f.line.id}, ${year}`).toBe(1);
        expect(f.near, `${f.line.id}, ${year}`).toBe(1);
        expect([...f.shape.keys()], `${f.line.id}, ${year}`).toEqual(Object.keys(f.stage.strokes));
      }
    }
  });

  it('joins strokes that carry on from one another without a step', () => {
    for (const s of stages) {
      const ends = Object.entries(s.strokes).flatMap(([key, { d }]) => {
        const path = new svgPathProperties(d);
        // Which way the stroke heads as it leaves its end.
        return [0, path.getTotalLength()].map((at) => ({ key, out: at ? -1 : 1, ...path.getPropertiesAtLength(at) }));
      });
      for (const [i, p] of ends.entries()) {
        for (const q of ends.slice(i + 1).filter((e) => e.key !== p.key && !`${e.key} ${p.key}`.includes('.ball'))) {
          const gap = Math.hypot(p.x - q.x, p.y - q.y);
          const bend = Math.abs(p.tangentX * q.tangentY - p.tangentY * q.tangentX);
          const apart = (p.tangentX * q.tangentX + p.tangentY * q.tangentY) * p.out * q.out < 0;
          if (gap > 45 || bend > 0.4 || !apart) continue; // not a continuation: two legs may lean on each other
          expect(gap, `${s.name}: ${p.key} to ${q.key}, gap`).toBeLessThan(1);
          expect(bend, `${s.name}: ${p.key} to ${q.key}, bend`).toBeLessThan(0.05);
        }
      }
    }
  });

  it('keeps the ink one width where a stroke carries on from another', () => {
    expect(stages.flatMap(steps)).toEqual([]);
  });

  it('tucks each hairline into its ball', () => {
    expect(stages.flatMap(loose)).toEqual([]);
  });

  it('grows no needles on the way from pen to print', () => {
    const faults: string[] = [];
    for (const { line, steps: forms, blends } of new History(file).tracks) blends.forEach((blend, i) => {
      if (!forms[i].stage?.hand || forms[i + 1].stage?.hand) return;
      for (const t of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
        const { depth, key } = needle(blend(t));
        if (depth > 45) faults.push(`${line.id}, after ${forms[i].year}, ${key}: ${depth} at ${t}`);
      }
    });
    expect(faults).toEqual([]);
  });

  it('fits square corners exactly where printed strokes meet', () => {
    const nib = (s: Stage) => s.hand || (s.ends?.cut !== undefined && s.ends.cut === s.pen.angle); // a pen's own slanted ends, also when cut in type
    expect(stages.filter((s) => !nib(s)).flatMap(misses)).toEqual([]);
  });

  it('ends two strokes of one movement on the same line, also in between forms', () => {
    const faults: string[] = [];
    for (const { line, steps: forms, blends } of new History(file).tracks) blends.forEach((blend, i) => {
      for (const t of [0, 0.1, 0.25, 0.35, 0.5, 0.65, 0.75, 0.9, 1]) {
        const { gap, key } = parted(blend(t));
        if (gap > 1) faults.push(`${line.id}, after ${forms[i].year}, ${key}: ${gap.toFixed(1)} at ${t}`);
      }
    });
    expect(faults).toEqual([]);
  });

  it('opens no gap between two strokes on the way, where neither form has a hole', () => {
    const faults: string[] = [];
    for (const { line, steps: forms, blends } of new History(file).tracks) blends.forEach((blend, i) => {
      // A bowl that closes makes a hole that is large, or soon will be. A tear is small, and stays so for a while.
      const at = [0, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 1];
      const seen = at.map((t) => holes(blend(t)).filter((h) => h >= 120));
      const most = Math.max(seen[0].length, seen.at(-1)!.length);
      const torn = seen.map((h) => h.length > most && Math.min(...h) < 1500);
      const first = torn.findIndex((t, n) => t && torn[n + 1]);
      if (first > 0) faults.push(`${line.id}, after ${forms[i].year}: ${Math.min(...seen[first])} at ${at[first]}`);
    });
    expect(faults).toEqual([]);
  }, 30_000);

  it('draws clean outlines, with no loop left at an inside corner', () => {
    const rings = ['detail.eye', 'bowl.tail']; // an ox's eye and a fish's tail
    expect(stages.filter((s) => !s.hand).flatMap((s) => loops(inkStage(s)).filter((l) => !rings.some((r) => l.startsWith(r))).map((l) => `${s.name} ${s.year}: ${l}`))).toEqual([]);
  });

  it('turns every corner alike: round for a tool with round ends, square for one without', () => {
    for (const s of stages.filter((x) => !x.hand)) for (const [key, stroke, ink] of [...inkStage(s)].map(([k, r]) => [k, s.strokes[k], r] as const)) {
      const parts = new svgPathProperties(stroke.d).getParts();
      const { a, b, c, nib } = ink;
      const round = [stroke.start, stroke.end].some((e) => ({ ...s.ends, ...e }).round);
      parts.slice(0, -1).forEach((part, n) => {
        const [p, q] = [part.getTangentAtLength(part.length), parts[n + 1].getTangentAtLength(0)];
        const turn = Math.acos(Math.max(-1, Math.min(1, p.x * q.x + p.y * q.y)));
        if (turn < 0.35 || turn > 2 || penFor(stroke, s).thin < 1) return;
        const { x, y } = part.getPointAtLength(part.length);
        const at = [...nib!.size.keys()].filter((i) => Math.hypot(c[2 * i] - x, c[2 * i + 1] - y) < 0.1);
        // Out from the corner, half-way between the two lines: as far as the tool's rim, or as the square corner's tip.
        const [ux, uy] = [p.x - q.x, p.y - q.y].map((v) => v / Math.hypot(p.x - q.x, p.y - q.y));
        const out = Math.max(...at.flatMap((i) => [a, b].map((e) => (e[2 * i] - x) * ux + (e[2 * i + 1] - y) * uy)));
        const half = (nib!.width / 2) * nib!.size[at[0]];
        const want = round ? half : half / Math.cos(turn / 2);
        expect(Math.abs(out / want - 1), `${s.name} ${s.year}: ${key}, corner at ${x} ${y}`).toBeLessThan(0.03);
      });
    }
  });

  it('hides the round end of a printed stroke in the stroke it joins', () => {
    for (const s of stages.filter((x) => !x.hand && x.year > 1000)) {
      const shape = inkStage(s);
      const inks = Object.entries(s.strokes).map(([key, stroke]) => ({ key, stroke, ink: shape.get(key)! }));
      for (const { key, stroke, ink } of inks) for (const end of [0, 1] as const) {
        if (!{ ...s.ends, ...(end ? stroke.end : stroke.start) }.round || ink.runs?.[end]) continue;
        const { x, y } = brink(ink, end);
        const others = inks.filter((o) => o.key !== key).map((o) => outline(o.ink));
        if (!others.some((o) => outside(o, [x, y]) === 0)) continue;
        // Its middle is in the other stroke; what lies ahead of that may not come out on the far side, as a lobe.
        const way = ink.angle[end ? ink.angle.length - 1 : 0] + (end ? 0 : Math.PI);
        const out = Array.from({ length: CAP }, (_, j) => (end ? ink.angle.length - 1 - j : j))
          .flatMap((i) => [ink.a, ink.b].map((e): Point => [e[2 * i], e[2 * i + 1]]))
          .filter(([px, py]) => (px - x) * Math.cos(way) + (py - y) * Math.sin(way) > 1)
          .map((p) => Math.min(...others.map((o) => outside(o, p))));
        // Futura's ash is traced from the font, which has that bulge.
        if (!(file.letter === 'Æ' && s.year === 1927)) expect(Math.max(0, ...out), `${s.name} ${s.year}: ${key} comes out of the far side`).toBeLessThan(6);
      }
    }
  });

  it('does not lift the pen in the middle of a stroke', () => {
    // The Gothic g closes its bowl first; that its tail then starts where the bowl's left side ended is a guess.
    expect(stages.filter((s) => s.hand && !(file.letter === 'G' && s.year === 1250)).flatMap(split)).toEqual([]);
  });

  it('gives a round end room to be round', () => {
    for (const s of stages) {
      for (const [key, stroke] of Object.entries(s.strokes)) {
        const ends = [stroke.start ?? s.ends, stroke.end ?? s.ends];
        if (s.hand || !ends.every((e) => e?.round)) continue;
        const length = new svgPathProperties(stroke.d).getTotalLength();
        expect(length, `${s.name}: ${key} is too short to end in half circles`).toBeGreaterThan(penFor(stroke, s).width * 0.95);
      }
    }
  });

  it('carries each bar through the stroke it meets, not just up to it', () => {
    for (const s of stages.filter((x) => !x.hand && !x.ends?.round && x.strokes.bar)) {
      const { c } = inkStroke(s.strokes.bar, s);
      const spine = Array.from({ length: c.length / 2 }, (_, i) => [c[2 * i], c[2 * i + 1]]);
      for (const [key, stroke] of Object.entries(s.strokes).filter(([k]) => strandOf(k) !== 'bar')) {
        const other = inkStroke(stroke, s).c;
        const reach = penFor(stroke, s).width / 2 + 3;
        for (const [x, y] of [spine[0], spine.at(-1)!]) {
          let near = { gap: Infinity, x: 0, y: 0 };
          for (let i = 0; i < other.length; i += 2) {
            const gap = Math.hypot(other[i] - x, other[i + 1] - y);
            if (gap < near.gap) near = { gap, x: other[i], y: other[i + 1] };
          }
          if (near.gap > reach) continue;
          const crosses = Math.min(...spine.map(([u, v]) => Math.hypot(u - near.x, v - near.y)));
          expect(crosses, `${s.name}, bar and ${key}`).toBeLessThan(Math.max(5, reach * 0.6));
        }
      }
    }
  });

  it('ends each stroke flush with the stroke it meets, with no corner left over', () => {
    // An end that runs into another stroke must be buried in it, or lie along its edge.
    const stray: string[] = [];
    const nib = (s: Stage) => s.hand || (s.ends?.cut !== undefined && s.ends.cut === s.pen.angle); // a pen's own slanted ends, also when cut in type
    for (const s of stages.filter((x) => !nib(x))) {
      const inks = Object.entries(s.strokes).map(([key, stroke]) => ({ key, stroke, ink: inkStroke(stroke, s) }));
      for (const { key, stroke, ink } of inks) {
        for (const which of ['start', 'end'] as const) {
          const end = { ...s.ends, ...stroke[which] };
          if (end.round || end.serif || end.point !== undefined) continue;
          const i = which === 'start' ? CAP : ink.a.length / 2 - 1 - CAP;
          const corners = [ink.a, ink.b].map((e): Point => [e[2 * i], e[2 * i + 1]]);
          const middle: Point = [ink.c[2 * i], ink.c[2 * i + 1]];
          const flush = inks.some((o) => o.key !== key && [CAP, o.ink.a.length / 2 - 1 - CAP].some((j) => {
            // Two legs cut off along one line, like the flat top of a heavy A.
            const [[x1, y1], [x2, y2]] = corners;
            const off = (e: Float64Array) => Math.abs((e[2 * j] - x1) * (y2 - y1) - (e[2 * j + 1] - y1) * (x2 - x1)) / Math.hypot(x2 - x1, y2 - y1);
            return Math.max(off(o.ink.a), off(o.ink.b)) < 1;
          }));
          if (flush) continue;
          const others = inks.filter((o) => o.key !== key).map((o) => outline(o.ink));
          if (Math.min(...others.map((o) => outside(o, middle))) > 3) continue; // a free end
          for (const p of corners) {
            const gap = Math.min(...others.map((o) => outside(o, p)));
            if (gap > 5) stray.push(`${s.name} ${s.year}: ${which} of ${key} sticks out by ${gap.toFixed(0)}`);
          }
        }
      }
    }
    expect(stray).toEqual([]);
  });

  it('sets an upright flush with the bar that crosses its end, never nearly so', () => {
    const near: string[] = [];
    for (const s of stages.filter((x) => !x.hand)) {
      const inks = Object.entries(s.strokes).map(([key, stroke]) => ({ key, ends: { ...s.ends, ...stroke.end }, ...inkStroke(stroke, s) }));
      for (const up of inks) for (const [i, j] of [[CAP, CAP + 6], [up.c.length / 2 - 1 - CAP, up.c.length / 2 - 7 - CAP]]) {
        const [x, y] = [up.c[2 * i], up.c[2 * i + 1]];
        if (up.ends.round || Math.abs(up.c[2 * j] - x) > 0.2 * Math.abs(up.c[2 * j + 1] - y)) continue;
        for (const bar of inks.filter((o) => o.key !== up.key)) {
          const steps = [bar.a, bar.b].flatMap((edge) => {
            for (let k = 2 * CAP; k < edge.length - 2 * CAP - 2; k += 2) {
              const [x1, y1, x2, y2] = edge.subarray(k, k + 4);
              if ((x1 - x) * (x2 - x) <= 0 && Math.abs(y2 - y1) <= 0.05 * Math.abs(x2 - x1)) return [Math.abs(y1 - y)];
            }
            return [];
          });
          const step = Math.min(...steps); // to the nearer edge: a hairline's far edge does not count
          if (step > 0.6 && step < 14) near.push(`${s.name} ${s.year}: ${up.key} ends ${step.toFixed(1)} off the edge of ${bar.key}`);
        }
      }
    }
    expect([...new Set(near)]).toEqual([]);
  });

  it('shows the whole of the real letter in its photograph', () => {
    for (const s of stages.filter((x) => x.seen)) {
      const photo = photos[s.seen!.photo];
      expect(photo, `${s.name}: photo ${s.seen!.photo}`).toBeDefined();
      const [ink, view] = [inkBox(inkStage(s)), windowOn(inkStage(s), s.seen!, photo)];
      const spare = Math.min(ink.left - view.left, ink.top - view.top, view.right - ink.right, view.bottom - ink.bottom);
      expect(spare, `${s.name} ${s.year}: ink runs into the edge of the photograph`).toBeGreaterThan(SOFT);
    }
  });

  it('brings two mitred legs to one sharp point', () => {
    const open: string[] = [];
    for (const s of stages) {
      const tips = Object.entries(s.strokes).flatMap(([key, stroke]) => (['start', 'end'] as const).filter((w) => Math.abs(stroke[w]?.point ?? 90) !== 90).map((w) => {
        const ink = inkStroke(stroke, s);
        const [i, j] = w === 'start' ? [CAP, ink.a.length / 2 - 1 - CAP] : [ink.a.length / 2 - 1 - CAP, CAP];
        const away = Math.sign(ink.c[2 * i + 1] - ink.c[2 * j + 1]);
        const [x, y] = [ink.a, ink.b].map((e): Point => [e[2 * i], e[2 * i + 1]]).sort((p, q) => away * (q[1] - p[1]))[0];
        const rests = Object.entries(s.strokes).some(([k, o]) => k !== key && outside(outline(inkStroke(o, s)), [x, y]) < 3);
        return { key, w, x, y, away, rests };
      }));
      const inks = Object.values(s.strokes).map((o) => outline(inkStroke(o, s)));
      // Between the outer corners of two legs the top is full of ink, not two points with a notch.
      tips.forEach((p, i) => tips.slice(i + 1).forEach((q) => {
        const wide = Math.hypot(q.x - p.x, q.y - p.y);
        if (q.key === p.key || q.away !== p.away || wide > 60) return;
        const bare = [0.1, 0.3, 0.5, 0.7, 0.9].some((t) => inks.every((o) => outside(o, [p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t]) > 0.5));
        if (bare) open.push(`${s.name} ${s.year}: a notch ${wide.toFixed(1)} wide between ${p.key} and ${q.key}`);
      }));
      for (const p of tips) if (!p.rests && !tips.some((q) => q.key !== p.key && q.away === p.away && Math.hypot(q.x - p.x, q.y - p.y) < 40)) open.push(`${s.name} ${s.year}: ${p.w} of ${p.key} ends at ${Math.round(p.x)} ${Math.round(p.y)}, with no other leg's point there`);
    }
    expect(open).toEqual([]);
  });

  it('lets no corner of one leg stick out past the other where two legs stand on one foot', () => {
    const barbs: string[] = [];
    for (const s of stages.filter((x) => !x.hand)) {
      const inks = Object.entries(s.strokes).map(([key, stroke]) => ({ key, stroke, ink: inkStroke(stroke, s) }));
      const ends = inks.flatMap(({ key, stroke, ink }) => (['start', 'end'] as const).flatMap((w) => {
        const end = { ...s.ends, ...stroke[w] };
        if (end.round || end.serif) return [];
        const [i, step] = w === 'start' ? [CAP, 1] : [ink.a.length / 2 - 1 - CAP, -1];
        const [tip, back] = [i, i + 12 * step].map((n) => [ink.a, ink.b].map((e): Point => [e[2 * n], e[2 * n + 1]]).sort((p, q) => p[0] - q[0]));
        return [{ key, tip, middle: back[0][0] + back[1][0] }];
      }));
      ends.forEach((p, i) => ends.slice(i + 1).forEach((q) => {
        const levels = [...p.tip, ...q.tip].map(([, y]) => y);
        if (p.key === q.key || Math.max(...levels) - Math.min(...levels) > 1.5) return;
        const [l, r] = p.middle < q.middle ? [p, q] : [q, p];
        if (l.tip[0][0] > r.tip[1][0] || r.tip[0][0] > l.tip[1][0]) return; // they do not touch
        // The leg that goes right must not reach further left than the other, nor the other way round.
        // A third stroke, such as the top bar of Æ, may hide it.
        const hidden = (c: Point) => inks.some((o) => o.key !== p.key && o.key !== q.key && outside(outline(o.ink), c) < 0.5);
        const out = Math.max(...[[l.tip[0], r.tip[0]], [l.tip[1], r.tip[1]]].map(([a, b]) => (hidden(a) || hidden(b) ? 0 : a[0] - b[0])));
        if (out > 1) barbs.push(`${s.name} ${s.year}: ${l.key} and ${r.key} cross, and a corner sticks out by ${out.toFixed(1)}`);
      }));
    }
    expect(barbs).toEqual([]);
  });

  it('dates each form by the column of the table it was taken from', () => {
    for (const s of stages.filter((x) => x.seen)) {
      const column = photos[s.seen!.photo].dates?.find(([edge]) => s.seen!.at[0] < edge);
      if (!column) continue;
      expect(s.year, `${s.name} ${s.year}: from the column ${column[1]}–${column[2]}`).toBeGreaterThanOrEqual(column[1]);
      expect(s.year, `${s.name} ${s.year}: from the column ${column[1]}–${column[2]}`).toBeLessThanOrEqual(column[2]);
    }
  });

  it('keeps hold of a stroke that fades away', () => {
    // A stroke that hangs on another goes back into it: it must not come loose and shrink on its own.
    const tip = (r: Ribbon, end: 0 | 1): Point => { const i = end ? r.c.length - 2 : 0; return [r.c[i], r.c[i + 1]]; };
    const loose: string[] = [];
    for (const line of file.lines) line.stages.slice(1).forEach((next, i) => {
      const prev = line.stages[i];
      const [a, b] = [inkStage(prev), inkStage(next)];
      for (const [near, far, back] of [[a, b, false], [b, a, true]] as const) {
        const blend = morph(a, b);
        const written = (key: string) => strokeEnds(back ? next : prev, key).map(String);
        const now = blend(back ? 0.75 : 0.25);
        for (const [key, stroke] of near) if (!far.has(key) && now.has(key) && written(key)[0] !== written(key)[1]) {
          // Where it hung on two strokes that part, it can only go with one.
          const drift = [...near].filter(([k]) => far.has(k)).flatMap(([other, rest]) => ([0, 1] as const).flatMap((p) => ([0, 1] as const)
            .filter((q) => written(key)[p] === written(other)[q])
            .map((q) => Math.hypot(...[0, 1].map((x) => tip(now.get(key)!, p)[x] - tip(now.get(other)!, q)[x])) - Math.hypot(...[0, 1].map((x) => tip(stroke, p)[x] - tip(rest, q)[x])))));
          if (drift.length && Math.min(...drift) > 40) loose.push(`${line.id} ${prev.year} to ${next.year}: ${key} comes ${Math.round(Math.min(...drift))} loose`);
        }
      }
    });
    expect(loose).toEqual([]);
  });

  it('keeps a meeting point whole while it changes shape', () => {
    // Where two strokes meet at the top in one form and the next, no notch may open between them on the way.
    const history = new History(file);
    const top = (e: Float64Array) => Math.min(...e.filter((_, i) => i % 2));
    for (const { line, steps, blends } of history.tracks) {
      blends.forEach((blend, i) => {
        const tips = (t: number) => ['left', 'right'].map((k) => blend(t).get(k)).filter((r) => r !== undefined);
        /** Width of the gap between the two strokes' tops; undefined if they end at different heights. */
        const notch = (t: number) => {
          const [l, r] = tips(t).map(({ a, b }) => {
            const y = Math.min(top(a), top(b));
            const xs = [a, b].flatMap((e) => [...e].flatMap((v, j) => (j % 2 ? [] : e[j + 1] < y + 6 ? [v] : [])));
            return { y, from: Math.min(...xs), to: Math.max(...xs) };
          });
          if (!l || !r || Math.abs(l.y - r.y) > 12) return undefined;
          return Math.max(0, Math.max(l.from, r.from) - Math.min(l.to, r.to));
        };
        const meets = (t: number) => (notch(t) ?? Infinity) < 8;
        if (!meets(0) || !meets(1)) return;
        for (let t = 0.1; t < 1; t += 0.1) {
          expect(notch(t) ?? 0, `${line.id}, after ${steps[i].year}, at ${t.toFixed(1)}`).toBeLessThan(8);
        }
      });
    }
  });

  it('turns a stroke into the next one without shrivelling it on the way', () => {
    // Two paths drawn in opposite directions pass through a point halfway.
    const length = ({ a, b }: Ribbon) => {
      let sum = 0;
      for (let k = 2; k < a.length; k += 2) sum += Math.hypot(a[k] + b[k] - a[k - 2] - b[k - 2], a[k + 1] + b[k + 1] - a[k - 1] - b[k - 1]) / 2;
      return sum;
    };
    const height = ({ a }: Ribbon) => {
      const ys = a.filter((_, k) => k % 2);
      return Math.max(...ys) - Math.min(...ys);
    };
    const faults: string[] = [];
    for (const { line, steps, blends } of new History(file).tracks) blends.forEach((blend, i) => {
      const [from, to] = [blend(0), blend(1)];
      for (const [key, ink] of from) {
        const end = to.get(key);
        const least = Math.min(length(ink), end ? length(end) : 0);
        if (least < 100) continue; // the stroke is on its way in or out
        for (const t of [0.25, 0.5, 0.75]) {
          const share = length(blend(t).get(key)!) / least;
          // When early writing turned round, whole letters passed through their mirror line: they narrow, but keep their height.
          const kept = height(blend(t).get(key)!) / Math.min(height(ink), height(end!));
          const turning = steps[i].year < 0 && (kept > 0.6 || height(ink) < 60 || height(end!) < 60);
          if (share < 0.6 && !turning) faults.push(`${line.id}, after ${steps[i].year}, ${key}: ${share.toFixed(2)} at ${t}`);
        }
      }
    });
    expect(faults).toEqual([]);
  });

  it('folds a letter over from left to right where it was mirrored, even if a stroke is drawn the other way', () => {
    const N = 48;
    const spines = (shape: Shape, keys: string[]) => {
      const points = keys.flatMap((k) => Array.from({ length: N }, (_, i) => {
        const { c } = shape.get(k)!;
        const at = 2 * Math.round((i / (N - 1)) * (c.length / 2 - 1));
        return [c[at], c[at + 1]];
      }));
      const [x, y] = [0, 1].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);
      return points.map((p) => [p[0] - x, p[1] - y]);
    };
    const faults: string[] = [];
    for (const { line, steps, blends } of new History(file).tracks) blends.forEach((blend, n) => {
      if (steps[n].year >= 0) return;
      const [from, to] = [blend(0), blend(1)];
      const keys = [...from.keys()].filter((k) => to.has(k));
      if (!keys.length) return;
      const [p, q] = [spines(from, keys), spines(to, keys)];
      const size = Math.sqrt([p, q].map((s) => s.reduce((sum, [x, y]) => sum + x * x + y * y, 0)).reduce((a, b) => a * b));
      // How well the two agree, as mirror images or turned round, whichever way each stroke is drawn.
      let [mirror, round] = [-1, -1];
      for (let ways = 0; ways < 1 << keys.length; ways++) {
        let [dot, cross, flip] = [0, 0, 0];
        p.forEach(([x, y], i) => {
          const s = Math.floor(i / N);
          const [u, v] = q[(ways >> s) & 1 ? s * N + N - 1 - (i % N) : i];
          dot += x * u + y * v;
          cross += x * v - y * u;
          flip += y * v - x * u;
        });
        mirror = Math.max(mirror, flip / size);
        round = Math.max(round, Math.hypot(dot, cross) / size);
      }
      if (mirror < round + 0.03) return; // it did not turn over, or it looks the same either way
      const xs = spines(blend(0.5), keys).map(([x]) => x);
      const wide = Math.max(...xs) - Math.min(...xs);
      if (wide > 5) faults.push(`${line.id}, after ${steps[n].year}: ${wide.toFixed(0)} wide on edge`);
    });
    expect(faults).toEqual([]);
  });

  it('keeps neighbours in the row apart', () => {
    const history = new History(file);
    const tight = [...history.stops, history.now].flatMap((year) => {
      const row = history.figures(year).filter((f) => f.apart === 1 && f.opacity > 0);
      return row.slice(1).flatMap((f, i) => (slot(row[i]).right - reach(row[i]).right + slot(f).left - reach(f).left < 59 ? [`${year}: ${row[i].line.id} and ${f.line.id}`] : []));
    });
    expect(tight).toEqual([]);
  });

  it('joins soft strokes that go straight on into each other, or a thin line would cross them where they overlap', () => {
    const loose = file.lines.flatMap((l) => l.stages).filter((s) => !s.hand && (s.soft ?? 0) > 1.5).flatMap((s) => {
      const tips = [...inkStage(s)].flatMap(([key, r]) => ([0, 1] as const).filter((end) => !r.runs?.[end]).map((end) => ({ key, ...brink(r, end) })));
      return tips.flatMap((p, i) => tips.slice(i + 1).filter((q) => strandOf(p.key) !== strandOf(q.key) && Math.hypot(p.x - q.x, p.y - q.y) < 3 && p.out[0] * q.out[0] + p.out[1] * q.out[1] < -0.995).map((q) => `${s.name} ${s.year}: ${p.key} and ${q.key}`));
    });
    expect(loose).toEqual([]);
  });

  it('holds the pen one way where two strokes meet end to end, or the corners of one nib stick out of the other', () => {
    const twisted = file.lines.flatMap((l) => l.stages).filter((s) => s.hand).flatMap((s) => {
      const tips = [...inkStage(s)].flatMap(([key, r]) => ([0, 1] as const).filter((end) => !r.runs?.[end]).map((end) => {
        const last = r.c.length / 2 - 1;
        const i = end ? last - CAP : CAP;
        return { key, x: r.c[2 * i], y: r.c[2 * i + 1], angle: penFor(s.strokes[key], s).angle };
      }));
      return tips.flatMap((p, i) => tips.slice(i + 1).filter((q) => p.key !== q.key && Math.hypot(p.x - q.x, p.y - q.y) < 12 && Math.abs(p.angle - q.angle) > 8)
        .map((q) => `${s.name} ${s.year}: ${p.key} at ${p.angle}° meets ${q.key} at ${q.angle}°`));
    });
    expect(twisted).toEqual([]);
  });

  it('lets a form count for nothing in the row at the moment it comes or goes, so that the others do not jump', () => {
    const history = new History(file);
    const find = (id: string, year: number) => history.figures(year).find((f) => f.line.id === id);
    for (const { id, stages, until } of file.lines) for (const other of [history.stops[0], history.now]) {
      // Between a year that has it and one that does not, the very last moment that it is there.
      let [here, not] = [other < stages[0].year ? stages[0].year : (until ?? other), other];
      if (!find(id, here) || find(id, not)) continue;
      for (let i = 0; i < 40; i++) {
        const middle = (here + not) / 2;
        if (find(id, middle)) here = middle;
        else not = middle;
      }
      const last = find(id, here)!;
      expect([last.present, last.weight, last.opacity].map((v) => Math.abs(Math.round(v * 100))), `${id}, ${here}`).toEqual([0, 0, 0]);
    }
  });

  it('says on the front page what it was, briefly, and has a form for it', () => {
    const { stages: way } = new Lineage(file);
    expect(`${file.letter} was ${file.was.what}.`.length).toBeLessThanOrEqual(32);
    expect(file.was.what).not.toMatch(/[.]$/);
    // What is unsure, or little known, does not push itself forward.
    if (/perhaps|guess|\bor\b/.test(file.was.what) || !/[A-Z]/.test(file.letter)) expect(file.was.quiet).toBe(true);
    if (file.was.year) expect(way.at(-1)!.year).toBe(file.was.year);
    expect(way.length).toBeGreaterThan(1);
  });

  it('goes back to what it was at an even pace, without a wait or a jump', () => {
    const line = new Lineage(file);
    const [n, moves] = [240, [] as number[]];
    let last: Map<string, Ribbon> | undefined;
    for (let i = 0; i <= n; i++) {
      const { shape } = line.at(i / n);
      let most = 0;
      for (const [key, { c }] of shape) {
        // How far the line moves, and not the points along it: those are dealt out afresh at every form, which nobody sees.
        const d = last?.get(key)?.c;
        if (d) most = Math.max(most, farthest(c, d), farthest(d, c));
      }
      if (i) moves.push(most);
      last = shape;
    }
    const mean = moves.reduce((a, b) => a + b) / n;
    expect(Math.max(...moves) / mean, 'fastest against mean').toBeLessThan(6.1);
    // A strand that shrinks away may be fast, but then it is for a while. A jump is faster than the moments on both sides of it.
    const jump = moves.map((m, i) => m - Math.max(moves[i - 1] ?? 0, moves[i + 1] ?? 0));
    expect(Math.max(...jump) / mean, 'greatest jump against mean').toBeLessThan(1);
    expect(moves.filter((m) => m < mean / 20).length / n, 'share of standing still').toBeLessThan(0.1);
  });

  it('keeps the one caption on the latest form, and moves it at most once between two dates', () => {
    const history = new History(file);
    const marks = [...history.stops, history.now].map((y) => history.axis(y));
    const hops = marks.slice(1).flatMap((to, i) => {
      const seen = Array.from({ length: 25 }, (_, n) => latest(history.figures(history.axis.invert(marks[i] + ((to - marks[i]) * n) / 24)))?.line.id);
      const changes = seen.filter((id, n) => n && id !== seen[n - 1]).length;
      return changes > 1 ? [`${Math.round(history.axis.invert(marks[i]))}: ${[...new Set(seen)].join(', ')}`] : [];
    });
    expect(hops).toEqual([]);
  });

  it('shows nothing today that has died out, unless the whole letter has: then a ghost of it', () => {
    const history = new History(file);
    const today = history.figures(history.now);
    expect(today.filter((f) => f.line.until !== undefined && !f.ghost).map((f) => f.line.id)).toEqual([]);
    const alive = file.lines.some((l) => l.until === undefined);
    for (const f of today) alive ? expect(f.ghost).toBe(false) : expect(f.opacity).toBeLessThan(0.5);
  });

  it('never has an empty stage, from its first form until today', () => {
    const history = new History(file);
    const from = history.axis(history.stops[0]);
    for (let i = 0; i <= 200; i++) {
      const year = history.axis.invert(from + ((1 - from) * i) / 200);
      expect(Math.max(0, ...history.figures(year).map((f) => f.opacity)), `in ${Math.round(year)}`).toBeGreaterThan(0.2);
    }
  });

  it('leaves no neck where two strokes run on into each other, or turn a gentle corner', () => {
    const necks: string[] = [];
    for (const s of stages.filter((x) => !x.hand)) {
      const shape = inkStage(s);
      const tips = Object.entries(s.strokes).flatMap(([key, k]) => {
        const p = new svgPathProperties(k.d);
        const [long, { a, b, c }] = [p.getTotalLength(), shape.get(key)!];
        return [0, 1].map((end) => {
          const { x, y, tangentX, tangentY } = p.getPropertiesAtLength(end * long);
          const i = end ? c.length / 2 - 1 - CAP : CAP;
          // How far short of the end of its spine the stroke has its full width for the last time.
          return { key, x, y, ring: long > 2 * penFor(k, s).width, u: end ? -tangentX : tangentX, v: end ? -tangentY : tangentY, short: Math.hypot((a[2 * i] + b[2 * i]) / 2 - x, (a[2 * i + 1] + b[2 * i + 1]) / 2 - y), round: { ...s.ends, ...(end ? k.end : k.start) }.round };
        });
      });
      tips.forEach((p, i) => tips.slice(i + 1).forEach((q) => {
        if ((p.key === q.key && !p.ring) || !(p.round || q.round) || Math.hypot(p.x - q.x, p.y - q.y) > 3 || p.u * q.u + p.v * q.v > -0.3) return;
        if (Math.max(p.round ? p.short : 0, q.round ? q.short : 0) > 1) necks.push(`${s.name} ${s.year}: ${p.key} and ${q.key}`);
      }));
    }
    expect(necks).toEqual([]);
  });

  it('pulls a broad nib, and never pushes it up against its edge', () => {
    const pushed: string[] = [];
    for (const s of stages.filter((x) => x.hand)) for (const { key, pen, x, y } of new Ductus(s).passes) {
      if (pen.thin >= BROAD) continue;
      let [low, most] = [-Infinity, 0];
      x.forEach((_, i) => {
        const d = below(x[i], y[i], pen.angle);
        low = Math.max(low, d);
        most = Math.max(most, low - d);
      });
      if (most > GIVE + 1) pushed.push(`${s.name} ${s.year}: ${key} goes up by ${most.toFixed(0)}`);
    }
    expect(pushed).toEqual([]);
  });

  it('gives a stroke no lump: a broad nib may flare at an end, but it does not grow half way and shrink again', () => {
    const lumps: string[] = [];
    for (const s of stages.filter((x) => x.hand)) for (const [key, stroke] of Object.entries(s.strokes)) {
      const { swell = [], thin } = penFor(stroke, s);
      if (thin >= BROAD) continue;
      // Up to its own width, a nib that turns on its way makes the stroke thicker: a bowl, a tick. Beyond that there is no more nib.
      swell.forEach((w, i) => {
        const most = Math.max(Math.min(...swell.slice(0, i + 1)), Math.min(...swell.slice(i)));
        if (w > 1.1 && w > most * 1.2) lumps.push(`${s.name} ${s.year}: ${key} swells to ${w}`);
      });
    }
    expect(lumps).toEqual([]);
  });

  it('lets a stem run from its top, and does not start it half way with another stroke on top', () => {
    const cut: string[] = [];
    for (const s of stages.filter((x) => x.hand)) {
      const { passes } = new Ductus(s);
      // A pull that ends where another stroke, written before it, began, and in the same direction, is the head of that stroke.
      passes.forEach((p, n) => passes.slice(0, n).forEach((q) => {
        if (p.pen.thin >= BROAD || p.key === q.key || p.x.length < 4 || q.x.length < 4) return;
        if (Math.hypot(p.x.at(-1)! - q.x[0], p.y.at(-1)! - q.y[0]) > 3) return;
        const [a, b] = [Math.atan2(p.y.at(-1)! - p.y.at(-3)!, p.x.at(-1)! - p.x.at(-3)!), Math.atan2(q.y[2] - q.y[0], q.x[2] - q.x[0])];
        if (Math.cos(a - b) > 0.9) cut.push(`${s.name} ${s.year}: ${p.key} is the head of ${q.key}`);
      }));
    }
    expect(cut).toEqual([]);
  });

  it('writes on parchment with a pen, as scribes did, and does not cut letters there like type', () => {
    const cut = stages.filter((s) => s.ground === 'vellum' && !s.hand && !s.painted).map((s) => `${s.name} ${s.year}`);
    expect(cut, 'give it a `hand`, or say that it was `painted`').toEqual([]);
  });

  it('writes each form with one pen, which may turn but not change size', () => {
    for (const s of stages.filter((x) => x.hand)) {
      const pens = Object.values(s.strokes).map((k) => penFor(k, s));
      expect(new Set(pens.map((p) => `${p.width} by ${p.thin}`)).size, s.name).toBe(1);
    }
  });

  it('leaves room on the timeline between one form and the next', () => {
    const { axis } = new History(file);
    // The line runs over about 860 of the screen's 960 parts; a form is about 20 wide.
    const tight = file.lines.flatMap((l) => l.stages.slice(1).flatMap((s, i) => {
      const gap = (axis(s.year) - axis(l.stages[i].year)) * 860;
      return gap < 22 ? [`${l.id} ${l.stages[i].year} to ${s.year}: ${gap.toFixed(0)}`] : [];
    }));
    expect(tight).toEqual([]);
  });

  it('moves letters over the map without a hop', () => {
    const history = new History(file);
    const project = geoMercator().fitExtent([[34, 34], [MAP.w - 34, MAP.h - 30]], { type: 'MultiPoint', coordinates: stages.map((s) => s.at) });
    const places = new Places(history, (at) => project(at)!);
    let last = places.offsets(history.stops[0]);
    for (let i = 1; i <= 1500; i++) {
      const year = history.axis.invert(i / 1500);
      const now = places.offsets(year);
      for (const [id, [x, y]] of now) {
        const [px, py] = last.get(id) ?? [x, y];
        expect(Math.hypot(x - px, y - py), `${id}, ${Math.round(year)}: jumps beside its dot`).toBeLessThan(4);
      }
      last = now;
    }
  });

  it('shows two strokes as one where the pen carries straight on from one into the other', () => {
    const cut: string[] = [];
    for (const s of stages.filter((x) => x.hand)) {
      const shape = inkStage(s);
      const { passes } = new Ductus(s);
      passes.slice(1).forEach((p, i) => {
        const q = passes[i];
        const n = q.x.length - 1;
        if (p.key === q.key || n < 3 || p.x.length < 4 || Math.hypot(q.x[n] - p.x[0], q.y[n] - p.y[0]) > 3) return;
        const [a, b] = [Math.atan2(q.y[n] - q.y[n - 2], q.x[n] - q.x[n - 2]), Math.atan2(p.y[2] - p.y[0], p.x[2] - p.x[0])];
        if (Math.cos(a - b) < 0.995) return;
        // A pen that turns, however little, in the middle of a movement also counts: then the ink does not run on.
        if (shape.get(q.key)!.runs?.[q.on.at(-1)! > q.on[0] ? 1 : 0]?.into !== p.key) cut.push(`${s.name} ${s.year}: ${q.key} (${q.pen.angle}°) into ${p.key} (${p.pen.angle}°)`);
      });
    }
    expect(cut).toEqual([]);
  });

  it('puts no ink where the pen has not been yet', () => {
    const early: string[] = [];
    for (const s of stages.filter((x) => x.hand)) {
      const d = new Ductus(s);
      const ribbons = new Map(Object.entries(s.strokes).map(([key, stroke]) => [key, inkStroke(stroke, s)]));
      const been: [number, number][] = [];
      const bad = new Set<string>();
      for (let n = 0; n <= 150; n++) {
        const { inked, nib } = d.at((n / 150) * d.duration);
        been.push([nib.x, nib.y]);
        if (n % 5) continue;
        for (const [key, spans] of inked) for (const [from, to] of spans) for (let i = Math.ceil(from); i <= to; i += 4) {
          const { c } = ribbons.get(key)!;
          if (!been.some(([x, y]) => Math.hypot(x - c[2 * i], y - c[2 * i + 1]) < 40)) bad.add(key);
        }
      }
      for (const key of bad) early.push(`${s.name} ${s.year}: ${key}`);
    }
    expect(early).toEqual([]);
  });

  it('writes every stroke of a handwritten form', () => {
    for (const s of stages.filter((x) => x.hand)) {
      expect([...new Set(s.hand!.order.map(strokeOf))].sort(), s.name).toEqual(Object.keys(s.strokes).sort());
      // A foot or a tick finishes a stroke, so it is written after it: the bottom of p's bowl closes what the right side left open.
      const order = [...new Set(s.hand!.order.map(strokeOf))];
      for (const k of order.filter((k) => /\.(foot|tick)$/.test(k))) expect(order.indexOf(k), `${s.name}: ${k}`).toBeGreaterThan(order.indexOf(k.replace(/\.\w+$/, '')));
      const d = new Ductus(s);
      expect(d.duration, s.name).toBeGreaterThan(0.5);
      expect(d.duration, s.name).toBeLessThan(12);
      const { inked } = d.at(d.duration);
      expect(inked.size).toBe(new Set(s.hand!.order.map(strokeOf)).size);
      for (const [key, spans] of inked) expect(spans, `${s.name}, ${key}: the whole stroke`).toEqual([[0, inkStroke(s.strokes[key], s).angle.length - 1]]);
    }
  });
});

export const checkExamples = () => {
  it('never loads the fonts of the computer to draw a picture: that takes seconds each time', () => {
    const slow = ['scripts', 'tools', 'test'].flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith('.ts')).flatMap((f) => {
      const code = readFileSync(`${dir}/${f}`, 'utf8');
      const [drawn, quick] = [/new Resvg\(/g, /loadSystemFonts: false/g].map((what) => code.match(what)?.length ?? 0);
      return drawn > quick ? [`${dir}/${f}`] : [];
    }));
    expect(slow).toEqual([]);
  });

  it('has an average only for print, made since the letter was last moved', () => {
    const prints = new Set(files.flatMap((f) => f.lines.flatMap((l) => (l.stages ?? []).filter((s) => s.seen && !s.hand).map((s) => `${f.file} ${l.id} ${s.year}, ${windowKey(s.seen!)}, ${s.seen!.scale}`))));
    expect(Object.entries(averages).map(([key, a]) => `${a.form}, ${key}, ${a.scale}`).filter((a) => !prints.has(a)), 'run tools/stack.py with save').toEqual([]);
  });

  it('has a real example behind every form', () => {
    const forms = files.flatMap((f) => f.lines.filter((l) => !l.visits).flatMap((l) => l.stages.map((s) => ({ seen: s.seen, name: `${f.file} ${l.id} ${s.year}` }))));
    const names = new Set(forms.map((f) => f.name));
    expect(forms.filter((f) => !f.seen && !traced.includes(f.name)).map((f) => f.name), 'drawn from memory?').toEqual([]);
    expect(traced.filter((n) => !names.has(n)), 'no such form any more').toEqual([]);
  });
};
