/** Contact sheets for drawing: `npm run proof -- a` → proofs/a.png, every form plus the morphs between them. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { parse } from 'yaml';
import { formatYear, History } from '../src/engine/history';
import { ribbonPath, strandOf, type Shape } from '../src/engine/ribbon';
import type { LetterFile, Palette } from '../src/engine/types';

const name = (process.argv.slice(2).find((a) => /^[a-z]$/i.test(a)) ?? 'a').toLowerCase();
const read = (f: string) => parse(readFileSync(`letters/${f}.yaml`, 'utf8'));
const file: LetterFile = read(name);
const { inks }: Palette = read('palette');
const history = new History(file);

const draw = (shape: Shape, x: number, y: number, k: number, label: string) =>
  `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-400 0H400M-400 -700H400M-400 -470H400" stroke="#0002" stroke-width="3"/>` +
  [...shape].map(([key, r]) => {
    const ink = inks[file.strands[strandOf(key)].ink];
    return `<path d="${ribbonPath(r)}" fill="${ink}" fill-opacity=".8" stroke="${ink}" stroke-width="${r.soft}" stroke-linejoin="round"/>`;
  }).join('') + `<text y="110" font-size="60" text-anchor="middle" font-family="Helvetica">${label}</text></g>`;

const cells = (rows: string[][], size: number) => {
  const w = Math.max(...rows.map((r) => r.length)) * size;
  return { w, h: rows.length * size, svg: rows.flat().join('') };
};
// `npm run proof -- a small` draws one line only, larger.
const only = process.argv.slice(2).find((a) => file.lines.some((l) => l.id === a));
const tracks = history.tracks.filter((t) => !only || t.line.id === only);
const S = 210;
const forms = tracks.map((t, row) =>
  t.steps.filter((s) => s.stage).map((s, i) => draw(s.shape, S * (i + 0.5), S * (row + 0.8), S / 900, `${s.stage!.name} ${formatYear(s.year)}`)));
const between = tracks.map((t, row) =>
  t.blends.flatMap((b, i) => [0.33, 0.66].map((v, j) => draw(b(v), S * 0.5 * (i * 2 + j + 0.5), S * 0.5 * (row + 0.8), S / 1800, ''))));

mkdirSync('proofs', { recursive: true });
for (const [suffix, sheet] of [['', cells(forms, S)], ['-morphs', cells(between, S / 2)]] as const) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sheet.w} ${sheet.h}"><rect width="100%" height="100%" fill="#fff"/>${sheet.svg}</svg>`;
  writeFileSync(`proofs/${name}${suffix}.png`, new Resvg(svg, { fitTo: { mode: 'width', value: 2000 } }).render().asPng());
  console.log(`proofs/${name}${suffix}.png`);
}
