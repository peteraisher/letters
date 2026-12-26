import palette from '../letters/palette.yaml';
import { family } from './engine/family';
import book from '../letters/photos/photos.yaml';
import { nightGround } from './engine/night';
import type { LetterFile, Palette, Photo } from './engine/types';

const files = import.meta.glob<LetterFile>(['../letters/*.yaml', '!../letters/palette.yaml', '!../letters/seen.yaml'], { eager: true, import: 'default' });

/** Every letter with a file in letters/, keyed by its capital. */
export const letters = family(new Map(Object.values(files).map((f) => [f.letter, f])));
export const photos = book as Record<string, Photo>;
const pictures = import.meta.glob<string>('../letters/photos/*.{png,jpg}', { eager: true, query: '?url', import: 'default' });
/** Where the browser finds a photograph. */
export const picture = (photo: Photo) => pictures[`../letters/photos/${photo.file}`];
const colours = palette as Palette;
/** Whether the reader's screen is dark. Settled once: when it changes, the page starts afresh (ui/dom.ts). */
export const night = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
export const grounds = night ? Object.fromEntries(Object.entries(colours.grounds).map(([k, v]) => [k, nightGround(v)])) : colours.grounds;
export const inks = night ? colours.lights : colours.inks;
/** For a photograph, which is as pale by night as by day. */
export const dayInks = colours.inks;

export const alphabet = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
/** The letters English lost. */
export const lost = [...letters.keys()].filter((l) => !alphabet.includes(l)).sort();
