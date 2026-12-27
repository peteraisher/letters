import { bluntness, CAP, ROUND, write, type Nib, type Ribbon, type Run, type Shape } from './ribbon';

type Points = Float64Array;
/** A stroke being blended: spine, direction, and the two edges as seen by someone walking along it. */
interface Walk {
  c: Points;
  angle: Points;
  a: Points;
  b: Points;
  /** Serifs, kept apart from the edges so that they can grow and retract on their own. */
  feet?: { a: Points; b: Points };
  soft: number;
  fold: number;
  nib?: Nib & { size: Points };
  written?: boolean;
}

/** How near an end must be to another stroke to count as touching it. */
const TOUCH = 90;
/** How strongly matching keeps to equal distance along the stroke, against equal direction. */
const STAY = 2;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const less = (x: Points, y?: Points) => (y ? x.map((v, i) => v - y[i]) : x);
const mix = (x: Points, y: Points, t: number) => x.map((v, i) => v + (y[i] - v) * t);
const around = (points: Points, angle: number, [cx, cy]: readonly number[] = [0, 0], [ox, oy]: readonly number[] = [0, 0]) => {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const out = new Float64Array(points.length);
  for (let i = 0; i < points.length; i += 2) {
    const [x, y] = [points[i] - cx, points[i + 1] - cy];
    out[i] = x * cos - y * sin + ox;
    out[i + 1] = x * sin + y * cos + oy;
  }
  return out;
};
/** Edges turned by each point's own direction, into or out of the walker's view. */
const turnEach = (e: Points, angle: Points, way: 1 | -1) => {
  const out = new Float64Array(e.length);
  for (let i = 0; i < angle.length; i++) {
    const [cos, sin] = [Math.cos(angle[i] * way), Math.sin(angle[i] * way)];
    out[2 * i] = e[2 * i] * cos - e[2 * i + 1] * sin;
    out[2 * i + 1] = e[2 * i] * sin + e[2 * i + 1] * cos;
  }
  return out;
};
/** Values at fractional positions, `size` numbers each. */
const pick = (points: Points, at: number[], size = 2) => {
  const out = new Float64Array(at.length * size);
  at.forEach((x, n) => {
    const i = Math.min(Math.floor(x), points.length / size - 2);
    for (let k = 0; k < size; k++) out[n * size + k] = points[i * size + k] * (1 - x + i) + points[(i + 1) * size + k] * (x - i);
  });
  return out;
};
/** Takes needles off an edge: where it runs out and comes back within a hair's breadth, it goes straight on instead. */
const pinch = (e: Points) => {
  const n = e.length / 2;
  const gap = (i: number, j: number) => Math.hypot(e[2 * j] - e[2 * i], e[2 * j + 1] - e[2 * i + 1]);
  for (let i = CAP - 4; i < n - CAP; i++) {
    let run = 0;
    let end = i;
    for (let j = i + 1; j < Math.min(i + 40, n - CAP + 4) && run < 160; j++) {
      run += gap(j - 1, j);
      if (gap(i, j) < 5 && run > 2.5 * gap(i, j) + 3) end = j;
    }
    for (let j = i + 1; j < end; j++) {
      const f = (j - i) / (end - i);
      for (const k of [0, 1]) e[2 * j + k] = e[2 * i + k] * (1 - f) + e[2 * end + k] * f;
    }
    i = Math.max(i, end - 1);
  }
  return e;
};
/** Eases sudden jumps in a matching; its two ends stay where they are. */
const ease = (at: number[]) => {
  for (let pass = 0; pass < 3; pass++) {
    at = at.map((_, i) => {
      const reach = Math.min(8, i, at.length - 1 - i);
      let sum = 0;
      for (let j = i - reach; j <= i + reach; j++) sum += at[j];
      return sum / (2 * reach + 1);
    });
  }
  return at;
};

/**
 * Pairs up points of two strokes, in order, so that bends meet bends. Distance along the
 * stroke alone would pair the bend of a long tail with the straight stem above a short one.
 */
function pair(p: Points, q: Points): [number, number][] {
  const [n, m] = [p.length, q.length];
  // The same direction can be written a full turn apart: bring the middles together.
  const lap = Math.round((q[m >> 1] - p[n >> 1]) / (2 * Math.PI)) * 2 * Math.PI;
  const cost = new Float64Array(n * m);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const before =
        i && j ? Math.min(cost[(i - 1) * m + j - 1], cost[(i - 1) * m + j], cost[i * m + j - 1])
        : i ? cost[(i - 1) * m] : j ? cost[j - 1] : 0;
      cost[i * m + j] = before + (q[j] - lap - p[i]) ** 2 + STAY * (i / (n - 1) - j / (m - 1)) ** 2 + 1e-4;
    }
  }
  const pairs: [number, number][] = [];
  for (let i = n - 1, j = m - 1; ; ) {
    pairs.push([i, j]);
    if (!i && !j) break;
    if (!i) j--;
    else if (!j) i--;
    else {
      const [both, up, left] = [cost[(i - 1) * m + j - 1], cost[(i - 1) * m + j], cost[i * m + j - 1]];
      if (both <= up && both <= left) (i--, j--);
      else if (up <= left) i--;
      else j--;
    }
  }
  return pairs.reverse();
}

/** Matches two strokes: ends with ends, point for point, and the rest by bend. */
function match(p: Walk, q: Walk): [number, number][] {
  const [n, m] = [p.angle.length - 1, q.angle.length - 1];
  const body = pair(p.angle.slice(CAP, n + 1 - CAP), q.angle.slice(CAP, m + 1 - CAP));
  const [i, j] = [ease(body.map((b) => b[0])), ease(body.map((b) => b[1]))];
  const cap = Array.from({ length: CAP }, (_, k) => [k, k] as [number, number]);
  return [...cap, ...i.map((v, k) => [v + CAP, j[k] + CAP] as [number, number]), ...cap.toReversed().map(([a, b]) => [n - a, m - b] as [number, number])];
}

/** Two ends that are only on their way to one movement join as they come to lie together and point the same way: forced together before that, they would fray. */
function settle(shape: Shape) {
  const how = new Map<Run, number>();
  for (const [key, r] of shape) for (const end of [0, 1] as const) {
    const run = r.runs?.[end];
    const s = run && shape.get(run.into);
    if (!run || run.how >= 1 || s?.runs?.[run.end]?.into !== key) continue;
    const [i, j] = [end ? r.angle.length - 1 - CAP : CAP, run.end ? s.angle.length - 1 - CAP : CAP];
    const straight = Math.cos(r.angle[i] - s.angle[j]) * (end === run.end ? -1 : 1);
    const gap = Math.hypot(r.c[2 * i] - s.c[2 * j], r.c[2 * i + 1] - s.c[2 * j + 1]);
    how.set(run, run.how * clamp01((straight - 0.7) / 0.28) * clamp01((70 - gap) / 60));
  }
  for (const r of shape.values()) if (r.runs) {
    const kept = r.runs.map((run) => (run && how.has(run) ? (how.get(run)! > 0 ? { ...run, how: how.get(run)! } : undefined) : run));
    r.runs = kept.some(Boolean) ? [kept[0], kept[1]] : undefined;
  }
}

/** Two strokes of one movement end on the same line: each edge comes half-way to the other's, over the last stretch before they meet. */
function meet(shape: Shape) {
  const done = new Set<string>();
  for (const [key, r] of shape) for (const end of [0, 1] as const) {
    const run = r.runs?.[end];
    const s = run && shape.get(run.into);
    if (!s || done.has(`${key}${end}`)) continue;
    const back = run.end;
    if (s.runs?.[back]?.into !== key) continue;
    done.add(`${run.into}${back}`);
    const tip = (x: Ribbon, e: 0 | 1) => (e ? x.angle.length - 1 - CAP : CAP);
    const [i, j] = [tip(r, end), tip(s, back)];
    // Walked the same way, left is left; met head on, the sides change over.
    const same = end !== back;
    const across = (side: 'a' | 'b' | 'c') => (side === 'c' || same ? side : side === 'a' ? 'b' : 'a');
    const moves = (['a', 'b', 'c'] as const).map((side) => [0, 1].map((k) => ((s[across(side)][2 * j + k] - r[side][2 * i + k]) / 2) * Math.min(1, 2 * run.how)));
    // The two sides of a nib's mark meet at its tip: the nearer to it, the more they move as one, or the mark would twist.
    const both = [0, 1].map((k) => (moves[0][k] + moves[1][k]) / 2);
    for (const [m, side] of (['a', 'b', 'c'] as const).entries()) {
      const other = across(side);
      const by = moves[m];
      for (const [e, at, way, sign] of [[r[side], i, end ? -1 : 1, 1], [s[other], j, back ? -1 : 1, -1]] as const) {
        for (let n = -CAP; n < 14; n++) {
          const share = n <= 0 ? 1 : 1 - (n / 14) ** 2 * (3 - (2 * n) / 14);
          const tip = n < 0 && side !== 'c' ? -n / CAP : 0;
          for (const k of [0, 1]) e[2 * (at + n * way) + k] += sign * (by[k] * (1 - tip) + both[k] * tip) * share;
        }
      }
    }
  }
}

/**
 * Prepares a morph between two shapes.
 *
 * The best overall rotation is found first and turned through, so a letter that history tipped
 * over tips over; one that was mirrored is folded over from left to right instead, while it
 * blends into the mirror image of the next. Then each stroke's spine, direction and nib are blended separately, so ink
 * keeps its width as it swings. A stroke found in only one of the shapes stays attached to
 * whatever it touches, and has its ink only in the half of the morph nearest its own shape.
 */
export function morph(from: Shape, to: Shape, early = true): (t: number) => Shape {
  const shared = [...from.keys()].filter((k) => to.has(k));

  // Compare spines at equal shares of their points, to find centres and rotation.
  const probe = 48;
  const spine = (r: Ribbon, i: number) => {
    const at = Math.round((i / (probe - 1)) * (r.angle.length - 1));
    return [r.c[2 * at], r.c[2 * at + 1]];
  };
  const middle = (s: Shape) => {
    let [x, y] = [0, 0];
    for (const k of shared) for (let i = 0; i < probe; i++) {
      const [px, py] = spine(s.get(k)!, i);
      x += px;
      y += py;
    }
    const n = Math.max(1, shared.length * probe);
    return [x / n, y / n] as const;
  };
  const [c0, c1] = [middle(from), middle(to)];
  let [dot, cross, flip] = [0, 0, 0];
  for (const k of shared) for (let i = 0; i < probe; i++) {
    const [px, py] = spine(from.get(k)!, i);
    const [qx, qy] = spine(to.get(k)!, i);
    dot += (px - c0[0]) * (qx - c1[0]) + (py - c0[1]) * (qy - c1[1]);
    cross += (px - c0[0]) * (qy - c1[1]) - (py - c0[1]) * (qx - c1[0]);
    flip += (py - c0[1]) * (qy - c1[1]) - (px - c0[0]) * (qx - c1[0]);
  }
  // When writing changed direction, letters were mirrored: they turn like a page, not like a wheel. That was early: a later letter that looks mirrored only does so by chance.
  const mirrored = early && flip > Math.hypot(dot, cross);
  const turn = mirrored ? 0 : Math.atan2(cross, dot);
  /** How wide the page looks as it turns: 1 face up, 0 on edge, -1 turned over. */
  const spread = (t: number) => Math.cos(Math.PI * t);
  /** From the first shape's orientation to the one at `t`: turned over, or turned round. */
  const lay = (points: Points, t: number, [x, y]: readonly number[] = [0, 0]) =>
    mirrored ? points.map((v, i) => (i % 2 ? v + y : v * spread(t) + x)) : around(points, turn * t, [0, 0], [x, y]);
  const head = (angle: Points, t: number) => {
    if (!mirrored) return angle.map((v) => v + turn * t);
    const out = angle.map((v) => Math.atan2(Math.sin(v), Math.cos(v) * spread(t)));
    for (let i = 1; i < out.length; i++) out[i] += Math.round((out[i - 1] - out[i]) / (2 * Math.PI)) * 2 * Math.PI;
    return out;
  };

  // Everything below happens in the first shape's orientation, about the shared centre.
  const walk = (r: Ribbon, spin: number, centre: readonly [number, number]): Walk => ({
    c: around(r.c, spin, centre),
    angle: r.angle.map((v) => v + spin),
    a: turnEach(less(less(r.a, r.c), r.serif?.a), r.angle, -1),
    b: turnEach(less(less(r.b, r.c), r.serif?.b), r.angle, -1),
    feet: r.serif && { a: turnEach(r.serif.a, r.angle, -1), b: turnEach(r.serif.b, r.angle, -1) },
    soft: r.soft,
    fold: r.fold,
    nib: r.nib,
    written: r.written,
  });
  const starts = new Map([...from].map(([k, r]) => [k, walk(r, 0, c0)]));
  const goals = new Map([...to].map(([k, r]) => {
    const w = walk(r, -turn, c1);
    // The edges stay as the walker sees them: only the way is mirrored.
    return [k, mirrored ? { ...w, c: w.c.map((v, i) => (i % 2 ? v : -v)), angle: w.angle.map((v) => Math.PI - v) } : w];
  }));
  const matches = new Map(shared.map((k) => [k, match(starts.get(k)!, goals.get(k)!)]));

  const along = (w: Walk, at: number[], lap = 0): Walk => ({
    c: pick(w.c, at), a: pick(w.a, at), b: pick(w.b, at), soft: w.soft, fold: w.fold, written: w.written,
    nib: w.nib && { ...w.nib, size: pick(w.nib.size, at, 1) },
    feet: w.feet && { a: pick(w.feet.a, at), b: pick(w.feet.b, at) },
    angle: pick(w.angle, at, 1).map((v) => v + lap),
  });

  /**
   * Where a stroke's spine would lie in the shape that lacks it. One that spans two places keeps its
   * ends on both; one that touches a single place (a ball, a foot) or none is a bud, and `bud` is where it sits.
   */
  const carry = (w: Walk, own: Map<string, Walk>, other: Map<string, Walk>, side: 0 | 1): Walk & { bud?: number[] } => {
    const n = w.angle.length;
    /** The nearest point on a stroke both shapes have, and where that point is in the other shape. */
    const touching = (at: number, reach: number, of: Walk = w) => {
      const [x, y] = [of.c[2 * at], of.c[2 * at + 1]];
      let best: { gap: number; here: number[]; there: number[] } | undefined;
      for (const k of shared) {
        const [c, d] = [own.get(k)!.c, other.get(k)!.c];
        for (const both of matches.get(k)!) {
          const [i, j] = [Math.round(both[side]), Math.round(both[1 - side])];
          const gap = Math.hypot(c[2 * i] - x, c[2 * i + 1] - y);
          if (gap < (best?.gap ?? reach)) best = { gap, here: [c[2 * i], c[2 * i + 1]], there: [d[2 * j], d[2 * j + 1]] };
        }
      }
      return best && { ...best, by: [best.there[0] - x, best.there[1] - y] };
    };
    /** A ball at the tip of an ear hangs on by the ear: it holds where the ear does. */
    const through = (of: Walk) => {
      const size = of.angle.length;
      for (const [k, r] of own) {
        if (r === of || shared.includes(k)) continue;
        const m = r.angle.length - 1;
        for (const [near, far] of [[0, m], [m, 0]]) {
          const reach = [0, size >> 1, size - 1].map((i) => Math.hypot(of.c[2 * i] - r.c[2 * near], of.c[2 * i + 1] - r.c[2 * near + 1]));
          const held = Math.min(...reach) < TOUCH && touching(far, TOUCH, r);
          if (held) return held;
        }
        // The bar of a new t crosses its stem somewhere on the way: it holds where the stem does.
        const crossing = r.c.some((x, i) => i % 2 === 0 && Math.hypot(of.c[2 * (size >> 1)] - x, of.c[2 * (size >> 1) + 1] - r.c[i + 1]) < TOUCH);
        const held = crossing && (touching(0, TOUCH, r) ?? touching(m, TOUCH, r));
        if (held) return held;
      }
      return undefined;
    };
    /** What holds a stroke that does not span two places: the end that is attached, or else its own middle, or what it hangs on by. */
    const hold = (of: Walk) => {
      const last = of.angle.length - 1;
      return touching(0, TOUCH, of) ?? touching(last, TOUCH, of) ?? touching((last + 1) >> 1, 2 * TOUCH, of) ?? through(of);
    };
    /** Strokes held by nothing, but touching each other, come and go as one thing: a second v beside the first. This is their middle. */
    const company = () => {
      const loose = [...own].filter(([k, r]) => !shared.includes(k) && !hold(r)).map(([, r]) => r);
      const near = (p: Walk, q: Walk) => {
        for (let i = 0; i < p.c.length; i += 8) for (let j = 0; j < q.c.length; j += 8) if (Math.hypot(p.c[i] - q.c[j], p.c[i + 1] - q.c[j + 1]) < TOUCH) return true;
        return false;
      };
      const group = [w];
      for (const r of group) group.push(...loose.filter((q) => !group.includes(q) && near(r, q)));
      if (group.length < 2) return undefined;
      return [0, 1].map((k) => {
        const all = group.flatMap((r) => [...r.c].filter((_, i) => i % 2 === k));
        return (Math.min(...all) + Math.max(...all)) / 2;
      });
    };
    const [start, end] = [touching(0, TOUCH), touching(n - 1, TOUCH)];
    if (!start || !end || Math.hypot(start.here[0] - end.here[0], start.here[1] - end.here[1]) < TOUCH) {
      const held = hold(w);
      const middle = (!held && company()) || [w.c[2 * (n >> 1)], w.c[2 * (n >> 1) + 1]];
      const there = held?.there ?? middle;
      return { ...w, c: w.c.map((_, i) => there[i % 2]), bud: held?.here ?? middle };
    }
    const [first, last] = [start.by, end.by];
    const share = Float64Array.from(w.angle, (_, i) => i / (n - 1));
    const c = w.c.map((v, i) => v + first[i % 2] * (1 - share[i >> 1]) + last[i % 2] * share[i >> 1]);
    return { ...w, c };
  };

  /** What a printed stroke has that a pen could not give it, such as a cut end: its edges, less those the same nib would write. */
  const print = (w: Walk) => {
    if (!w.nib) return undefined;
    const pen = write(lay(w.c, 1).slice(2 * CAP, -2 * CAP), w.nib, w.nib.size.slice(CAP, -CAP), w.soft, head(w.angle, 1).slice(CAP, -CAP), ROUND);
    const across = (side: 'a' | 'b') => less(w[side], turnEach(less(pen[side], pen.c), pen.angle, -1));
    return { a: across('a'), b: across('b') };
  };

  const leaving = (t: number) => Math.max(0, 1 - 2 * t);
  const arriving = (t: number) => Math.max(0, 2 * t - 1);
  const blends: { key: string; p: Walk & { bud?: number[] }; q: Walk & { bud?: number[] }; ink: (t: number) => number; print?: { a: Points; b: Points } }[] = [...new Set([...from.keys(), ...to.keys()])].map((key) => {
    const [p, q] = [starts.get(key), goals.get(key)];
    if (p && q) {
      const pairs = matches.get(key)!;
      const lap = Math.round((p.angle[p.angle.length >> 1] - q.angle[q.angle.length >> 1]) / (2 * Math.PI)) * 2 * Math.PI;
      const [here, there] = [along(p, pairs.map((m) => m[0])), along(q, pairs.map((m) => m[1]), lap)];
      return { key, p: here, q: there, ink: () => 1, print: here.written && !there.written ? print(there) : undefined };
    }
    return p
      ? { key, p, q: carry(p, starts, goals, 0), ink: leaving }
      : { key, p: carry(q!, goals, starts, 1), q: q!, ink: arriving };
  });

  /** Where the pen ran on in only one of the shapes, the two strokes come together, or part, on the way. */
  const runs = (key: string, t: number): Ribbon['runs'] => {
    const both = [0, 1].map((end): Run | undefined => {
      const [p, q] = [from.get(key)?.runs?.[end], to.get(key)?.runs?.[end]];
      if (p && q && p.into === q.into && p.end === q.end) return { ...p, how: p.how + (q.how - p.how) * t };
      const [here, there] = [(p?.how ?? 0) * leaving(t), (q?.how ?? 0) * arriving(t)];
      return here ? { ...p!, how: here } : there ? { ...q!, how: there } : undefined;
    });
    return both.some(Boolean) ? [both[0], both[1]] : undefined;
  };

  const shape = (t: number): Shape => {
    const centre = [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t];
    return new Map(
      blends.flatMap(({ key, p, q, ink, print }) => {
        const wet = ink(t);
        if (!wet) return [];
        // A bud stays on its spot and shrinks into it, spine and all.
        const budding = (bud: number[], whole: Points, spot: Points, gone: number) =>
          whole.map((v, i) => bud[i % 2] + (spot[i] - bud[i % 2]) * gone + (v - bud[i % 2]) * wet);
        const place = p.bud ? budding(p.bud, q.c, p.c, 1 - t) : q.bud ? budding(q.bud, p.c, q.c, t) : mix(p.c, q.c, t);
        const c = lay(place, t, centre);
        const soft = (p.soft + (q.soft - p.soft) * t) * wet;
        const [m, n] = [p.nib, q.nib];
        const at = (x: number, y: number) => x + (y - x) * t;
        const nib = m && n && { width: at(m.width, n.width), thin: at(m.thin, n.thin), angle: at(m.angle, n.angle) };
        const size = m && n && mix(m.size, n.size, t).map((v) => v * wet);
        if (nib && size && q.written) {
          // On the way to a written form, the pen writes: it keeps its own angle whichever way the stroke turns.
          return [[key, write(c.slice(2 * CAP, -2 * CAP), nib, size.slice(CAP, -CAP), soft)] as const];
        }
        const angle = head(mix(p.angle, q.angle, t), t);
        const feet = (side: 'a' | 'b') =>
          p.feet && q.feet ? mix(p.feet[side], q.feet[side], t)
          : p.feet ? p.feet[side].map((v) => v * leaving(1.6 * t))
          : q.feet?.[side].map((v) => v * leaving(1.6 * (1 - t)));
        const out = (local?: Points) => local && turnEach(local, angle, 1).map((v) => v * wet);
        const edge = (side: 'a' | 'b', serif?: Points) => out(mix(p[side], q[side], t))!.map((v, i) => c[i] + v + (serif?.[i] ?? 0));
        const [fa, fb] = [out(feet('a')), out(feet('b'))];
        if (nib && size && print) {
          // From a written form to a printed one the pen goes on writing, and what only print has grows in: blending the
          // edges would leave the loops of a sharp corner hanging open. At its ends, the nib's mark does turn into the cut.
          // Its nib rounds off as it goes.
          const pen = write(c.slice(2 * CAP, -2 * CAP), nib, size.slice(CAP, -CAP), soft, undefined, at(bluntness(m.thin), ROUND));
          const both = (side: 'a' | 'b', serif?: Points) => {
            const [own, blend] = [turnEach(print[side], pen.angle, 1), edge(side, serif)];
            const last = blend.length / 2 - 1;
            return pinch(blend.map((v, i) => {
              const body = clamp01((Math.min(i >> 1, last - (i >> 1)) - CAP) / 12);
              return v + (pen[side][i] + own[i] * t * t + (serif?.[i] ?? 0) - v) * body;
            }));
          };
          return [[key, { ...pen, written: false, a: both('a', fa), b: both('b', fb), serif: fa && fb && { a: fa, b: fb } }] as const];
        }
        return [[key, { c, angle, a: edge('a', fa), b: edge('b', fb), serif: fa && fb && { a: fa, b: fb }, soft, fold: Math.max(p.fold, q.fold), nib: nib && size && { ...nib, size } }] as const];
      }),
    );
  };
  return (t) => {
    if (t <= 0) return from;
    if (t >= 1) return to;
    const now = shape(t);
    for (const [key, ribbon] of now) ribbon.runs = runs(key, t);
    settle(now);
    meet(now);
    return now;
  };
}
