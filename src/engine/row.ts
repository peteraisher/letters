import type { Figure } from './history';

/** Room a full-size letter claims, in letter units. */
export const WIDE = 830;
/** The least white between the ink of two neighbours. */
const GAP = 60;

/** How far the ink of a form reaches to the left, to the right and up, in stage units. */
export const reach = ({ shape, size }: Figure) => {
  const far = { left: 0, right: 0, up: 0 };
  for (const { a, b } of shape.values()) for (const e of [a, b]) for (let i = 1; i < e.length; i += 2) {
    far.left = Math.max(far.left, -e[i - 1] * size);
    far.right = Math.max(far.right, e[i - 1] * size);
    far.up = Math.max(far.up, -e[i] * size);
  }
  return far;
};

/** The room a form takes in the row, left and right of its middle, in stage units: a full slot, or more if its ink is wide. It opens as the form leaves its parent. */
export const slot = (f: Figure) => {
  const far = reach(f);
  const [open, least] = [f.weight / f.size, (f.size * WIDE) / 2];
  return { left: open * Math.max(least, far.left + GAP / 2), right: open * Math.max(least, far.right + GAP / 2) };
};
