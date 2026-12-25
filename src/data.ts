import palette from '../letters/palette.yaml';
import { family } from './engine/family';
import book from '../letters/photos/photos.yaml';
import type { LetterFile, Palette, Photo } from './engine/types';

const files = import.meta.glob<LetterFile>(['../letters/*.yaml', '!../letters/palette.yaml', '!../letters/seen.yaml'], { eager: true, import: 'default' });

/** Every letter with a file in letters/, keyed by its capital. */
export const letters = family(new Map(Object.values(files).map((f) => [f.letter, f])));
export const photos = book as Record<string, Photo>;
const pictures = import.meta.glob<string>('../letters/photos/*.{png,jpg}', { eager: true, query: '?url', import: 'default' });
/** Where the browser finds a photograph. */
export const picture = (photo: Photo) => pictures[`../letters/photos/${photo.file}`];
export const { grounds, inks } = palette as Palette;

export const alphabet = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
/** The letters English lost. */
export const lost = [...letters.keys()].filter((l) => !alphabet.includes(l)).sort();
