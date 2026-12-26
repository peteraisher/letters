// What collides on a phone, upright and on its side, for every letter: a list of faults, best empty. Run in Playwright (browser_run_code_unsafe), with the page on port 5199.
async (page) => {
  const all = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÆÐÞǷȜ'], sizes = [[320, 568], [375, 667], [390, 844], [667, 375], [844, 390]], bad = [];
  let looked = 0;
  const work = async () => {
    const p = await page.context().newPage();
    p.on('pageerror', (e) => bad.push(String(e)));
    while (all.length) {
      const L = all.shift();
      for (const y of [113, 777, 1000, 1270, 1477, 1927]) {
        await p.goto('about:blank'); await p.goto(`http://localhost:5199/#${L}/${y}`).catch(() => p.goto(`http://localhost:5199/#${L}/${y}`)); await p.waitForFunction(() => document.querySelector('#year')?.textContent); await p.waitForTimeout(450);
        // A letter that had died out by then.
        if (!(await p.locator('.letters path').count())) continue;
        for (const [width, height] of sizes) {
          await p.setViewportSize({ width, height }); await p.waitForTimeout(90); looked++;
          const f = await p.evaluate(() => {
            const box = (e) => { const r = e.getBoundingClientRect(); return r.width && r.height ? r : null; };
            const hit = (a, b) => a && b && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
            const captions = [...document.querySelectorAll('.caption')].filter((c) => box(c) && +c.style.opacity > 0.3);
            const words = captions.flatMap((c) => [...c.querySelectorAll('strong, span, p, button, a')].filter((e) => e.textContent && box(e)).map((e) => { const g = document.createRange(); g.selectNodeContents(e); return e.matches('button, a') ? box(e) : g.getBoundingClientRect(); }));
            const letters = [...document.querySelectorAll('.letters > g')].filter((g) => g.style.display !== 'none' && +g.style.opacity > 0.24).flatMap((g) => [...g.querySelectorAll('.glyph path')].map(box).filter(Boolean));
            const fixed = [...document.querySelectorAll('#controls button, #year')].map(box), nav = { left: 0, right: innerWidth, top: -999, bottom: 0 };
            const line = box(document.querySelector('#timeline'));
            const out = [];
            if (captions.length > 1) out.push(`${captions.length} captions`);
            if (!letters.length) out.push('no letters');
            if (words.some((r) => r.left < 0 || r.right > innerWidth)) out.push('caption off the side');
            if (words.some((r) => fixed.some((b) => hit(r, b)) || hit(r, line) || hit(r, nav))) out.push('caption over buttons, year or timeline');
            if (words.some((r) => letters.some((b) => hit(r, b)))) out.push('caption over a letter');
            if (letters.some((r) => r.left < -2 || r.right > innerWidth + 2)) out.push('letter off the side');
            if (letters.some((r) => fixed.some((b) => hit(r, b)) || hit(r, line) || hit(r, nav))) out.push('letter over buttons, year or timeline');
            if (document.documentElement.scrollWidth > innerWidth) out.push('page scrolls sideways');
            return out;
          });
          for (const x of f) bad.push(`${L} ${y} ${width}x${height}: ${x}`);
        }
      }
    }
    await p.close();
  };
  await Promise.all([work(), work(), work(), work(), work()]);
  return JSON.stringify({ looked, faults: bad.length, bad: bad.sort().slice(0, 45) });
}
