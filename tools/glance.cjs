// Pointing at "The real one" as soon as a letter opens, on a slow line (100 KB a second, one picture after the other): is the photograph there, and painted, before those of other years?
// node tools/glance.cjs <path to playwright-core, with its webkit installed; Chrome is the one on this computer> [address]
const engines = require(process.argv[2]);
const address = process.argv[3] ?? 'http://localhost:5199/';
(async () => {
  const faults = [];
  await Promise.all(['webkit', 'chromium'].map(async (engine) => {
    const browser = await engines[engine].launch(engine === 'chromium' ? { channel: 'chrome' } : {});
    await Promise.all(['E/1471', 'X/1457', 'C/350', 'A/777', 'T/350'].map(async (place) => {
      const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
      page.on('pageerror', (e) => faults.push(`${engine} ${place}: ${e}`));
      const asked = [];
      let line = Promise.resolve();
      await page.route((url) => /\.(webp|jpg|png)$/.test(url.pathname), async (route) => {
        const nth = asked.push(route.request().url());
        const answer = await route.fetch();
        const body = await answer.body();
        line = line.then(() => new Promise((r) => setTimeout(r, body.length / 100)));
        await line;
        await route.fulfill({ response: answer, body }).catch(() => nth);
      });
      await page.goto(`${address}#${place}`);
      const buttons = page.locator('.caption button:visible', { hasText: 'The real one' });
      await buttons.first().waitFor();
      const many = await buttons.count();
      for (let i = 0; i < many; i++) {
        await buttons.nth(i).hover();
        // It goes in when it has arrived.
        await page.waitForSelector('.is-real image', { state: 'attached' });
        const src = await page.evaluate(() => new URL(document.querySelector('.is-real image').href.baseVal, document.baseURI).href);
        const nth = asked.indexOf(src) + 1;
        if (!nth || nth > many) faults.push(`${engine} ${place}, button ${i + 1}: its photograph is number ${nth} of ${asked.length} to be asked for`);
        await page.mouse.move(640, 5);
      }
      // And once it is there: painted soon, each time.
      await page.waitForTimeout(many * 1500);
      for (let i = 0; i < many; i++) for (const turn of [1, 2]) {
        const b = await buttons.nth(i).boundingBox();
        const shot = () => page.screenshot({ clip: { x: Math.max(0, b.x - 60), y: b.y - 420, width: b.width + 120, height: 330 } });
        await page.mouse.move(640, 5);
        await page.waitForTimeout(500);
        const before = (await shot()).length;
        await buttons.nth(i).hover();
        await page.waitForTimeout(450);
        const soon = (await shot()).length;
        if (soon < 1.5 * before) faults.push(`${engine} ${place}, button ${i + 1}, turn ${turn}: not painted after half a second (${before} bytes, then ${soon})`);
      }
      await page.context().close();
    }));
    await browser.close();
  }));
  console.log(faults.length ? faults.join('\n') : 'fine');
  process.exit(faults.length ? 1 : 0);
})();
