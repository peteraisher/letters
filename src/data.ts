import palette from '../letters/palette.yaml';
import { family } from './engine/family';
import book from '../letters/photos/photos.yaml';
import means from '../letters/photos/averages.yaml';
import { nightGround } from './engine/night';
import type { Average, LetterFile, Palette, Photo, Seen } from './engine/types';
import { windowKey } from './engine/window';
import windows from 'virtual:windows';

const files = import.meta.glob<LetterFile>(['../letters/*.yaml', '!../letters/palette.yaml', '!../letters/seen.yaml'], { eager: true, import: 'default' });

/** Every letter with a file in letters/, keyed by its capital. */
export const letters = family(new Map(Object.values(files).map((f) => [f.letter, f])));
export const photos = book as Record<string, Photo>;
/** What a photograph shows of a letter: where the browser finds it, and where in the photograph it lies. */
export const view = (seen: Seen) => windows[windowKey(seen)];
/** The letter as many copies of it on the same page have it, if it was printed and there are enough. */
export const average = (seen: Seen) => (means as Record<string, Average>)[windowKey(seen)] as Average | undefined;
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
