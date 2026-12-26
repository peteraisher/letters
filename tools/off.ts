// Forms measured from originals we may not show (letters/seen.yaml), worst first: the widest patch of ink too many or too few, in letter units.
// npx vite-node tools/off.ts [-- a g …]   Needs the pictures in specimens/, so it is no test. Draws the 24 worst: specimens/off.png (red: ours only, blue: left out)
import { existsSync, readFileSync, writeFileSync } from 'node:fs'; import { parse } from 'yaml'; import { Resvg } from '@resvg/resvg-js';
import { inkStage, ribbonPath } from '../src/engine/ribbon';
const only = process.argv.slice(2).filter((a) => /^[a-z]+$/.test(a)); const seen = parse(readFileSync('letters/seen.yaml', 'utf8')); const N = 400;
const found: { name: string; most: number; svg: string }[] = [];
for (const [name, v] of Object.entries<any>(seen)) {
  const [f, line, year] = name.split(' '); if (!/faces\//.test(v.file) || !existsSync(v.file) || (only.length && !only.includes(f))) continue;
  const s = parse(readFileSync(`letters/${f}.yaml`, 'utf8')).lines.find((l: any) => l.id === line)?.stages.find((q: any) => q.year === +year); if (!s) continue;
  const inks = [...inkStage(s)].map(([, r]) => r); const xs = inks.flatMap((r) => [...r.a, ...r.b].filter((_, i) => i % 2 === 0)), ys = inks.flatMap((r) => [...r.a, ...r.b].filter((_, i) => i % 2));
  const [x, y] = [Math.min(...xs) - 40, Math.min(...ys) - 40], size = Math.max(Math.max(...xs) - x, Math.max(...ys) - y) + 40, unit = size / N;
  const wrap = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}" viewBox="${x} ${y} ${size} ${size}"><rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#fff"/>${body}</svg>`;
  const type = v.file.endsWith('png') ? 'png' : 'jpeg';
  const dark = (svg: string) => { const p = new Resvg(svg, { font: { loadSystemFonts: false } }).render().pixels; // loading the fonts takes a second each time
    return Uint8Array.from({ length: N * N }, (_, i) => +(p[4 * i] < 128)); };
  const real = dark(wrap(`<image href="data:image/${type};base64,${readFileSync(v.file).toString('base64')}" x="${-v.at[0] * v.scale}" y="${-v.at[1] * v.scale}" width="${v.size[0] * v.scale}" height="${v.size[1] * v.scale}"/>`));
  const ours = dark(wrap(inks.map((r) => `<path d="${ribbonPath(r)}"/>`).join('')));
  let most = 0; let dots = '';
  for (const [p, q, c] of [[ours, real, '#e00'], [real, ours, '#06f']] as const) {
    // Width of a patch: the largest square inside it.
    const sq = new Uint16Array(N * N);
    for (let i = N; i < N * N; i++) if (p[i] && !q[i] && i % N) { sq[i] = 1 + Math.min(sq[i - 1], sq[i - N], sq[i - N - 1]); most = Math.max(most, sq[i] * unit); if (sq[i] * unit > 4) dots += `<rect x="${i % N}" y="${Math.floor(i / N)}" width="1.2" height="1.2" fill="${c}"/>`; }
  }
  let grey = ''; for (let i = 0; i < N * N; i += 1) if (real[i]) { let j = i; while (j + 1 < N * N && real[j + 1] && (j + 1) % N) j++; grey += `<rect x="${i % N}" y="${Math.floor(i / N)}" width="${j - i + 1}" height="1.05" fill="#bbb"/>`; i = j; }
  found.push({ name, most, svg: `${grey}${dots}<text x="6" y="16" font-size="15">${name}: ${most.toFixed(0)}</text>` });
}
found.sort((a, b) => b.most - a.most); for (const { name, most } of found) console.log(most.toFixed(0).padStart(4), name);
writeFileSync('specimens/off.png', new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="960"><rect width="1920" height="960" fill="#fff"/>${found.slice(0, 24).map((f, i) => `<svg x="${(i % 8) * 240}" y="${Math.floor(i / 8) * 320}" width="236" height="316" viewBox="0 0 ${N} ${N}">${f.svg}</svg>`).join('')}</svg>`, { font: { loadSystemFonts: false, fontFiles: ['/System/Library/Fonts/Supplemental/Arial.ttf'], defaultFontFamily: 'Arial' } }).render().asPng());
