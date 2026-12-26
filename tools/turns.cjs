// From letter to letter, to the front page and back, as a reader does: how long the page is stuck, what it fetches, and what the last letter leaves behind.
// Only the photographs of a letter are fetched when it opens.
// node tools/turns.cjs <path to playwright-core, with its webkit installed> [address]
const { webkit } = require(process.argv[2]);
const address = process.argv[3] ?? 'http://localhost:5199/';
const WAY = ['B', 'C', 'G', 'S', '', 'E', 'M', 'R', 'Þ', '', 'A', 'C', 'G', 'S', 'B'];
(async () => {
  const browser = await webkit.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })).newPage();
  const faults = [];
  const check = (ok, what) => ok || faults.push(what);
  page.on('pageerror', (e) => faults.push(String(e)));
  let fetched = [];
  page.on('request', (r) => fetched.push(r.url().split('/').pop()));
  await page.goto(`${address}#A/1927`);
  await page.waitForTimeout(2500);
  await page.evaluate(() => (window.same = true));
  const long = [];
  for (const [i, to] of WAY.entries()) {
    fetched = [];
    // Half of them are left in the middle of something: a sheet, a journey, the pen.
    if (i % 2 && WAY[i - 1]) await page.evaluate(() => (document.querySelector('#play').click(), document.querySelector('#pick').click()));
    const got = await page.evaluate(async ([to, home]) => {
      const start = performance.now();
      const link = document.createElement('a');
      link.href = home + (to && `${to}/1927/`);
      document.body.append(link);
      link.click();
      link.remove();
      let [last, worst] = [start, 0];
      let first;
      while (last - start < 1200) {
        await new Promise(requestAnimationFrame);
        const now = performance.now();
        worst = Math.max(worst, now - last);
        last = now;
        first ??= document.title.startsWith(to ? `${to} ` : 'Letters') ? now - start : undefined;
      }
      const count = (what) => document.querySelectorAll(what).length;
      const door = document.documentElement.classList.contains('door');
      return {
        first: Math.round(first), worst: Math.round(worst), same: window.same, door, path: decodeURIComponent(location.pathname),
        counts: [count('#letters'), count('#stage > .letters'), count('#map > svg'), count('#timeline svg')].join(),
      };
    }, [to, address]);
    const name = to || 'the front page';
    long.push(`${name} ${got.first}/${got.worst}`);
    check(got.same, `${name}: the whole page was loaded again`);
    check(got.door === !to, `${name}: the wrong page shows`);
    check(got.path.endsWith(to ? `/${to}/1927/` : '/') && !(!to && /\d/.test(got.path)), `${name}: the address says ${got.path}`);
    check(got.counts === (to ? '1,1,1,1' : '0,0,0,0'), `${name}: leftovers, ${got.counts}`);
    check(got.worst < 250, `${name}: stuck for ${got.worst} ms`);
    if (i > 5) check(!fetched.some((f) => !f.endsWith('.webp')), `${name}: fetched ${fetched.join(' ')}`);
  }
  await browser.close();
  console.log(`ms until there / longest stuck: ${long.join(', ')}`);
  console.log(faults.length ? faults.join('\n') : 'fine');
  process.exit(faults.length ? 1 : 0);
})();
