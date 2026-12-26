// The letter sheet and pulling time along in Safari's engine, which draws and focuses differently from Chrome.
// node tools/safari.cjs <path to playwright-core, with its webkit installed> [address]
const { webkit } = require(process.argv[2]);
const address = process.argv[3] ?? 'http://localhost:5199/';
(async () => {
  const browser = await webkit.launch();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 663 }, hasTouch: true, isMobile: true })).newPage();
  const faults = [];
  const check = (ok, what) => ok || faults.push(what);
  page.on('pageerror', (e) => faults.push(String(e)));
  await page.goto(`${address}#G/1927`);
  await page.waitForTimeout(1000);
  await page.locator('#pick').tap();
  await page.waitForFunction(() => document.querySelectorAll('#letters .ready').length === document.querySelectorAll('#letters .tiles a').length);
  const ringed = await page.evaluate(() => [...document.querySelectorAll('#letters .tiles a')].filter((a) => a.ariaCurrent || getComputedStyle(a).outlineStyle !== 'none').map((a) => a.getAttribute('aria-label')).join());
  check(ringed === 'G', `ringed: ${ringed}, not just G`);
  await page.touchscreen.tap(195, 20);
  await page.waitForTimeout(400);
  check(!(await page.evaluate(() => document.querySelector('dialog').open)), 'a tap outside does not close the sheet');
  // Pulled to the left, on the letters or on the timeline, time goes on; to the right it goes back. The letter stays.
  const year = () => page.evaluate(() => document.querySelector('#year').textContent).then((t) => Number.parseInt(t) * (t.endsWith('BCE') ? -1 : 1));
  const pull = async (what, by) => {
    await page.evaluate(async ([what, by]) => {
      const box = document.querySelector(what).getBoundingClientRect();
      const y = box.top + box.height * 0.6;
      const finger = (type, clientX) => document.querySelector(what).dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, clientX, clientY: y }));
      finger('pointerdown', 190);
      for (let i = 1; i <= 12; i++) (finger('pointermove', 190 + (by * i) / 12), await new Promise(requestAnimationFrame));
      finger('pointerup', 190 + by);
    }, [what, by]);
    await page.waitForTimeout(900);
    return year();
  };
  for (const what of ['#stage', '#timeline .scroller svg']) {
    const before = await year();
    const back = await pull(what, 150);
    const on = await pull(what, -100);
    check(back < before && on > back, `${what}: pulled right and left, ${before} becomes ${back} and then ${on}`);
    const { head, middle } = await page.evaluate(() => ({ head: document.querySelector('.head line').getBoundingClientRect().x, middle: innerWidth / 2 }));
    check(Math.abs(head - middle) < 3, `the playhead stands at ${head}, not in the middle`);
    check(decodeURIComponent(page.url()).includes(`/G/`) && (await page.title()).startsWith('G in'), 'pulling left the letter');
  }
  await browser.close();
  console.log(faults.length ? faults.join('\n') : 'fine');
  process.exit(faults.length ? 1 : 0);
})();
