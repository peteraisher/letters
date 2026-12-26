/**
 * A page for every letter, and for every documented year of it, each with its own title and picture: whoever gets a link sees what it leads to.
 * They are all the same page; the script reads the address. A plugin for Vite, at work only in the build.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import type { Plugin } from 'vite';
import { parse } from 'yaml';
import { family } from '../src/engine/family';
import { History } from '../src/engine/history';
import { Lineage } from '../src/engine/lineage';
import { inkStage, ribbonPath, shown, strandOf, type Shape } from '../src/engine/ribbon';
import { inkBox } from '../src/engine/window';
import { stopsOf, tell } from '../src/engine/words';
import type { LetterFile, Palette } from '../src/engine/types';

const [W, H] = [1200, 630];
/** Kept clear round the letters. */
const EDGE = 95;
/** Between two letters, in their own units; and how large a letter gets at most. */
const [GAP, LARGE] = [170, 0.6];
/** How many forms tell the story of a letter. */
const STEPS = 5;

const read = <T>(name: string): T => parse(readFileSync(`letters/${name}.yaml`, 'utf8'));
const { grounds, inks } = read<Palette>('palette');

/** Letters in a row on one line, as large as fits. */
function card(file: LetterFile, forms: { shape: Shape; size: number }[], ground: string): Promise<Buffer> {
  const boxes = forms.map(({ shape, size }) => {
    const { left, right, top, bottom } = inkBox(shape);
    return { left: left * size, right: right * size, top: top * size, bottom: bottom * size };
  });
  const wide = boxes.reduce((sum, b) => sum + b.right - b.left, GAP * (boxes.length - 1));
  const [top, bottom] = [Math.min(...boxes.map((b) => b.top)), Math.max(...boxes.map((b) => b.bottom))];
  const k = Math.min(LARGE, (W - 2 * EDGE) / wide, (H - 2 * EDGE) / (bottom - top));
  const y = H / 2 - ((top + bottom) / 2) * k;
  let x = W / 2 - (wide * k) / 2;
  const row = forms.map(({ shape, size }, i) => {
    const at = x - boxes[i].left * k;
    x += (boxes[i].right - boxes[i].left + GAP) * k;
    const strokes = [...shape].map(([key, ribbon]) => `<path d="${ribbonPath(ribbon, ...shown(ribbon))}" fill="${inks[file.strands[strandOf(key)].ink]}" style="mix-blend-mode:multiply"/>`);
    return `<g transform="translate(${at} ${y}) scale(${k * size})">${strokes.join('')}</g>`;
  });
  const picture = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${ground}"/>${row.join('')}</svg>`, { font: { loadSystemFonts: false } }).render().asPng(); // looking for fonts takes longer than all the rest
  return sharp(picture).png({ palette: true, colours: 64 }).toBuffer();
}

/** From what the letter was to what it is. */
function journey(file: LetterFile) {
  const { stages } = new Lineage(file);
  const steps = Math.min(STEPS, stages.length);
  const picks = [...new Set(Array.from({ length: steps }, (_, i) => Math.round((i / Math.max(1, steps - 1)) * (stages.length - 1))))];
  return card(file, picks.map((i) => ({ shape: inkStage(stages[i]), size: 1 })).reverse(), grounds.modern);
}

/** Every form there is in a year. */
function moment(file: LetterFile, history: History, year: number) {
  const figures = history.figures(year).filter((f) => f.opacity > 0.5);
  return card(file, figures, grounds[history.grounds().findLast((g) => g.year <= year)!.ground]);
}

export function pagesPlugin(): Plugin {
  return {
    name: 'pages',
    apply: 'build',
    async writeBundle({ dir }) {
      const front = readFileSync(`${dir}/index.html`, 'utf8');
      const site = /property="og:url" content="([^"]+)"/.exec(front)![1];
      const files = readdirSync('letters').filter((f) => /^[^.]+\.yaml$/.test(f) && f !== 'palette.yaml' && f !== 'seen.yaml');
      const letters = family(new Map(files.map((f) => read<LetterFile>(f.replace('.yaml', ''))).map((f) => [f.letter, f])));

      const put = async (path: string, up: string, file: LetterFile | undefined, year: number | undefined, picture: Promise<Buffer>) => {
        const { title, description } = tell(file, year);
        const meta = (name: string, value: string) => (html: string) => {
          const tag = new RegExp(`(<meta (?:property|name)="${name}" content=")[^"]*`);
          if (!tag.test(html)) throw new Error(`index.html has no ${name}`);
          return html.replace(tag, (_, start: string) => start + value.replaceAll('&', '&amp;').replaceAll('"', '&quot;'));
        };
        const page = [
          (html: string) => html.replace(/<title>[^<]*/, `<title>${title}`),
          meta('description', description), meta('og:title', title), meta('og:description', description),
          meta('og:url', `${site}${encodeURI(path)}`), meta('og:image', `${site}${encodeURI(path)}card.png`), meta('og:image:alt', title),
          // The same files, seen from further down; and only the front page is a front page.
          (html: string) => html.replaceAll(/(href|src)="\.\//g, `$1="${up}`).replace(/^.*classList\.add\('door'\).*$/m, ''),
        ].reduce((html, change) => change(html), front);
        mkdirSync(`${dir}/${path}`, { recursive: true });
        if (path) writeFileSync(`${dir}/${path}index.html`, page);
        writeFileSync(`${dir}/${path}card.png`, await picture);
      };

      await put('', './', undefined, undefined, journey(letters.get('A')!));
      for (const [letter, file] of letters) {
        const history = new History(file);
        await Promise.all([
          put(`${letter}/`, '../', file, undefined, journey(file)),
          ...stopsOf(file).map((year) => put(`${letter}/${year}/`, '../../', file, year, moment(file, history, year))),
        ]);
      }
    },
  };
}
