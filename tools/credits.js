// Whether the credit of a photograph runs into anything on a desktop screen, for every letter: a list of faults, best empty. Run in Playwright (browser_run_code_unsafe), with the page on port 5199.
async (page) => {
  const all = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÆÐÞǷȜ'], sizes = [[1000, 620], [1000, 700], [1280, 720], [1280, 800], [1440, 900]], bad = [];
  let looked = 0;
  const work = async () => {
    const p = await page.context().newPage();
    while (all.length) {
      const L = all.shift();
      for (const y of [113, 510, 777, 970, 1270, 1470, 1471, 1477]) {
        for (let tries = 0; tries < 5; tries++) try { await p.goto('about:blank'); await p.goto(`http://localhost:5199/#${L}/${y}`); break; } catch { await p.waitForTimeout(300); }
        await p.waitForFunction(() => document.querySelector('#year')?.textContent);
        const n = await p.getByRole('button', { name: /^(The real one|Average of)/ }).count();
        for (let i = 0; i < Math.min(n, 6); i++) {
          const b = p.getByRole('button', { name: /^(The real one|Average of)/ }).nth(i);
          if (!(await b.isVisible())) continue;
          await b.evaluate((e) => e.click());
          for (const [width, height] of sizes) {
            await p.setViewportSize({ width, height }); await p.waitForTimeout(120);
            const hits = await p.evaluate(() => {
              const credit = document.querySelector('.credit');
              if (!credit || credit.hidden) return null;
              const text = document.createRange(); text.selectNodeContents(credit);
              const r = text.getBoundingClientRect();
              const over = (e) => { const q = e.getBoundingClientRect(); return q.width && Math.min(q.right, r.right) - Math.max(q.left, r.left) > 2 && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > 2; };
              const out = [];
              for (const [what, which] of [['caption', '.caption strong, .caption span, .caption p, .caption button, .caption a'], ['buttons', '#controls button'], ['letter', '.letters .glyph path'], ['photograph', '.letters .is-real image, .letters .is-real .mean path'], ['year', '#year'], ['timeline', '#timeline'], ['map', '#map .dot, #map path.letter']]) {
                if ([...document.querySelectorAll(which)].some((e) => e.checkVisibility({ opacityProperty: true }) && over(e))) out.push(what);
              }
              if (r.right > innerWidth || r.left < 0) out.push('edge of the screen');
              return out;
            });
            if (!hits) continue;
            looked++;
            for (const h of hits) bad.push(`${L} ${y} ${width}x${height}: ${h}`);
          }
          await b.evaluate((e) => e.click()).catch(() => {});
        }
      }
    }
    await p.close();
  };
  await Promise.all(Array.from({ length: 4 }, work));
  return { looked, count: bad.length, bad: [...new Set(bad)].slice(0, 60) };
}
