import { interpolateRgb } from 'd3-interpolate';
import { inks } from '../data';
import { brink, ribbonPath, strandOf, type Shape } from '../engine/ribbon';
import type { LetterFile } from '../engine/types';
import { svg } from './dom';

/** Ink spreads by a fraction of a screen pixel, or the ground would glint through where two flat ends meet. In units. */
const SPREAD = 0.6;
/** How far one ink flows into another where the pen ran on. */
const FLOW = 150;

interface Inked {
  path: SVGPathElement;
  /** For either end: the next stroke's ink, flowing in. */
  flows: [SVGPathElement?, SVGPathElement?];
  /** Cuts the nib's mark off an end that is no end. */
  clip?: SVGPathElement;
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
    const path = svg('path', { class: 'ink', 'data-strand': strand }, svg('g', {}, layer));
    path.style.setProperty('--ink', this.ink(key));
    const stroke: Inked = { path, flows: [] };
    this.strokes.set(key, stroke);
    return stroke;
  }

  /** A stroke that ran on into another has no nib's mark there: it stops at the line where they meet, and the inks mingle. */
  private join(key: string, stroke: Inked, ribbon: Parameters<typeof brink>[0]) {
    const name = `${this.id}-${key.replace('.', '-')}`;
    const cuts: string[] = [];
    for (const end of [0, 1] as const) {
      const run = ribbon.runs?.[end];
      let flow = stroke.flows[end];
      if (!run) {
        flow?.remove();
        this.defs.querySelector(`#${name}-${end}`)?.remove();
        stroke.flows[end] = undefined;
        continue;
      }
      if (!flow) {
        const blend = svg('radialGradient', { id: `${name}-${end}`, gradientUnits: 'userSpaceOnUse', r: FLOW }, this.defs);
        for (const offset of [0, 1]) svg('stop', { offset }, blend);
        flow = svg('path', { class: 'ink flow', 'data-strand': strandOf(key) }, stroke.path.parentElement!);
        flow.style.setProperty('--ink', `url(#${name}-${end})`);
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
      // A box just past the line, a little wider than the stroke and as deep as any mark of the nib.
      const [reach, deep] = [0.65 * width + ribbon.soft, width + ribbon.soft + 60];
      const far = SPREAD / 2 + (1 - run.how) * deep;
      const at = (u: number, v: number) => `${(x + u * out[0] + v * along[0]).toFixed(2)} ${(y + u * out[1] + v * along[1]).toFixed(2)}`;
      cuts.push(`M${at(far, -reach)}L${at(far, reach)}L${at(far + deep, reach)}L${at(far + deep, -reach)}Z`);
    }
    if (cuts.length) {
      if (!stroke.clip) {
        stroke.clip = svg('path', { 'clip-rule': 'evenodd' }, svg('clipPath', { id: name }, this.defs));
        stroke.path.parentElement!.setAttribute('clip-path', `url(#${name})`);
      }
      stroke.clip.setAttribute('d', `M-3000 -3000H3000V3000H-3000Z${cuts.join('')}`);
    } else if (stroke.clip) {
      stroke.clip.parentElement!.remove();
      stroke.clip = undefined;
      stroke.path.parentElement!.removeAttribute('clip-path');
    }
  }

  draw(shape: Shape, inked?: Map<string, [number, number]>) {
    for (const [key, stroke] of this.strokes) {
      if (shape.has(key)) continue;
      this.join(key, stroke, { ...EMPTY });
      stroke.path.parentElement!.remove();
      this.strokes.delete(key);
    }
    for (const [key, ribbon] of shape) {
      const stroke = this.strokes.get(key) ?? this.add(key);
      this.join(key, stroke, ribbon);
      const span = inked ? (inked.get(key) ?? [0, 0]) : [];
      const d = ribbonPath(ribbon, ...span);
      for (const path of [stroke.path, ...stroke.flows]) {
        path?.setAttribute('d', d);
        path?.setAttribute('stroke-width', Math.max(ribbon.soft, SPREAD).toFixed(1));
      }
    }
  }
}

const EMPTY = { a: new Float64Array(), b: new Float64Array(), c: new Float64Array(), angle: new Float64Array(), fold: 0, soft: 0 };
