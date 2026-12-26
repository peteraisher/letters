import type { Figure } from './history';

/** Room a full-size letter claims, in letter units. */
export const WIDE = 830;
/** The least white between the ink of two neighbours. */
const GAP = 60;

/** A form that is here, neither leaving its parent nor on its way out: 0 to 1. A ghost stays, pale as it is, and so does its caption. */
export const settled = (f: Figure) => (f.ghost ? 1 : f.opacity) * Math.max(0, f.apart * 8 - 7);

/** The latest form: where there is room for one caption, it is this one's. It stays so while it changes into its next form, though its caption fades. */
export const latest = (figures: Figure[]) => {
  const here = figures.filter((f) => settled(f) > 0.5);
  return (here.length ? here : figures).reduce<Figure | undefined>((a, b) => (a && a.stage.year >= b.stage.year ? a : b), undefined);
};

/** A stroke at least this thick counts in full. */
const HAIR = 12;

/** How far the ink of a form reaches to the left, to the right, up and down, in stage units. A stroke that thins away lets go little by little. */
export const reach = ({ shape, size }: Pick<Figure, 'shape' | 'size'>) => {
  const far = { left: 0, right: 0, up: 0, down: 0 };
  for (const { a, b } of shape.values()) {
    let wide = 0;
    for (let i = 0; i < a.length && wide < HAIR; i += 2) wide = Math.max(wide, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1]));
    const k = size * Math.min(1, wide / HAIR);
    for (const e of [a, b]) for (let i = 1; i < e.length; i += 2) {
      far.left = Math.max(far.left, -e[i - 1] * k);
      far.right = Math.max(far.right, e[i - 1] * k);
      far.up = Math.max(far.up, -e[i] * k);
      far.down = Math.max(far.down, e[i] * k);
    }
  }
  return far;
};

/** The room a form takes in the row, left and right of its middle, in stage units: a full slot, or more if its ink is wide. It opens as the form leaves its parent. */
export const slot = (f: Figure) => {
  const far = reach(f);
  const [open, least] = [f.weight / f.size, (f.size * WIDE) / 2];
  return { left: open * Math.max(least, far.left + GAP / 2), right: open * Math.max(least, far.right + GAP / 2) };
};
