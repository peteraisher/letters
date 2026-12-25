import palette from '../letters/palette.yaml';
import { family } from './engine/family';
import type { LetterFile, Palette } from './engine/types';

const files = import.meta.glob<LetterFile>('../letters/?.yaml', { eager: true, import: 'default' });

/** Every letter with a file in letters/, keyed by its capital. */
export const letters = family(new Map(Object.values(files).map((f) => [f.letter, f])));
export const { grounds, inks } = palette as Palette;
