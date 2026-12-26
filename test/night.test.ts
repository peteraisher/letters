import { hcl, lab, rgb } from 'd3-color';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { nightGround, share } from '../src/engine/night';
import type { Palette } from '../src/engine/types';

const { grounds, inks, lights }: Palette = parse(readFileSync('letters/palette.yaml', 'utf8'));
const bright = (colour: string) => {
  const { r, g, b } = rgb(colour);
  const [x, y, z] = [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * x + 0.7152 * y + 0.0722 * z;
};
const contrast = (a: string, b: string) => {
  const [dark, light] = [bright(a), bright(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

it('has a light for every ink, of much the same hue', () => {
  expect(Object.keys(lights)).toEqual(Object.keys(inks));
  for (const key in inks) expect(Math.abs(((hcl(lights[key]).h - hcl(inks[key]).h + 540) % 360) - 180), key).toBeLessThan(25);
});

it('keeps every ink clear of every ground, by day and by night', () => {
  for (const [name, ground] of Object.entries(grounds)) {
    for (const ink of Object.values(inks)) expect(contrast(ink, ground), `${ink} on ${name}`).toBeGreaterThan(4);
    for (const light of Object.values(lights)) expect(contrast(light, nightGround(ground)), `${light} on ${name} by night`).toBeGreaterThan(4);
  }
});

it('lets the ground grow darker by night as it grows paler by day', () => {
  const order = Object.values(grounds).sort((a, b) => lab(a).l - lab(b).l).map((g) => lab(nightGround(g)).l);
  for (let i = 1; i < order.length; i++) expect(order[i]).toBeLessThan(order[i - 1] + 0.6);
});

it('shares an ink so that two shares make it whole where they overlap', () => {
  const ink = [95, 134, 255];
  for (const t of [0, 0.3, 0.5, 1]) {
    const [a, b] = [t, 1 - t].map((part) => [false, true].map((night) => share(ink, part, night)));
    ink.forEach((v, i) => {
      expect((a[0][i] * b[0][i]) / 255).toBeCloseTo(v);
      expect(255 - ((255 - a[1][i]) * (255 - b[1][i])) / 255).toBeCloseTo(v);
    });
  }
});
