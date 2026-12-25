import { inks } from '../data';
import { ribbonPath, strandOf, type Shape } from '../engine/ribbon';
import type { LetterFile } from '../engine/types';
import { svg } from './dom';

/** Ink spreads by a fraction of a screen pixel, or the ground would glint through where two flat ends meet. In units. */
const SPREAD = 0.6;

/** A set of inked strokes that can be redrawn as the shape changes. */
export class Glyph {
  readonly el = svg('g', { class: 'glyph' });
  private paths = new Map<string, SVGPathElement>();
  /** One layer of ink per strand, so that a stroke never darkens itself. */
  private strands = new Map<string, SVGGElement>();

  constructor(private file: LetterFile, parent: Element) {
    parent.append(this.el);
  }

  draw(shape: Shape, inked?: Map<string, [number, number]>) {
    for (const [key, path] of this.paths) {
      if (!shape.has(key)) {
        path.remove();
        this.paths.delete(key);
      }
    }
    for (const [key, ribbon] of shape) {
      let path = this.paths.get(key);
      if (!path) {
        const strand = strandOf(key);
        let layer = this.strands.get(strand);
        if (!layer) this.strands.set(strand, (layer = svg('g', { class: 'strand' }, this.el)));
        path = svg('path', { class: 'ink', 'data-strand': strand }, layer);
        path.style.setProperty('--ink', inks[this.file.strands[strand].ink]);
        this.paths.set(key, path);
      }
      const span = inked ? (inked.get(key) ?? [0, 0]) : undefined;
      path.setAttribute('d', ribbonPath(ribbon, ...(span ?? [])));
      path.setAttribute('stroke-width', Math.max(ribbon.soft, SPREAD).toFixed(1));
    }
  }
}
