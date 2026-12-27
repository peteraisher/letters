import { rgb } from 'd3-color';
import { interpolateRgb } from 'd3-interpolate';
import { dayInks, inks, night } from '../data';
import { share as shareOf } from '../engine/night';
import { brink, CAP, ribbonPath, strandOf, type Ribbon, type Shape } from '../engine/ribbon';
import type { LetterFile } from '../engine/types';
import { svg } from './dom';

/** Ink spreads by a fraction of a screen pixel, or the ground would glint through where two flat ends meet. In units. */
const SPREAD = 0.6;
/** How far one ink flows into another where the pen ran on. */
const FLOW = 150;
/** Half the strip in which one stroke fades out while the next fades in. Butted up, they would leave a hairline, dark in one browser and pale in another. */
const SEAM = 10;
const STEPS = 8;
const share = (ink: string, t: number) => {
  const { r, g, b } = rgb(ink);
  return `rgb(${shareOf([r, g, b], t, night).map((v) => v.toFixed(1)).join(' ')})`;
};

interface Inked {
  path: SVGPathElement;
  /** For either end: the next stroke's ink, flowing in, and the seam. */
  flows: [SVGPathElement[]?, SVGPathElement[]?];
  /** Cut the nib's mark off an end that is no end: from the ink, and further out from the seam, which hides the first cut. */
  clips?: [SVGPathElement, SVGPathElement];
  /** The ink's group, inside the one that holds the seams too. */
  body: SVGGElement;
}

let made = 0;

/** A set of inked strokes that can be redrawn as the shape changes. */
export class Glyph {
  readonly el = svg('g', { class: 'glyph' });
  private strokes = new Map<string, Inked>();
  /** One layer of ink per strand, so that a stroke never darkens itself. */
  private strands = new Map<string, SVGGElement>();
  private readonly id = `g${made++}`;
  private readonly defs = svg('defs', {}, this.el);

  constructor(private file: LetterFile, parent: Element) {
    parent.append(this.el);
  }

  private ink = (key: string) => inks[this.file.strands[strandOf(key)].ink];

  private add(key: string): Inked {
    const strand = strandOf(key);
    let layer = this.strands.get(strand);
    if (!layer) this.strands.set(strand, (layer = svg('g', { class: 'strand' }, this.el)));
    const body = svg('g', {}, svg('g', {}, layer));
    const path = svg('path', { class: 'ink', 'data-strand': strand }, body);
    path.style.setProperty('--ink', this.ink(key));
    path.style.setProperty('--day', dayInks[this.file.strands[strand].ink]);
    const stroke: Inked = { path, body, flows: [] };
    this.strokes.set(key, stroke);
    return stroke;
  }

  /** A stroke that ran on into another has no nib's mark there: it stops at the line where they meet, and the inks mingle. */
  private join(key: string, stroke: Inked, ribbon: Parameters<typeof brink>[0]) {
    const name = `${this.id}-${key.replace('.', '-')}`;
    const cuts: [string[], string[]] = [[], []];
    const whole = stroke.body.parentElement!;
    for (const end of [0, 1] as const) {
      const run = ribbon.runs?.[end];
      let flow = stroke.flows[end];
      if (!run) {
        flow?.forEach((path) => path.remove());
        for (const id of [`${name}-${end}`, `${name}-${end}-seam`]) this.defs.querySelector(`#${id}`)?.remove();
        stroke.flows[end] = undefined;
        continue;
      }
      if (!flow) {
        const blend = svg('radialGradient', { id: `${name}-${end}`, gradientUnits: 'userSpaceOnUse', r: FLOW }, this.defs);
        for (const offset of [SEAM / FLOW, 1]) svg('stop', { offset }, blend);
        const seam = svg('linearGradient', { id: `${name}-${end}-seam`, gradientUnits: 'userSpaceOnUse' }, this.defs);
        // Clear up to the strip, which is the second half.
        for (const offset of [0, 0.499]) svg('stop', { offset, 'stop-opacity': 0 }, seam);
        for (let i = 0; i <= STEPS; i++) svg('stop', { offset: (1 + i / STEPS) / 2 }, seam);
        flow = [blend, seam].map(({ id }, i) => {
          const path = svg('path', { class: 'ink flow', 'data-strand': strandOf(key) }, i ? whole : stroke.body);
          path.style.setProperty('--ink', `url(#${id})`);
          return path;
        });
        stroke.flows[end] = flow;
      }
      const { x, y, width, along, out } = brink(ribbon, end);
      const blend = this.defs.querySelector(`#${name}-${end}`)!;
      blend.setAttribute('cx', x.toFixed(1));
      blend.setAttribute('cy', y.toFixed(1));
      const mixed = interpolateRgb(this.ink(key), this.ink(run.into))(0.5);
      [...blend.children].forEach((stop, i) => {
        stop.setAttribute('stop-color', mixed);
        stop.setAttribute('stop-opacity', i ? '0' : run.how.toFixed(3));
      });
      const seam = this.defs.querySelector(`#${name}-${end}-seam`)!;
      [x - 3 * SEAM * out[0], y - 3 * SEAM * out[1], x + SEAM * out[0], y + SEAM * out[1]].forEach((v, i) => seam.setAttribute(['x1', 'y1', 'x2', 'y2'][i], v.toFixed(2)));
      // Within one strand nothing darkens: there is nothing to fade, and the two may overlap.
      const fades = strandOf(key) !== strandOf(run.into);
      [...seam.children].forEach((stop, i) => {
        stop.setAttribute('stop-color', share(mixed, Math.min(1, 1 - (i - 2) / STEPS)));
        if (i > 1) stop.setAttribute('stop-opacity', fades ? run.how.toFixed(3) : '0');
      });
      // A box past the seam, a little wider than the stroke and as deep as any mark of the nib.
      const [reach, deep] = [0.65 * width + ribbon.soft, width + ribbon.soft + 60];
      const at = (u: number, v: number) => `${(x + u * out[0] + v * along[0]).toFixed(2)} ${(y + u * out[1] + v * along[1]).toFixed(2)}`;
      [fades ? SPREAD / 2 : SEAM, SEAM].forEach((past, i) => {
        const far = past + (1 - run.how) * deep;
        cuts[i].push(`M${at(far, -reach)}L${at(far, reach)}L${at(far + deep, reach)}L${at(far + deep, -reach)}Z`);
      });
    }
    const groups = [stroke.body, whole];
    if (cuts[0].length) {
      stroke.clips ??= groups.map((group, i) => {
        group.setAttribute('clip-path', `url(#${name}-${'ab'[i]})`);
        return svg('path', { 'clip-rule': 'evenodd' }, svg('clipPath', { id: `${name}-${'ab'[i]}` }, this.defs));
      }) as [SVGPathElement, SVGPathElement];
      stroke.clips.forEach((clip, i) => clip.setAttribute('d', `M-3000 -3000H3000V3000H-3000Z${cuts[i].join('')}`));
    } else if (stroke.clips) {
      stroke.clips.forEach((clip) => clip.parentElement!.remove());
      stroke.clips = undefined;
      groups.forEach((group) => group.removeAttribute('clip-path'));
    }
  }

  draw(shape: Shape, inked?: Map<string, [number, number][]>) {
    for (const [key, stroke] of this.strokes) {
      if (shape.has(key)) continue;
      this.join(key, stroke, { ...EMPTY });
      stroke.body.parentElement!.remove();
      this.strokes.delete(key);
    }
    for (const [key, ribbon] of shape) {
      const stroke = this.strokes.get(key) ?? this.add(key);
      this.join(key, stroke, ribbon);
      const spans = inked && (inked.get(key) ?? []);
      const d = spans ? spans.map((span) => ribbonPath(ribbon, ...span)).join('') : ribbonPath(ribbon);
      const [flows, seams] = [0, 1].map((n) => stroke.flows.map((f) => f?.[n]));
      seams.forEach((path, end) => path?.setAttribute('d', seamPath(ribbon, end as 0 | 1, spans)));
      for (const path of [stroke.path, ...flows]) path?.setAttribute('d', d);
      for (const path of [stroke.path, ...flows, ...seams]) {
        path?.setAttribute('stroke-width', Math.max(ribbon.soft, SPREAD).toFixed(1));
        path?.style.setProperty('--soft', ribbon.soft.toFixed(1));
      }
    }
  }
}

/** The last stretch of a stroke before it runs on, and a little further, straight ahead: enough to hold the seam. */
function seamPath(ribbon: Ribbon, end: 0 | 1, spans?: [number, number][]): string {
  const { a, b, c } = ribbon;
  const last = c.length / 2 - 1;
  const [tip, step] = end ? [last - CAP, -1] : [CAP, 1];
  if (spans && !spans.some(([from, to]) => tip >= from && tip <= to)) return ''; // not inked so far yet
  const { out } = brink(ribbon, end);
  const back = [tip];
  while (back.at(-1)! + step >= CAP && back.at(-1)! + step <= last - CAP && Math.hypot(c[2 * back.at(-1)!] - c[2 * tip], c[2 * back.at(-1)! + 1] - c[2 * tip + 1]) < 1.5 * SEAM) back.push(back.at(-1)! + step);
  const at = (e: Float64Array, n: number, on = 0) => [0, 1].map((k) => (e[2 * n + k] + on * out[k]).toFixed(2)).join(' ');
  return `M${[...back.toReversed().map((n) => at(a, n)), at(a, tip, SEAM + 2), at(b, tip, SEAM + 2), ...back.map((n) => at(b, n))].join('L')}Z`;
}

const EMPTY = { a: new Float64Array(), b: new Float64Array(), c: new Float64Array(), angle: new Float64Array(), fold: 0, soft: 0 };
