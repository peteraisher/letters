// The letter sheet and the swipe in Safari's engine, which draws and focuses differently from Chrome.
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
  await page.evaluate(() => {
    const finger = (type, clientX) => document.querySelector('#stage').dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, clientX, clientY: 200 }));
    finger('pointerdown', 300);
    for (let x = 290; x >= 180; x -= 10) finger('pointermove', x);
    finger('pointerup', 180);
  });
  await page.waitForTimeout(1000);
  check((await page.title()).startsWith('H'), 'a swipe from G does not lead to H');
  await browser.close();
  console.log(faults.length ? faults.join('\n') : 'fine');
  process.exit(faults.length ? 1 : 0);
})();
