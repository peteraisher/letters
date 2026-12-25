import type { LetterFile, Palette } from './engine/types';
import palette from '../letters/palette.yaml';

const files = import.meta.glob<{ default: LetterFile }>('../letters/?.yaml');

/** Every letter with a file in letters/, keyed by its capital. */
export const letters = new Map(
  Object.entries(files).map(([path, load]) => [path.at(-6)!.toUpperCase(), () => load().then((m) => m.default)]),
);
export const { grounds, inks } = palette as Palette;
