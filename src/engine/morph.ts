import { SAMPLES, strandOf, type Ribbon, type Shape } from './ribbon';

/**
 * Prepares a morph between two shapes. The best overall rotation between them is
 * found first and turned through, so a letter that history tipped over tips over,
 * instead of collapsing through its own middle. The rest is blended point by point.
 */
export function morph(from: Shape, to: Shape): (t: number) => Shape {
  const shared = [...from.keys()].filter((k) => to.has(k));
  const mid = (s: Shape, keys: string[]) => {
    let [x, y] = [0, 0];
    for (const k of keys) {
      const { a, b } = s.get(k)!;
      for (let i = 0; i < SAMPLES; i++) {
        x += a[2 * i] + b[2 * i];
        y += a[2 * i + 1] + b[2 * i + 1];
      }
    }
    const n = Math.max(1, keys.length * SAMPLES * 2);
    return [x / n, y / n] as const;
  };
  const c0 = mid(from, shared);
  const c1 = mid(to, shared);

  let [dot, cross] = [0, 0];
  for (const k of shared) {
    const [p, q] = [from.get(k)!, to.get(k)!];
    for (let i = 0; i < SAMPLES; i++) {
      const px = (p.a[2 * i] + p.b[2 * i]) / 2 - c0[0];
      const py = (p.a[2 * i + 1] + p.b[2 * i + 1]) / 2 - c0[1];
      const qx = (q.a[2 * i] + q.b[2 * i]) / 2 - c1[0];
      const qy = (q.a[2 * i + 1] + q.b[2 * i + 1]) / 2 - c1[1];
      dot += px * qx + py * qy;
      cross += px * qy - py * qx;
    }
  }
  const turn = Math.atan2(cross, dot);

  const move = (e: Float64Array, angle: number, c: readonly [number, number], o: readonly [number, number]) => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const out = new Float64Array(e.length);
    for (let i = 0; i < e.length; i += 2) {
      const [x, y] = [e[i] - c[0], e[i + 1] - c[1]];
      out[i] = x * cos - y * sin + o[0];
      out[i + 1] = x * sin + y * cos + o[1];
    }
    return out;
  };
  const spin = (r: Ribbon, angle: number, c: readonly [number, number], o: readonly [number, number]): Ribbon => ({
    a: move(r.a, angle, c, o),
    b: move(r.b, angle, c, o),
    soft: r.soft,
  });
  /** The stroke's centre line, with no ink on it. */
  const dry = (r: Ribbon): Ribbon => {
    const m = r.a.map((v, i) => (v + r.b[i]) / 2);
    return { a: m, b: m, soft: 0 };
  };

  /**
   * Where a stroke is before it exists. An extra stroke of a strand (a ball, a foot)
   * buds from the point it touches on the strand's main stroke; a main stroke thins to nothing.
   */
  const bud = (key: string, r: Ribbon, own: Shape, other: Shape): Ribbon => {
    const [mine, theirs] = [own.get(strandOf(key)), other.get(strandOf(key))];
    if (!mine || !theirs) return dry(r);
    const [here, main, away] = [dry(r).a, dry(mine).a, dry(theirs).a];
    let [best, near] = [0, Infinity];
    for (let i = 0; i < SAMPLES; i++) {
      for (let j = 0; j < SAMPLES; j += 5) {
        const gap = Math.hypot(main[2 * i] - here[2 * j], main[2 * i + 1] - here[2 * j + 1]);
        if (gap < near) [best, near] = [i, gap];
      }
    }
    const point = here.map((_, i) => away[2 * best + (i % 2)]);
    return { a: point, b: point, soft: 0 };
  };

  const origin = [0, 0] as const;
  // Both ends expressed in the first shape's orientation, about its centre.
  const pairs = [...new Set([...from.keys(), ...to.keys()])].map((key) => {
    const [p, q] = [from.get(key), to.get(key)];
    const extra = key !== strandOf(key) && from.has(strandOf(key)) && to.has(strandOf(key));
    const p0 = p ? spin(p, 0, c0, origin) : extra ? spin(bud(key, q!, to, from), 0, c0, origin) : dry(spin(q!, -turn, c1, origin));
    const q0 = q ? spin(q, -turn, c1, origin) : extra ? spin(bud(key, p!, from, to), -turn, c1, origin) : dry(spin(p!, 0, c0, origin));
    return [key, p0, q0] as const;
  });

  return (t) => {
    if (t <= 0) return from;
    if (t >= 1) return to;
    const c = [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t] as const;
    const mix = (x: Float64Array, y: Float64Array) => move(x.map((v, i) => v + (y[i] - v) * t), turn * t, origin, c);
    return new Map(
      pairs.map(([key, p, q]) => [
        key,
        { a: mix(p.a, q.a), b: mix(p.b, q.b), soft: p.soft + (q.soft - p.soft) * t },
      ]),
    );
  };
}
