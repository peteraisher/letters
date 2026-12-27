/** Contact sheets for drawing: `npm run proof -- a` → proofs/a.png, every form plus the morphs between them. */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { parse } from 'yaml';
import { family } from '../src/engine/family';
import { formatYear, History } from '../src/engine/history';
import { ribbonPath, shown, strandOf, type Shape } from '../src/engine/ribbon';
import type { LetterFile, Palette } from '../src/engine/types';

const name = (process.argv.slice(2).find((a) => /^[a-z]+$/i.test(a)) ?? 'a').toLowerCase();
const read = (f: string) => parse(readFileSync(`letters/${f}.yaml`, 'utf8'));
const files = readdirSync('letters').filter((f) => /^(?!palette|seen)[a-z]+\.yaml$/.test(f)).map((f): LetterFile => read(f.slice(0, -5)));
const file = family(new Map(files.map((f) => [f.letter, f]))).get(read(name).letter)!;
const { inks }: Palette = read('palette');
const history = new History(file);

const draw = (shape: Shape, x: number, y: number, k: number, label: string) =>
  `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-400 0H400M-400 -700H400M-400 -470H400" stroke="#0002" stroke-width="3"/>` +
  [...Map.groupBy(shape, ([key]) => strandOf(key))].map(([strand, strokes]) => {
    const ink = inks[file.strands[strand].ink];
    const paths = strokes.map(([, r]) => `<path d="${ribbonPath(r, ...shown(r))}" stroke-width="${r.soft}"/>`).join('');
    return `<g opacity=".8" fill="${ink}" stroke="${ink}" stroke-linejoin="round">${paths}</g>`;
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
// The in-betweens, a quarter, half and three quarters of the way, wrapped into a grid.
const COLUMNS = only ? 4 : 9;
// Asked for by year, so that they are what the page shows: a new branch leaves its parent while that is on the move too.
const tweens = tracks.flatMap((t) => t.steps.slice(1).flatMap(({ year }) => {
  const [a, b] = [history.stops.findLast((y) => y < year)!, year].map((y) => history.axis(y));
  return [0.35, 0.5, 0.65].map((v) => {
    const when = history.axis.invert(a + (b - a) * v);
    return { shape: history.figures(when).find((f) => f.line === t.line)!.shape, label: `${t.line.id} ${Math.round(when)}` };
  });
}));
const between = Array.from({ length: Math.ceil(tweens.length / COLUMNS) }, (_, row) =>
  tweens.slice(row * COLUMNS, (row + 1) * COLUMNS).map(({ shape, label }, i) => draw(shape, S * (i + 0.5), S * (row + 0.85), S / 960, label)));

// Every form large enough to see its joints. Look at these, not only at the small ones.
const LARGE = 4;
const stages = tracks.flatMap((t) => t.steps.filter((s) => s.stage).map((s) => ({ shape: s.shape, label: `${t.line.id} ${s.year}` })));
const large = Array.from({ length: Math.ceil(stages.length / LARGE) }, (_, row) =>
  stages.slice(row * LARGE, (row + 1) * LARGE).map(({ shape, label }, i) => draw(shape, S * (i + 0.5), S * (row + 0.74), S / 1010, label)));

mkdirSync('proofs', { recursive: true });
for (const [suffix, sheet] of [['', cells(forms, S)], ['-morphs', cells(between, S)], ['-large', cells(large, S)]] as const) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sheet.w} ${sheet.h}"><rect width="100%" height="100%" fill="#fff"/>${sheet.svg}</svg>`;
  writeFileSync(`proofs/${name}${suffix}.png`, new Resvg(svg, { fitTo: { mode: 'width', value: 2000 }, font: { loadSystemFonts: false, fontFiles: ['/System/Library/Fonts/Supplemental/Arial.ttf'], defaultFontFamily: 'Arial' } }).render().asPng());
  console.log(`proofs/${name}${suffix}.png`);
}
