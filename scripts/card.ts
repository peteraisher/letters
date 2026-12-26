/** Draws the picture that goes with a link to the site, and the icon in the tab, from letters/a.yaml. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { parse } from 'yaml';
import { Lineage } from '../src/engine/lineage';
import { inkStage, ribbonPath, shown, strandOf } from '../src/engine/ribbon';
import type { LetterFile, Palette } from '../src/engine/types';

const read = <T>(name: string): T => parse(readFileSync(`letters/${name}.yaml`, 'utf8'));
const { grounds, inks }: Palette = read('palette');
const file: LetterFile = read('a');
const { stages } = new Lineage(file);

const glyph = (year: number) => [...inkStage(stages.find((s) => s.year === year)!)].map(([key, ribbon]) => `<path d="${ribbonPath(ribbon, ...shown(ribbon))}" fill="${inks[file.strands[strandOf(key)].ink]}" style="mix-blend-mode:multiply"/>`).join('');
const own = file.lines.find((l) => l.id === 'capital')!.stages.map((s) => s.year);
// The ox, the sign turned on its side, the first that stands, Rome, today.
const steps = [own[0], own[2], own[4], 113, own.at(-1)!];
const [w, h] = [1200, 630];
const at = (i: number) => `translate(${140 + i * 230} 412) scale(.27)`;
mkdirSync('public', { recursive: true });
writeFileSync('public/card.png', new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${grounds.modern}"/>${steps.map((y, i) => `<g transform="${at(i)}">${glyph(y)}</g>`).join('')}</svg>`).render().asPng());
writeFileSync('public/icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-400 -750 800 800">${glyph(own.at(-1)!)}</svg>`);
