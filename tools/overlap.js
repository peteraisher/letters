// Which letters run into the map, and when: [years it happens in, worst year, area]. Run in Playwright (browser_run_code_unsafe), with the page on port 5199.
async (page) => {
  const res = {}, all = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  const work = async () => {
    const p = await page.context().newPage(); await p.setViewportSize({ width: 1280, height: 800 });
    while (all.length) {
      const L = all.shift(); let worst = [0, 0], over = 0;
      for (const y of [-650,113,350,510,777,1000,1125,1270,1430,1471,1600,1816,1874,1927]) {
        for (let tries = 0; tries < 5; tries++) try { await p.goto('about:blank'); await p.goto(`http://localhost:5199/#${L}/${y}`); break; } catch { await p.waitForTimeout(300); } await p.waitForSelector('.letters path', { state: 'attached' }); await p.waitForTimeout(500);
        const o = await p.evaluate(() => {
          const m = document.querySelector('#map').getBoundingClientRect(); const ml = m.left + m.width * .14, mb = m.top + m.height * .84;
          let big = 0;
          for (const q of document.querySelectorAll('.letters path')) { const g = q.closest('.letters > g'); if (!g || g.style.display === 'none' || +g.style.opacity < .3) continue;
            const r = q.getBoundingClientRect(); if (!r.width) continue; big = Math.max(big, Math.max(0, r.right - ml) * Math.max(0, mb - r.top)); }
          return Math.round(big); });
        if (o > 1500) over++; if (o > worst[1]) worst = [y, o];
      }
      res[L] = [over, ...worst];
    }
    await p.close();
  };
  await Promise.all([work(), work(), work(), work(), work()]);
  return JSON.stringify(Object.fromEntries(Object.entries(res).sort()));
}
