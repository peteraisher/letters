/**
 * Fits a form to the ink of the real letter: `npm run fit -- e small 510` nudges the numbers in letters/e.yaml until our pen
 * covers what the photograph shows. Start from a rough drawing; it moves points, it does not invent strokes.
 * Points that coincide stay together, smooth joins stay smooth (also from one stroke into the next), and upright or level lines stay so.
 * Options: `stiff=3` trusts the drawing more, `near=40` looks less far around it, `pen` also fits the nib, `raw` accepts light ink on dark, `keep=bar,top` leaves strokes alone,
 * `place` moves and sizes the photograph instead of the drawing, `check` measures how far off it is, and fails if the photograph would lie clearly better elsewhere;
 * it also names holes in the letter that we inked over, and strokes drawn in straight lines where the ink is round. `holes` does only that, quickly, and `missed` only names ink we left out, such as a serif; `added` names ink of ours where the letter has none.
 * `round` rounds the corners of a drawing in straight lines where the ink is round (`round dry` only says what that would gain;
 * `round all` rounds every corner, for a fit to straighten where it should).
 * Letters we may measure but not show are listed in letters/seen.yaml: `e small 510: { file, size, at, scale }`.
 */
import { existsSync, mkdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { isScalar, parse, parseDocument } from 'yaml';
import { corners, inkStroke, joints, ribbonPath } from '../src/engine/ribbon';
import type { LetterFile, Photo, Stage } from '../src/engine/types';

const [name, id, when, ...options] = process.argv.slice(2);
const path = `letters/${name}.yaml`;
/** Fits run side by side and share one file: each must read and write it while no other does. */
const alone = (change: () => void) => {
  const lock = `${path}.lock`;
  mkdirSync('proofs/fit', { recursive: true });
  for (let tries = 0; ; tries++) {
    try { mkdirSync(lock); break; } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST' || tries > 400) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try { change(); } finally { rmdirSync(lock); }
};
const text = readFileSync(path, 'utf8');
const file: LetterFile = parse(text);
const line = file.lines.findIndex((l) => l.id === id);
const nth = file.lines[line].stages.findIndex((s) => s.year === +when);
const stage: Stage = structuredClone(file.lines[line].stages[nth]);
const photos: Record<string, Photo> = parse(readFileSync('letters/photos/photos.yaml', 'utf8'));
const extra = existsSync('letters/seen.yaml') ? parse(readFileSync('letters/seen.yaml', 'utf8')) : {};
const light = options.includes('raw') || !!(stage.seen && photos[stage.seen.photo].light); // light ink on dark
const seen = stage.seen ? { ...stage.seen, file: `letters/photos/${photos[stage.seen.photo].file}`, size: photos[stage.seen.photo].size } : extra[`${name} ${id} ${when}`];
if (!seen) throw new Error(`${name} ${id} ${when}: no photograph to fit to`);

// Both the photograph and our drawing are looked at through this window, STEP units to a pixel.
const [X, Y, W, H, STEP] = [-620, -1150, 1240, 1650, 5];
const look = (body: string) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W / STEP}" height="${H / STEP}" viewBox="${X} ${Y} ${W} ${H}"><rect x="${X}" y="${Y}" width="${W}" height="${H}" fill="#fff"/>${body}</svg>`, { font: { loadSystemFonts: false } }).render().pixels;
const grey = (p: Uint8Array) => Float64Array.from({ length: p.length / 4 }, (_, i) => 1 - (p[4 * i] * 0.3 + p[4 * i + 1] * 0.59 + p[4 * i + 2] * 0.11) / 255);
const COLS = W / STEP;
const ROWS = H / STEP;
/** Fills a shape, two scan lines to a pixel: quicker by far than a real renderer, and near enough to measure with. */
function fill(outline: string): Float32Array {
  const p = outline.match(/-?[\d.]+/g)!.map(Number);
  const out = new Float32Array(COLS * ROWS);
  const lines: [number, number][][] = Array.from({ length: 2 * ROWS }, () => []);
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const [x1, y1, x2, y2] = [(p[j] - X) / STEP, ((p[j + 1] - Y) / STEP) * 2, (p[i] - X) / STEP, ((p[i + 1] - Y) / STEP) * 2];
    const [from, to] = [Math.max(0, Math.ceil(Math.min(y1, y2) - 0.5)), Math.min(2 * ROWS - 1, Math.ceil(Math.max(y1, y2) - 0.5) - 1)];
    for (let r = from; r <= to; r++) lines[r].push([x1 + ((r + 0.5 - y1) / (y2 - y1)) * (x2 - x1), y2 > y1 ? 1 : -1]);
  }
  lines.forEach((cuts, r) => {
    cuts.sort((m, n) => m[0] - n[0]);
    let wind = 0;
    for (let i = 0; i + 1 < cuts.length; i++) {
      wind += cuts[i][1];
      if (!wind) continue;
      const [l, e] = [Math.max(0, cuts[i][0]), Math.min(COLS, cuts[i + 1][0])];
      for (let x = Math.floor(l); x < e; x++) out[(r >> 1) * COLS + x] += (Math.min(e, x + 1) - Math.max(l, x)) / 2;
    }
  });
  return out;
}
const known = new Map<string, Float32Array>();
const drawn = (s: Stage) => {
  const all = new Float32Array(COLS * ROWS);
  const joined = [...joints(s).flat(), ...corners(s)];
  for (const [key, stroke] of Object.entries(s.strokes)) {
    const [first, last] = [0, 1].map((end) => joined.some((e) => e.into === key && e.end === end));
    const code = JSON.stringify([key, stroke, s.pen, first, last]);
    if (!known.has(code)) {
      if (known.size > 400) known.clear();
      known.set(code, fill(ribbonPath(inkStroke(stroke, s, [first, last]))));
    }
    const one = known.get(code)!;
    for (let i = 0; i < all.length; i++) if (one[i] > all[i]) all[i] = one[i] > 1 ? 1 : one[i];
  }
  return all;
};

let [ax, ay] = seen.at;
const mime = seen.file.endsWith('png') ? 'png' : 'jpeg';
const data = `data:image/${mime};base64,${readFileSync(seen.file).toString('base64')}`;
const expose = () => {
  const p = grey(look(`<image transform="scale(${seen.scale}) translate(${-ax} ${-ay})" width="${seen.size[0]}" height="${seen.size[1]}" href="${data}"/>`));
  return light ? p.map((v) => 1 - v) : p;
};
const photo = expose();

// Only the surroundings of the rough drawing count, so that neighbouring letters do not pull.
const first = drawn(stage);
const cols = W / STEP;
const reach = Math.round(+(options.find((o) => o.startsWith('near='))?.slice(5) ?? 70) / STEP);
const near = new Uint8Array(first.length);
first.forEach((v, i) => {
  if (v < 0.5) return;
  for (let dy = -reach; dy <= reach; dy += 2) for (let dx = -reach; dx <= reach; dx += 2) {
    if (dx * dx + dy * dy > reach * reach) continue;
    for (const j of [i + dx + dy * cols, i + dx + 1 + dy * cols, i + dx + (dy + 1) * cols, i + dx + 1 + (dy + 1) * cols]) if (j >= 0 && j < near.length) near[j] = 1;
  }
});
// Neighbours that touch this letter, or crowd it, are not measured.
for (const [l, t, r, b] of (seen.not ?? []) as number[][]) near.forEach((_, i) => { const [x, y] = [X + (i % COLS) * STEP, Y + Math.floor(i / COLS) * STEP]; if (x >= l && x <= r && y >= t && y <= b) near[i] = 0; });
// Paper and ink: the shades either side of the best split (Otsu), turned into 0 and 1.
const shades = [...photo].filter((_, i) => near[i]).sort((a, b) => a - b);
const sums = [0];
for (const v of shades) sums.push(sums.at(-1)! + v);
let [best, split] = [-1, 0.5];
for (let t = 0.05; t < 0.95; t += 0.01) {
  const k = shades.findIndex((v) => v > t);
  if (k < 1) continue;
  const spread = k * (shades.length - k) * (sums[k] / k - (sums.at(-1)! - sums[k]) / (shades.length - k)) ** 2;
  if (spread > best) [best, split] = [spread, t];
}
const soft = 0.06;
const develop = (p: Float64Array) => p.map((v) => Math.min(1, Math.max(0, (v - split) / soft + 0.5)));
let ink = develop(photo);
let area = 0;
const weigh = () => (area = ink.reduce((s, v, i) => s + (near[i] ? v : 0), 0));
weigh();
const miss = (s: Stage) => { const d = drawn(s); let sum = 0; for (let i = 0; i < d.length; i++) if (near[i]) sum += Math.abs(d[i] - ink[i]); return sum / area; };

/** How deep inside a marked area each spot lies, in pixels. */
const depths = (deep: number[]) => {
  // Distance to the nearest spot that agrees, by two sweeps.
  const pass = (from: number, to: number, by: number, around: [number, number][]) => { for (let i = from; i !== to; i += by) if (deep[i]) deep[i] = Math.min(...around.map(([j, far]) => (deep[i + j * by] ?? 0) + far)); };
  const around: [number, number][] = [[-1, 1], [-COLS, 1], [-COLS - 1, Math.SQRT2], [-COLS + 1, Math.SQRT2]];
  deep.forEach((v, i) => { if (v) deep[i] = 1e6; });
  pass(0, deep.length, 1, around);
  pass(deep.length - 1, -1, -1, [...around, [0, 0]]);
  return deep;
};
const spot = (i: number) => [X + (i % COLS) * STEP, Y + Math.floor(i / COLS) * STEP];
/** The widest spot where we drew and the scribe did not: a side that leans or a stroke that overshoots hides well in an average. */
const worst = () => {
  const d = drawn(stage);
  const deep = depths(Array.from(d, (v, i) => (v > 0.5 && ink[i] < 0.5 && near[i] ? 1 : 0)));
  const top = deep.reduce((a, v, i) => (v > deep[a] ? i : a), 0);
  return [Math.round(2 * deep[top] * STEP), ...spot(top)];
};
/** Ink spreads a little around every stroke; a part this wide is more than that. From 60 on, `check` fails. */
const LEFT = 36;
/** Ink blurs and pens wobble about this far from where we draw. */
const REACH = 40;
/** Spots looked at by eye that are no part of the letter: a neighbour that touches it, a crack, a blot. */
const looked: [number, number, string?][] = parse(readFileSync('scripts/looked.yaml', 'utf8'))?.[`${name} ${id} ${when}`] ?? [];
/** Both ends of every stroke: where it is, and which way the pen was heading. */
const ends = Object.values(stage.strokes).flatMap((s) => {
  const n = ((typeof s === 'string' ? s : s.d).match(/-?\d*\.?\d+/g) ?? []).map(Number);
  const p = Array.from({ length: n.length >> 1 }, (_, i) => [n[2 * i], n[2 * i + 1]]);
  return [p, [...p].reverse()].map((q) => {
    const from = q.slice(0, -1).reverse().find(([x, y]) => Math.hypot(x - q[q.length - 1][0], y - q[q.length - 1][1]) > 5) ?? q[0];
    return [q[q.length - 1], from];
  });
});
/** Ink straight ahead of a stroke's end is most likely the rest of that stroke: the curl of the c of 350 was once excused as a neighbour. */
const ahead = (x: number, y: number) => ends.some(([[ex, ey], [fx, fy]]) => {
  const [dx, dy, hx, hy] = [x - ex, y - ey, ex - fx, ey - fy];
  const far = Math.hypot(dx, dy);
  return far > 10 && far < 120 && (dx * hx + dy * hy) / far / Math.hypot(hx, hy) > 0.1; // a curl turns aside
});
/** An excuse only counts if it says what the ink is: the dash through the x of 1457 was once excused without a word. */
const excused = (x: number, y: number) => looked.some(([u, v, why]) => Math.hypot(u - x, v - y) < 45 && why);
/** The widest spots of a marked area, no narrower than `least`: [width, x, y] of each. */
const widest = (deep: number[], least: number) => {
  const found: number[][] = [];
  for (let k = 0; k < 12; k++) {
    const top = deep.reduce((a, v, i) => (v > deep[a] ? i : a), 0);
    if (2 * deep[top] * STEP < least) break;
    const [x, y] = spot(top);
    found.push([Math.round(2 * deep[top] * STEP), x, y]);
    deep.forEach((_, i) => { const [u, v] = spot(i); if (Math.hypot(u - x, v - y) < 90) deep[i] = 0; });
  }
  return found;
};
/** A typeface has clean edges, so there ink of ours beside it is a fault: a corner that sticks out, a bar that runs too far. */
const clean = !stage.seen && /\/faces\/(futura|didot)/.test(seen.file);
const ADDED = clean ? 20 : LEFT;
/** Ink of ours where the letter has none. */
const added = () => {
  if (seen.eye || (stage.seen && photos[stage.seen.photo].rough)) return [];
  const d = drawn(stage);
  return widest(depths(Array.from(d, (v, i) => (v > 0.5 && ink[i] < 0.5 && near[i] ? 1 : 0))), ADDED);
};
const over = () => added().map(([size, x, y]) => `, ADDED ink ${size} wide at ${x} ${y}`).join('');
/** Parts of the letter that we left out, a serif or a whole stroke: ink that hangs together with ours, but that we never drew. [width, x, y] of each. */
const missed = () => {
  if (seen.eye || (stage.seen && photos[stage.seen.photo].rough)) return [];
  return widest(depths(leftOut()), LEFT);
};
/** The ink that hangs together with ours and that we did not draw: 1 where it is. */
const leftOut = () => {
  const d = drawn(stage);
  // What touches our drawing is this letter; the rest is its neighbours.
  const ours = new Uint8Array(d.length);
  const pool = [...d.keys()].filter((i) => d[i] > 0.5 && ink[i] > 0.5);
  for (const i of pool) ours[i] = 1;
  for (let n = 0; n < pool.length; n++) for (const j of [pool[n] - 1, pool[n] + 1, pool[n] - COLS, pool[n] + COLS]) if (!ours[j] && near[j] && ink[j] > 0.5) { ours[j] = 1; pool.push(j); }
  return Array.from(d, (v, i) => (ours[i] && v < 0.5 ? 1 : 0));
};
/** Thin parts that we left out: the end of a wedge, a fork, a tick, the head of a stem. They are too narrow for `missed`, but they reach far from our drawing. [how far, x, y] of each. */
const reaching = () => {
  if (seen.eye || (stage.seen && photos[stage.seen.photo].rough)) return [];
  const [d, out] = [drawn(stage), leftOut()];
  const far = depths(Array.from(d, (v) => (v < 0.5 ? 1 : 0))).map((v, i) => (out[i] ? v / 2 : 0));
  return widest(far, REACH).filter(([, x, y]) => options.includes('all') || !excused(x, y));
};
const spurs = () => reaching().map(([size, x, y]) => `, REACHES OUT ${size} at ${x} ${y}${ahead(x, y) ? ' past the END of a stroke' : ''}`).join('');
const left = () => missed().map(([size, x, y]) => `, LEFT OUT ink ${size} wide at ${x} ${y}`).join('');
if (options.includes('missed')) { console.log(`${name} ${id} ${when}${left()}${spurs()}`); if (options.includes('sheet') && (missed().length || reaching().length)) draw(); process.exit(); }

if (options.includes('added')) { console.log(`${name} ${id} ${when}${clean ? added().some(([size]) => size >= 36) ? ' STICKS OUT' : ' (font)' : ''}${over()}`); if (options.includes('sheet') && added().length) draw(); process.exit(); }

/** Holes in the letter that we inked over, and holes we drew where the scribe left none: [size, x, y] of each. */
const holes = (mine: ArrayLike<number>, theirs: ArrayLike<number>) => {
  const seenAt = new Uint8Array(COLS * ROWS);
  const found: [number, number, number][] = [];
  for (let s = 0; s < seenAt.length; s++) {
    if (seenAt[s] || theirs[s] >= 0.5) continue;
    const pool = [s];
    let open = false;
    seenAt[s] = 1;
    for (let n = 0; n < pool.length; n++) {
      const i = pool[n];
      const x = i % COLS;
      if (!x || x === COLS - 1 || i < COLS || i >= COLS * (ROWS - 1)) { open = true; continue; }
      for (const j of [i - 1, i + 1, i - COLS, i + COLS]) if (!seenAt[j] && theirs[j] < 0.5) { seenAt[j] = 1; pool.push(j); }
    }
    const covered = pool.filter((i) => mine[i] > 0.5).length;
    if (open || pool.length < 24 || covered < pool.length * 0.7) continue;
    const mid = (f: (i: number) => number) => Math.round(pool.reduce((a, i) => a + f(i), 0) / pool.length) * STEP;
    found.push([Math.round(Math.sqrt(pool.length) * STEP), X + mid((i) => i % COLS), Y + mid((i) => Math.floor(i / COLS))]);
  }
  return found;
};
const filled = () => holes(drawn(stage), ink).map(([size, x, y]) => `, FILLED a hole ${size} wide at ${x} ${y}`).join('');
if (options.includes('holes')) { console.log(`${name} ${id} ${when}${filled()}`); process.exit(); }

/** The same points as a path of straight lines, with a curve through those that are `bent`. */
const curved = (d: string, bent: number[]) => {
  const n = d.match(/-?[\d.]+/g)!.map(Number);
  const p = Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i], n[2 * i + 1]]);
  const far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  /** The handle at point i on the side of its neighbour j. */
  const handle = (i: number, j: number) => {
    const long = far(p[i], p[j]) * 0.36;
    const [a, b] = bent[i - 1] ? [p[i - (j - i)], p[j]] : [p[i], p[j]];
    return p[i].map((v, k) => Math.round(v + ((b[k] - a[k]) / far(a, b)) * long)).join(' ');
  };
  return p.slice(1).reduce((out, q, k) => out + (bent[k - 1] || bent[k] ? ` C${handle(k, k + 1)} ${handle(k + 1, k)} ` : ' L') + q.join(' '), `M${p[0].join(' ')}`);
};
/** The strokes in straight lines, bent where the ink is round. */
const bend = (all = false) => {
  let now = miss(stage);
  const changed = new Map<string, string>();
  for (const stroke of Object.values(stage.strokes)) {
    if (!/^M[^A-Z]*(L[^A-Z]*){2,}$/.test(stroke.d)) continue;
    const { d } = stroke;
    const by: number[] = Array.from({ length: d.match(/L/g)!.length - 1 }, () => 0);
    for (let turn = 0; turn < 2; turn++) by.forEach((_, i) => {
      for (const cut of [0, 1]) {
        const old = by[i];
        const before = stroke.d;
        by[i] = cut;
        stroke.d = curved(d, by);
        const m = miss(stage);
        if (all ? cut : m < now - (cut ? 0.001 : 0)) now = m; else { by[i] = old; stroke.d = before; }
      }
    });
    if (by.some(Boolean)) changed.set(d, stroke.d);
  }
  return { now, changed };
};
// `place` leaves the drawing alone and moves the photograph under it. `check` only says whether it should move.
if (options.includes('place') || options.includes('check')) {
  const place = options.includes('place');
  const was = miss(stage);
  const straight = structuredClone(stage.strokes);
  const bent = place ? 0 : was - bend().now;
  stage.strokes = straight;
  let now = was;
  // One sharp exposure of the surroundings, then read off wherever the photograph is moved to.
  const [M, FINE] = [200, 2.5];
  const [cw, ch] = [(W + 2 * M) / FINE, (H + 2 * M) / FINE];
  const [ox, oy, ok] = [ax, ay, seen.scale];
  const wideShot = grey(new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}" viewBox="${X - M} ${Y - M} ${W + 2 * M} ${H + 2 * M}"><rect x="-9999" y="-9999" width="19999" height="19999" fill="#fff"/><image transform="scale(${ok}) translate(${-ox} ${-oy})" width="${seen.size[0]}" height="${seen.size[1]}" href="${data}"/></svg>`, { font: { loadSystemFonts: false } }).render().pixels);
  const slide = () => Float64Array.from({ length: COLS * ROWS }, (_, i) => {
    const [ux, uy] = [X + ((i % COLS) + 0.5) * STEP, Y + (Math.floor(i / COLS) + 0.5) * STEP];
    const [px, py] = [ux / seen.scale + ax, uy / seen.scale + ay]; // the pixel now under this spot
    const [fx, fy] = [((px - ox) * ok - X + M) / FINE - 1, ((py - oy) * ok - Y + M) / FINE - 1].map((v, k) => Math.min((k ? ch : cw) - 2, Math.max(0, Math.round(v))));
    const j = fy * cw + fx;
    const v = (wideShot[j] + wideShot[j + 1] + wideShot[j + cw] + wideShot[j + cw + 1]) / 4;
    return light ? 1 - v : v;
  });
  const shift = (dx: number, dy: number, grow: number) => {
    const old = [ax, ay, seen.scale, ink, area] as const;
    ax += dx / seen.scale; ay += dy / seen.scale; seen.scale *= 1 + grow;
    ink = develop(slide()); weigh();
    const m = miss(stage);
    if (m < now - 1e-4) { now = m; return true; }
    [ax, ay, seen.scale, ink, area] = old;
    return false;
  };
  const sure = [ax, ay, seen.scale];
  const [firstInk, firstArea] = [ink, area];
  {
    for (const step of place ? [24, 12, 6, 3] : [18, 9]) for (let round = 0; round < (place ? 3 : 2); round++) {
      const moves = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0, -1.17, 1], [0, 1.17, -1]].map(([x, y, g]) => { let n = 0; while (n < 4 && shift(x * step, y * step, (g * step) / 600)) n++; return n; });
      if (!moves.some(Boolean)) break;
    }
  }
  const [bare, bx, by] = worst();
  if (place) alone(() => {
  if (!stage.seen) {
    const list = readFileSync('letters/seen.yaml', 'utf8').split('\n');
    const i = list.findIndex((l) => l.startsWith(`${name} ${id} ${when}:`));
    list[i] = `${name} ${id} ${when}: ${JSON.stringify({ ...seen, at: [+ax.toFixed(1), +ay.toFixed(1)], scale: +seen.scale.toFixed(2) })}`;
    writeFileSync('letters/seen.yaml', list.join('\n'));
  } else {
    const text = readFileSync(path, 'utf8');
    const node = (k: string) => (parseDocument(text).getIn(['lines', line, 'stages', nth, 'seen', k], true) as { range: [number, number] }).range;
    const [[a, b], [c, d]] = [node('at'), node('scale')];
    writeFileSync(path, `${text.slice(0, a)}[${ax.toFixed(1)}, ${ay.toFixed(1)}]${text.slice(b, c)}${seen.scale.toFixed(2)}${text.slice(d)}`);
  }
  });
  // Three points is more than noise: the photograph would lie better somewhere else.
  const astray = !place && !seen.eye && !clean && was - now > 0.03;
  if (!place) { [ax, ay, seen.scale] = sure; [ink, area] = [firstInk, firstArea]; process.exitCode = astray || missed().some(([size]) => size >= 60) ? 1 : 0; }
  console.log(`${name} ${id} ${when}: off by ${(was * 100).toFixed(0)}%${astray ? ' MISPLACED' : ''}, ${bare} wide with no ink at ${bx} ${by}${place ? '' : filled() + left() + spurs()}${bent > 0.012 ? `, drawn STRAIGHT where the ink is round (${(bent * 100).toFixed(1)}%)` : ''}${place ? ` → ${(now * 100).toFixed(0)}%, at ${ax.toFixed(1)}, ${ay.toFixed(1)}, scale ${seen.scale.toFixed(2)}` : ''}`);
  draw();
  process.exit();
}

// `round` rounds the corners where the ink does. A rough drawing in straight lines is quick to make, and easy to forget about.
if (options.includes('round')) {
  const was = miss(stage);
  const { now, changed } = bend(options.includes('all'));
  if (!options.includes('dry')) alone(() => {
    let text = readFileSync(path, 'utf8');
    const [a, b] = (parseDocument(text).getIn(['lines', line, 'stages', nth], true) as { range: [number, number] }).range;
    let own = text.slice(a, b);
    for (const [from, to] of changed) own = own.replace(from, to);
    text = text.slice(0, a) + own + text.slice(b);
    writeFileSync(path, text);
  });
  console.log(`${name} ${id} ${when}: ${(was * 100).toFixed(1)}% → ${(now * 100).toFixed(1)}% with ${changed.size} strokes rounded`);
  process.exit();
}

// The numbers we may move. Equal points, and the ends of upright and level lines, move as one.
const kept = new Set(options.find((o) => o.startsWith('keep='))?.slice(5).split(','));
type Coord = { key: string; at: number; axis: number };
const parts: Record<string, (string | number)[]> = {};
const coords: Coord[] = [];
const smooth: [Coord[], Coord[], Coord[]][] = [];
const tips: { key: string; point: Coord[]; next: Coord[]; line: boolean }[] = []; // ends of strokes, with the handle (or the line's far point) beside each
const rigid = new Set<Coord[]>(); // far points of lines: they lead, and a curve's handle follows
for (const [key, { d }] of Object.entries(stage.strokes)) {
  const tokens = d.match(/[A-Za-z]|-?[\d.]+/g)!.map((t) => (/[A-Za-z]/.test(t) ? t : +t));
  parts[key] = tokens;
  if (/[^MLC\s\d.\-,]/.test(d)) { kept.add(key); continue; } // arcs are drawn, not traced
  let axis = 0;
  const own: Coord[] = [];
  const role: string[] = [];
  let command = 'M';
  let n = 0;
  tokens.forEach((t, at) => {
    if (typeof t === 'string') { command = t; n = 0; return; }
    own.push({ key, at, axis });
    if (axis === 0) role.push(command === 'C' ? ['h', 'h', 'p'][n++ % 3] : command === 'L' ? 'l' : 'p');
    axis = 1 - axis;
  });
  coords.push(...own);
  const pts = role.map((_, i) => own.slice(2 * i, 2 * i + 2));
  const xy = (c: Coord[]) => c.map((v) => tokens[v.at] as number);
  for (const [point, next, line] of [[pts[0], pts[1], role[1] === 'l'], [pts.at(-1)!, pts.at(-2)!, role.at(-1) === 'l']] as const) {
    tips.push({ key, point, next, line });
    if (line) rigid.add(next);
  }
  for (let i = 1; i + 1 < pts.length; i++) {
    if (role[i] !== 'p' || role[i + 1] !== 'h' || role[i - 1] !== 'h') continue;
    const [[a, b], [c, e], [f, g]] = [pts[i - 1], pts[i], pts[i + 1]].map(xy);
    const [u, v] = [Math.atan2(e - b, c - a), Math.atan2(g - e, f - c)];
    if (Math.abs(Math.sin(u - v)) < 0.15 && Math.cos(u - v) > 0) smooth.push([pts[i - 1], pts[i], pts[i + 1]]);
  }
}
const value = (c: Coord) => parts[c.key][c.at] as number;
// Where one stroke carries on from another, a nearly smooth join was meant to be smooth: line the two handles up.
tips.forEach((p, i) => tips.slice(i + 1).forEach((q) => {
  if (p.key === q.key || kept.has(p.key) || kept.has(q.key) || (p.line && q.line)) return;
  const [[x, y], [x2, y2], [ax, ay], [bx, by]] = [p.point, q.point, p.next, q.next].map((c) => c.map(value));
  if (x !== x2 || y !== y2) return;
  const [u, v] = [Math.atan2(y - ay, x - ax), Math.atan2(by - y, bx - x)];
  if (Math.abs(Math.sin(u - v)) > 0.45 || Math.cos(u - v) < 0) return;
  const [m, n] = p.line ? [u, u] : q.line ? [v, v] : [u, v];
  const [cos, sin] = [Math.cos(m) + Math.cos(n), Math.sin(m) + Math.sin(n)].map((n, _, [c, d]) => n / Math.hypot(c, d));
  for (const [handle, way] of [[p.next, -1], [q.next, 1]] as const) {
    if (rigid.has(handle)) continue;
    const length = Math.hypot(value(handle[0]) - x, value(handle[1]) - y);
    parts[handle[0].key][handle[0].at] = x + way * cos * length;
    parts[handle[1].key][handle[1].at] = y + way * sin * length;
  }
  smooth.push([p.next, p.point, q.next]);
}));
const group = coords.map((_, i) => i);
const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])));
const tie = (i: number, j: number) => (group[root(i)] = root(j));
for (let i = 0; i < coords.length; i += 2) {
  for (let j = 0; j < i; j += 2) if (value(coords[i]) === value(coords[j]) && value(coords[i + 1]) === value(coords[j + 1])) { tie(i, j); tie(i + 1, j + 1); }
  const c = coords[i];
  if (parts[c.key][c.at - 1] === 'L' && i >= 2 && coords[i - 2].key === c.key) for (const k of [0, 1]) if (value(coords[i + k]) === value(coords[i - 2 + k])) tie(i + k, i - 2 + k);
}
const free = [...new Set(coords.map((_, i) => root(i)))].filter((r) => coords.every((c, i) => root(i) !== r || !kept.has(c.key)))
  .map((r) => coords.filter((_, i) => root(i) === r));

const write = () => { for (const [key, p] of Object.entries(parts)) if (!kept.has(key)) stage.strokes[key].d = p.map((t) => (typeof t === 'number' ? +t.toFixed(1) : t)).join(' ').replace(/([A-Z]) /g, '$1'); };
const lone = (c: Coord) => free.some((f) => f.length === 1 && f[0] === c);
/** Keeps smooth joins smooth: the handle that was not moved swings round to stay in line. */
const settle = (moved: Coord[]) => {
  for (const [a, p, b] of smooth) {
    const xy = (q: Coord[]) => q.map(value);
    const [[ax, ay], [px, py], [bx, by]] = [a, p, b].map(xy);
    const turn = (still: Coord[], from: number[], sx: number, sy: number) => {
      if (!still.every(lone)) return;
      const [len, r] = [Math.hypot(from[0], from[1]), Math.hypot(sx, sy) || 1];
      parts[still[0].key][still[0].at] = px + (sx / r) * len;
      parts[still[1].key][still[1].at] = py + (sy / r) * len;
    };
    if (rigid.has(a)) turn(b, [bx - px, by - py], px - ax, py - ay);
    else if (rigid.has(b)) turn(a, [px - ax, py - ay], px - bx, py - by);
    else if (moved.some((m) => b.includes(m))) turn(a, [px - ax, py - ay], px - bx, py - by);
    else if (moved.some((m) => a.includes(m) || p.includes(m))) turn(b, [bx - px, by - py], px - ax, py - ay);
  }
};
const nib = options.includes('pen') ? (['width', 'thin', 'angle'] as const).filter((k) => stage.pen[k] !== undefined) : [];
const copy = () => JSON.stringify([parts, stage.pen]);
const restore = (s: string) => { const [p, pen] = JSON.parse(s); Object.assign(parts, p); stage.pen = pen; write(); };

// A hand moves smoothly: straying from the rough drawing costs a little, and bending a handle away from its point costs more.
const origin = coords.map(value);
const stiff = +(options.find((o) => o.startsWith('stiff='))?.slice(6) ?? 1);
const strain = () => {
  let sum = 0;
  coords.forEach((c, i) => {
    const moved = value(c) - origin[i];
    sum += 0.0012 * (moved / 30) ** 2;
    if (i >= 2 && coords[i - 2].key === c.key) sum += 0.006 * ((moved - (value(coords[i - 2]) - origin[i - 2])) / 30) ** 2;
  });
  return sum * stiff;
};
const cost = () => miss(stage) + strain();
const before = miss(stage);
let now = cost();
for (const step of [26, 14, 8, 4, 2]) {
  for (let round = 0; round < 7; round++) {
    const start = now;
    const attempt = (change: () => void) => { const old = copy(); change(); write(); const m = cost(); if (m < now - 1e-5) { now = m; return true; } restore(old); return false; };
    if (round === 0) for (const axis of [0, 1]) for (const by of [step, -step]) while (attempt(() => coords.filter((c) => c.axis === axis && !kept.has(c.key)).forEach((c) => ((parts[c.key][c.at] as number) += by))));
    for (const f of free) for (const by of [step, -step]) if (attempt(() => { for (const c of f) (parts[c.key][c.at] as number) += by; settle(f); })) break;
    for (const k of nib) for (const by of [step, -step]) if (attempt(() => { const v = stage.pen[k]! + by * (k === 'thin' ? 0.01 : 0.8); stage.pen[k] = k === 'thin' ? Math.min(1, Math.max(0.06, v)) : Math.max(8, v); })) break;
    if (start - now < 0.0008) break;
  }
}

// Put the numbers back where they stood; comments and layout stay as they are. Read afresh: other fits may be running.
alone(() => {
  const latest = readFileSync(path, 'utf8');
  const doc = parseDocument(latest);
  const changes: [number, number, string][] = [];
  const put = (keys: string[], v: string) => {
    const node = doc.getIn(['lines', line, 'stages', nth, ...keys], true);
    if (isScalar(node) && node.range) changes.push([node.range[0], node.range[1], v]);
  };
  for (const key of Object.keys(parts)) if (!kept.has(key)) put(['strokes', key, 'd'], stage.strokes[key].d.replace(/-?\d+\.\d+/g, (n) => String(Math.round(+n))));
  for (const k of nib) put(['pen', k], String(+stage.pen[k]!.toFixed(k === 'thin' ? 2 : 0)));
  writeFileSync(path, changes.sort((p, q) => q[0] - p[0]).reduce((out, [from, to, v]) => out.slice(0, from) + v + out.slice(to), latest));
});
console.log(`${name} ${id} ${when}: off by ${(before * 100).toFixed(0)}% → ${(miss(stage) * 100).toFixed(0)}%${nib.length ? ` pen ${JSON.stringify(stage.pen)}` : ''}`);

draw();

/** The photograph, and beside it the photograph with our strokes on top. */
function draw() {
  const picture = (body: string, x: number) => `<svg x="${x}" width="${W}" height="${H}" viewBox="${X} ${Y} ${W} ${H}"><rect x="${X}" y="${Y}" width="${W}" height="${H}" fill="#fff"/>${body}</svg>`;
  const shot = `<image transform="scale(${seen.scale}) translate(${-ax} ${-ay})" width="${seen.size[0]}" height="${seen.size[1]}" href="data:image/${mime};base64,${readFileSync(seen.file).toString('base64')}"/>`;
  const over = Object.entries(stage.strokes).map(([, k], i) => { const c = ['#d0103a', '#1060d0', '#109040', '#b06000', '#8020b0'][i % 5]; return `<path d="${ribbonPath(inkStroke(k, stage))}" fill="${c}" fill-opacity=".3" stroke="${c}" stroke-width="6"/><path d="${k.d}" fill="none" stroke="#000" stroke-width="5"/>`; }).join('');
  // For looking: the spots left out numbered on the photograph, in the order they are named, and the masks.
  if (options.includes('sheet')) {
    const spots = (options.includes('added') ? added() : [...missed(), ...reaching()]).map(([size, x, y], i) => `<circle cx="${x}" cy="${y}" r="${size / 2 + 14}" fill="none" stroke="#f0f" stroke-width="9"/><text x="${x + 34}" y="${y - 30}" font-size="88" font-weight="bold" fill="#f0f">${i + 1}</text>`).join('');
    const lines = Object.values(stage.strokes).map((k) => `<path d="${ribbonPath(inkStroke(k, stage))}" fill="#1060d0" fill-opacity=".25" stroke="#1060d0" stroke-width="7"/>`).join('');
    const boxes = ((seen.not ?? []) as number[][]).map(([l, t, r, b]) => `<rect x="${l}" y="${t}" width="${r - l}" height="${b - t}" fill="#f80" fill-opacity=".25"/>`).join('');
    const grid = [-400, -200, 0, 200, 400].map((v) => `<path d="M${v} ${Y}V${Y + H}M${X} ${v - 200}h${W}" stroke="#0aa" stroke-width="2" opacity=".5"/>`).join('');
    mkdirSync('proofs/missed', { recursive: true });
    writeFileSync(`proofs/missed/${name}-${id}-${when}.png`, new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${picture(shot + grid + lines + boxes + spots + `<text x="${X + 15}" y="${Y + 90}" font-size="88" font-weight="bold" fill="#c00">${name} ${id} ${when}</text>`, 0)}</svg>`, { fitTo: { mode: 'width', value: 320 }, font: { loadSystemFonts: false, fontFiles: ['/System/Library/Fonts/Supplemental/Arial.ttf'], defaultFontFamily: 'Arial' } }).render().asPng());
    return;
  }
  const rule = [0, -470, -700].map((y) => `<path d="M${X} ${y}h${W}" stroke="#0aa" stroke-width="3"/>`).join('');
  mkdirSync('proofs/fit', { recursive: true });
  writeFileSync(`proofs/fit/${name}-${id}-${when}.png`, new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${2 * W}" height="${H}">${picture(shot + rule, 0)}${picture(shot + rule + over, W)}</svg>`, { fitTo: { mode: 'width', value: 900 }, font: { loadSystemFonts: false, fontFiles: ['/System/Library/Fonts/Supplemental/Arial.ttf'], defaultFontFamily: 'Arial' } }).render().asPng());
}
