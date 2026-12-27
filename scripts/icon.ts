/**
 * Draws the icon of the page: an A of three strokes of light on a dark tile, so that it reads on a light tab and on a dark one.
 * The colours are those of letters/palette.yaml. Browsers hold on to an icon: give a new one a new name.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { rgb } from 'd3-color';
import { parse } from 'yaml';

const { lights } = parse(readFileSync('letters/palette.yaml', 'utf8'));
const GROUND = '#1e1b14';
// The left leg at its top and its foot, how thick it is, and where the bar lies, on a tile of 64.
const [top, foot, out, thick, bar] = [8, 56, 5, 13, [38, 46.5]] as const;

const left = 32 - thick / 2;
const lean = (left - out) / (foot - top);
/** The outer edge of the left leg, and its inner edge, at a height. */
const outer = (y: number) => left - lean * (y - top);
const inner = (y: number) => outer(y) + thick;
const shape = (colour: string, ...points: [number, number][]) => `<path fill="${colour}" d="M${points.map((p) => p.map((v) => +v.toFixed(2)).join(' ')).join('L')}Z"/>`;
const leg: [number, number][] = [[outer(foot), foot], [inner(foot), foot], [inner(top), top], [outer(top), top]];

const [a, b] = [rgb(lights.crimson), rgb(lights.blue)];
const light = (x: number, y: number) => 255 - ((255 - x) * (255 - y)) / 255;
const crossing = rgb(light(a.r, b.r), light(a.g, b.g), light(a.b, b.b)).formatHex();

const draw = (round: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${round}" fill="${GROUND}"/>${[
  // The bar runs in under the legs, or a thin line would show between them.
  shape(lights.green, ...[[-2, 0], [2, 0], [2, 1], [-2, 1]].map(([x, i]): [number, number] => {
    const y = bar[i!]!;
    return x! < 0 ? [inner(y) + x!, y] : [64 - inner(y) + x!, y];
  })),
  shape(lights.crimson, ...leg),
  shape(lights.blue, ...leg.map(([x, y]): [number, number] => [64 - x, y])),
  shape(crossing, [left, top], [left + thick, top], [32, top + thick / 2 / lean]),
].join('')}</svg>\n`;

mkdirSync('public', { recursive: true });
writeFileSync('public/tile.svg', draw(14));
// A phone rounds the corners itself.
writeFileSync('public/tile.png', new Resvg(draw(0), { fitTo: { mode: 'width', value: 180 }, font: { loadSystemFonts: false } }).render().asPng());
