// How long "The real one" takes to show, on a slow line (150 ms away, 200 KB a second), for a reader who presses it two seconds after a letter opens.
// node tools/real.cjs <path to playwright-core, with its webkit installed> [address]
const { webkit } = require(process.argv[2]);
const address = process.argv[3] ?? 'http://localhost:5199/';
(async () => {
  const browser = await webkit.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })).newPage();
  let bytes = 0;
  await page.route(/\.(webp|jpg|png)/, async (route) => {
    const answer = await route.fetch();
    const body = await answer.body();
    bytes += body.length;
    await new Promise((r) => setTimeout(r, 150 + body.length / 200));
    await route.fulfill({ response: answer, body });
  });
  const slow = [];
  const said = [];
  for (const place of ['A/777', 'B/777', 'G/1470', 'S/113', 'E/1784', 'Q/1471', 'Þ/1000']) {
    bytes = 0;
    await page.goto(`${address}#${place}`);
    await page.waitForTimeout(2000);
    const took = await page.evaluate(async () => {
      const button = [...document.querySelectorAll('.write')].find((b) => b.textContent === 'The real one' && b.checkVisibility());
      if (!button) return -1;
      const start = performance.now();
      button.click();
      let image;
      while (!(image = document.querySelector('.real.is-real image'))) await new Promise(requestAnimationFrame);
      const picture = new Image();
      picture.src = image.href.baseVal;
      await picture.decode();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return Math.round(performance.now() - start);
    });
    said.push(`${place} ${took} ms, ${Math.round(bytes / 1000)} KB`);
    if (took < 0 || took > 100) slow.push(place);
  }
  await browser.close();
  console.log(said.join('\n'));
  console.log(slow.length ? `slow or missing: ${slow.join(', ')}` : 'fine');
  process.exit(slow.length ? 1 : 0);
})();
