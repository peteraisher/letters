import { parse } from 'yaml';
import { defineConfig } from 'vite';
import { pagesPlugin } from './scripts/pages';
import { windowsPlugin } from './scripts/windows';

export default defineConfig({
  // Relative paths, so the build can be hosted anywhere.
  base: './',
  // The coastline is the one big chunk, and loads on its own after the letter.
  build: { chunkSizeWarningLimit: 600 },
  // Pictures and measurements that the tools write all the time are none of the page's business.
  server: { watch: { ignored: ['**/specimens/**', '**/proofs/**', '**/dist/**', '**/*.lock/**'] } },
  plugins: [
    windowsPlugin(),
    pagesPlugin(),
    {
      name: 'yaml',
      transform(code, id) {
        if (!id.endsWith('.yaml')) return;
        return { code: `export default ${JSON.stringify(parse(code))}`, map: null, moduleType: 'js' };
      },
    },
  ],
});
