// Draws every form over the photograph it is matched to: proofs/seen.png
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { inks, letters, photos } from '../src/data';
import { inkStage, ribbonPath, shown, strandOf } from '../src/engine/ribbon';

const cells = [...letters.values()].flatMap((file) => file.lines.flatMap((line) => line.stages.filter((s) => s.seen).map((stage) => ({ file, line, stage }))));
const draw = cells.map(({ file, line, stage }, i) => {
  const { photo: name, at: [x, y], scale } = stage.seen!;
  const photo = photos[name];
  const data = readFileSync(`letters/photos/${photo.file}`).toString('base64');
  const image = `<image transform="scale(${scale}) translate(${-x} ${-y})" width="${photo.size[0]}" height="${photo.size[1]}" href="data:image/jpeg;base64,${data}"/>`;
  const ink = [...inkStage(stage)].map(([key, r]) => `<path d="${ribbonPath(r, ...shown(r))}" fill="${inks[file.strands[strandOf(key)].ink]}" fill-opacity=".35" stroke="${inks[file.strands[strandOf(key)].ink]}" stroke-width="8"/>`).join('');
  return [image, image + ink].map((body, j) => `<svg x="${j * 1000}" y="${i * 1100}" width="990" height="1090" viewBox="-500 -760 990 1090">${body}<text x="-480" y="-715" font-size="34">${file.letter} ${line.id} ${stage.year}</text></svg>`).join('');
}).join('');
mkdirSync('proofs', { recursive: true });
writeFileSync('proofs/seen.png', new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="${cells.length * 1100}">${draw}</svg>`, { fitTo: { mode: 'width', value: 1400 }, font: { loadSystemFonts: false, fontFiles: ['/System/Library/Fonts/Supplemental/Arial.ttf'], defaultFontFamily: 'Arial' } }).render().asPng());
