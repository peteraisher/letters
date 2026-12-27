// Whether a caption, its buttons and links run into those of the letter beside it, the buttons or the timeline on a desktop screen, for every letter: a list of faults, best empty. Run in Playwright (browser_run_code_unsafe), with the page on port 5199.
async (page) => {
  const all = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÆÐÞǷȜ'], sizes = [[1000, 620], [1000, 700], [1280, 720], [1440, 900]], bad = [];
  let looked = 0;
  const work = async () => {
    const p = await page.context().newPage();
    while (all.length) {
      const L = all.shift();
      for (const y of [-650, 113, 350, 510, 700, 777, 970, 1270, 1400, 1457, 1470, 1471, 1476, 1477, 1784, 1927]) {
        // The page puts its own address in place of this one, which can break off the loading: then once more.
        for (let tries = 0; tries < 5; tries++) try { await p.goto('about:blank'); await p.goto(`http://localhost:5199/#${L}/${y}`); break; } catch { await p.waitForTimeout(300); }
        await p.waitForFunction(() => document.querySelector('#year')?.textContent);
        for (const [width, height] of sizes) {
          await p.setViewportSize({ width, height }); await p.waitForTimeout(80);
          const hits = await p.evaluate(() => {
            const all = [...document.querySelectorAll('.caption')].filter((c) => c.checkVisibility({ opacityProperty: true })).map((c) => [...c.querySelectorAll('strong, span, p, button, a')].filter((e) => e.checkVisibility() && e.textContent).map((e) => {
              const t = document.createRange(); t.selectNodeContents(e); return { what: e.textContent.slice(0, 22), r: e.matches('button, a') ? e.getBoundingClientRect() : t.getBoundingClientRect() }; }));
            const out = [];
            all.forEach((one, i) => all.slice(i + 1).forEach((two) => one.forEach((a) => two.forEach((b) => {
              if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1) out.push(`${a.what} / ${b.what}`);
            }))));
            // Nor may they reach the buttons at the bottom left, or the timeline.
            const fixed = [...document.querySelectorAll('#controls button')].map((e) => ['controls', e.getBoundingClientRect()]).concat([['timeline', document.querySelector('#timeline').getBoundingClientRect()]]);
            for (const a of all.flat()) for (const [what, q] of fixed) if (q.width && Math.min(a.r.right, q.right) - Math.max(a.r.left, q.left) > 1 && Math.min(a.r.bottom, q.bottom) - Math.max(a.r.top, q.top) > 1) out.push(`${a.what} / ${what}`);
            return out;
          });
          looked++;
          for (const h of hits) bad.push(`${L} ${y} ${width}x${height}: ${h}`);
        }
      }
    }
    await p.close();
  };
  await Promise.all(Array.from({ length: 6 }, work));
  return { looked, count: bad.length, bad: [...new Set(bad)].slice(0, 60) };
}
