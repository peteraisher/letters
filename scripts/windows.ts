/**
 * Cuts out of each photograph only what the page shows of it: the window round one letter, a few kilobytes instead of a whole leaf.
 * A plugin for Vite, so that nobody has to think of it: the build writes the cuts, and while you work they are made when asked for.
 */
import { readdirSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import type { Plugin } from 'vite';
import { parse } from 'yaml';
import { inkStage } from '../src/engine/ribbon';
import type { LetterFile, Photo, Seen } from '../src/engine/types';
import { windowKey, windowOn } from '../src/engine/window';

/** No screen shows a window with more pixels than this. */
const MOST = 1400;
const read = (path: string) => parse(readFileSync(`letters/${path}`, 'utf8'));

interface Cut { photo: Photo; box: { left: number; top: number; width: number; height: number }; picture?: Promise<Buffer> }

/** Every window there is, in pixels of its photograph. */
export function windows(): Map<string, Cut> {
  const photos: Record<string, Photo> = read('photos/photos.yaml');
  const cuts = new Map<string, Cut>();
  for (const name of readdirSync('letters').filter((f) => /^[^.]+\.yaml$/.test(f) && f !== 'palette.yaml' && f !== 'seen.yaml')) {
    for (const stage of (read(name) as LetterFile).lines.flatMap((l) => l.stages ?? []).filter((s) => s.seen)) {
      const seen: Seen = stage.seen!;
      const photo = photos[seen.photo];
      const { left, top, right, bottom } = windowOn(inkStage(stage), seen, photo);
      const pixel = (v: number, at: number, most: number, round: (v: number) => number) => Math.min(most, Math.max(0, round(v / seen.scale + at)));
      const [x0, x1] = [pixel(left, seen.at[0], photo.size[0], Math.floor), pixel(right, seen.at[0], photo.size[0], Math.ceil)];
      const [y0, y1] = [pixel(top, seen.at[1], photo.size[1], Math.floor), pixel(bottom, seen.at[1], photo.size[1], Math.ceil)];
      // One letter may be shown twice, drawn differently: then the window holds both.
      const { box } = cuts.get(windowKey(seen)) ?? {};
      const [l, t] = [Math.min(x0, box?.left ?? x0), Math.min(y0, box?.top ?? y0)];
      const [r, b] = [Math.max(x1, box ? box.left + box.width : x1), Math.max(y1, box ? box.top + box.height : y1)];
      cuts.set(windowKey(seen), { photo, box: { left: l, top: t, width: r - l, height: b - t } });
    }
  }
  return cuts;
}

const cut = async ({ photo, box }: Cut) => {
  let part = sharp(await sharp(`letters/photos/${photo.file}`).extract(box).toBuffer());
  // Cut first, so that each letter gets all the light and dark there is; then paler, or our outlines would not show on it.
  if (photo.faint) part = sharp(await part.blur(1.2).normalise({ lower: 1, upper: 90 }).toColourspace('srgb').png().toBuffer()).linear(0.7, 62);
  return part.resize({ width: MOST, height: MOST, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
};

const NAME = 'virtual:windows';
const FOLDER = '/@windows/';

export function windowsPlugin(): Plugin {
  let building = false;
  /** Kept until a letter changes, with the pictures cut so far. */
  let known: Map<string, Cut> | undefined;
  return {
    name: 'windows',
    configResolved: (config) => void (building = config.command === 'build'),
    resolveId: (id) => (id === NAME ? `\0${NAME}` : undefined),
    async load(id) {
      if (id !== `\0${NAME}`) return;
      const all = [...windows()];
      const pictures = building ? await Promise.all(all.map(([, c]) => cut(c))) : [];
      const entries = all.map(([key, { box }], i) => {
        const src = building ? `import.meta.ROLLUP_FILE_URL_${this.emitFile({ type: 'asset', name: `${key}.webp`, source: pictures[i] })}` : JSON.stringify(`${FOLDER}${key}.webp`);
        return `${JSON.stringify(key)}: { src: ${src}, box: ${JSON.stringify(box)} }`;
      });
      return `export default { ${entries.join(',\n')} };`;
    },
    configureServer(server) {
      server.middlewares.use(FOLDER, (request, response, next) => {
        const found = (known ??= windows()).get(decodeURIComponent(request.url!.slice(1).split('?')[0]).replace(/\.webp$/, ''));
        if (!found) return next();
        (found.picture ??= cut(found)).then((picture) => response.setHeader('Content-Type', 'image/webp').end(picture), next);
      });
      // A letter that moved on its photograph needs another window.
      server.watcher.on('change', (path) => {
        if (!path.endsWith('.yaml')) return;
        known = undefined;
        const module = server.moduleGraph.getModuleById(`\0${NAME}`);
        if (module) server.moduleGraph.invalidateModule(module);
      });
    },
  };
}
