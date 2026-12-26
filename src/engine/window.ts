import type { Photo, Seen } from './types';
import type { Shape } from './ribbon';

/** Room for the window's soft edge. */
export const SOFT = 34;
/** How far the window reaches past the letter at least, so that the soft edge never touches its ink. */
const ROOM = 2 * SOFT + 12;

/** The name of the window round one letter in a photograph. */
export const windowKey = ({ photo, at }: Seen) => `${photo}-${at.map(Math.round).join('-')}`;

export interface Box { left: number; top: number; right: number; bottom: number }

/** The box round a letter's ink. */
export function inkBox(shape: Shape): Box {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const { a, b } of shape.values()) for (const e of [a, b]) for (let i = 0; i < e.length; i += 2) {
    box.left = Math.min(box.left, e[i]);
    box.right = Math.max(box.right, e[i]);
    box.top = Math.min(box.top, e[i + 1]);
    box.bottom = Math.max(box.bottom, e[i + 1]);
  }
  return box;
}

/** What to show of a photograph: the letter with its neighbours, however tall it stands, and never past the photograph's own edge. */
export function windowOn(shape: Shape, { at: [x, y], scale }: Seen, { size: [w, h] }: Photo): Box {
  const ink = inkBox(shape);
  return {
    left: Math.max(Math.min(-520, ink.left - ROOM), -x * scale - SOFT / 2),
    top: Math.max(Math.min(-720, ink.top - ROOM), -y * scale - SOFT / 2),
    right: Math.min(Math.max(520, ink.right + ROOM), (w - x) * scale + SOFT / 2),
    bottom: Math.min(Math.max(100, ink.bottom + ROOM), (h - y) * scale + SOFT / 2),
  };
}
