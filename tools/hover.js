// The front page under a mouse and a keyboard: a letter goes back while you point at it, and comes home when you stop. Best empty. Run in Playwright (browser_run_code_unsafe), with the page on port 5199.
async (page) => {
  const bad = [];
  page.on('pageerror', (e) => bad.push(String(e)));
  await page.setViewportSize({ width: 1280, height: 800 }); await page.goto('about:blank'); await page.goto('http://localhost:5199/'); await page.waitForTimeout(1500);
  const tile = (l) => page.locator(`#door a[aria-label^="${l} was"]`);
  const ink = (l) => tile(l).locator('svg').innerHTML();
  const back = () => page.evaluate(() => [...document.querySelectorAll('#door .back')].map((a) => decodeURIComponent(a.pathname).split('/').at(-2)).join());
  const expect = async (what, want) => { const is = await back(); if (is !== want) bad.push(`${what}: ${is || 'none'} in the past, not ${want || 'none'}`); };
  // What you see is what you get, also when it has been pushed aside: A stands large, and J, K and the rest of their line have slid over.
  for (const l of 'KPCJ') {
    const b = await tile(l).boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(1100); await expect(`at ${l}, wherever it was`, l);
    await page.mouse.move(b.x + b.width / 2 + 3, b.y + b.height / 2 + 2); await page.waitForTimeout(50); await expect(`a little further on ${l}`, l);
  }
  await page.mouse.move(640, 60); await page.waitForTimeout(1700);
  const [k, r] = [await ink('K'), await ink('R')];
  await tile('K').hover(); await page.waitForTimeout(2500); await expect('on K', 'K');
  if ((await ink('K')) === k) bad.push('K does not move');
  await page.mouse.move(640, 60); await page.waitForTimeout(1700); await expect('off K', '');
  if ((await ink('K')) !== k) bad.push('K does not come home');
  await tile('K').hover(); await page.waitForTimeout(600); await expect('on K again', 'K');
  await tile('R').hover(); await page.waitForTimeout(600); await expect('on to R', 'R');
  await page.mouse.move(640, 60); await page.waitForTimeout(1700); await expect('off R half-way', '');
  if ((await ink('R')) !== r) bad.push('R does not come home');
  // Between two turns there is a moment when nobody is away.
  let turn = false; for (let i = 0; i < 60 && !turn; i++) { await page.waitForTimeout(100); turn = (await back()).length === 1; }
  if (!turn) bad.push('left alone, nobody takes a turn');
  await tile('C').focus(); await page.waitForTimeout(100); await expect('focus on C', 'C');
  await page.keyboard.press('Tab'); await page.waitForTimeout(100); await expect('Tab', 'D');
  await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(100); await expect('focus gone', '');
  return bad;
}
