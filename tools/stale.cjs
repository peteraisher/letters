// Someone comes back with an old copy of the page, whose files are gone from the server: does it put itself right, and does it stop trying if that does not help?
// npm run build, then: node tools/stale.cjs <path to playwright-core, with its webkit installed; Chrome is the one on this computer>
const { createServer } = require('node:http');
const { existsSync, readFileSync } = require('node:fs');
const { extname } = require('node:path');
const engines = require(process.argv[2]);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png' };
/** The old version is the new one under other names. */
const older = (text) => text.replace(/\b(page|door|index|glyph)-(?=[\w-]+\.(js|css))/g, 'old-$1-');

(async () => {
  const faults = [];
  const visit = async (engine, browser, hash, gone, forever) => {
    let loads = 0, missed = 0;
    const server = createServer((ask, answer) => {
      const wanted = ask.url === '/' ? '/index.html' : ask.url;
      const old = wanted === '/index.html' ? !loads++ || forever : wanted.includes('/old-');
      const file = `dist${wanted.replace('/old-', '/')}`;
      const missing = (old && gone.test(wanted)) || !existsSync(file);
      if (missing) missed++;
      const type = extname(file);
      answer.writeHead(missing ? 404 : 200, { 'content-type': TYPES[type] ?? 'text/plain', 'cache-control': 'max-age=600' });
      answer.end(missing ? '' : old && type !== '.css' ? older(readFileSync(file, 'utf8')) : readFileSync(file));
    }).listen(0);
    await new Promise((r) => server.once('listening', r));
    const page = await (await browser.newContext({ viewport: { width: 390, height: 663 } })).newPage();
    await page.goto(`http://localhost:${server.address().port}/${hash}`).catch(() => {});
    await page.waitForTimeout(3000);
    const drawn = await page.evaluate(() => document.querySelectorAll('.glyph path').length > 0);
    const what = `${engine}, ${hash || 'front page'}, without ${gone.source}${forever ? ' for good' : ''}`;
    if (!missed) faults.push(`${what}: never asked for it`);
    if (loads !== 2) faults.push(`${what}: loaded ${loads} times`);
    if (!forever && !drawn) faults.push(`${what}: stays empty`);
    await page.context().close();
    server.close();
  };
  await Promise.all(['webkit', 'chromium'].map(async (engine) => {
    const browser = await engines[engine].launch(engine === 'chromium' ? { channel: 'chrome' } : {});
    const cases = [['#G/1927', /old-page/], ['', /old-door/], ['#G/1927', /old-index.*js/], ['', /old-index.*css/], ['#G/1927', /old-/], ['#G/1927', /old-page/, true]];
    await Promise.all(cases.map((c) => visit(engine, browser, ...c)));
    await browser.close();
  }));
  console.log(faults.length ? faults.join('\n') : 'fine');
})();
